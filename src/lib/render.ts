import { marked } from 'marked'
import type { CSSProperties } from 'react'
import type { Theme, ThemeStyles } from './themes'
import { renderKitArticle } from './kit/render'
import { toInlineStyle } from './html-style'
import { cleanUnsupported, DROP_TAGS } from './html-sanitize'
import { getTokens } from './theme-tokens'
import {
  ARG_EDITABLE,
  blockSource,
  labelOfBlock,
  labelOfNode,
  lineOffsetAt,
  markdownBlockRanges,
  normalizeWithLines,
  parseBlocks,
  renderBlock,
  type Anchor,
  type BlockContext,
  type BlockIssue,
  type HeadingEntry,
  type ParseResult,
} from './blocks'

marked.use({ gfm: true, breaks: true })

/** 保留旧导出：纯文本粘贴时把每一行拆成独立段落，已是 Markdown 则原样保留 */
export function normalizeInput(raw: string): string {
  return normalizeWithLines(raw).text
}

export { toInlineStyle }

const TAG_MAP: Record<string, keyof ThemeStyles> = {
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  h4: 'h4',
  h5: 'h4',
  h6: 'h4',
  p: 'p',
  a: 'a',
  strong: 'strong',
  b: 'strong',
  em: 'em',
  i: 'em',
  blockquote: 'blockquote',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  hr: 'hr',
  code: 'code',
  pre: 'pre',
  img: 'img',
  table: 'table',
  th: 'th',
  td: 'td',
}

function styleElement(el: HTMLElement, theme: Theme, inPre: boolean, parentTag: string) {
  const tag = el.tagName.toLowerCase()
  const key = TAG_MAP[tag]
  if (!key) return

  if (tag === 'code' && inPre) {
    const pre = theme.styles.pre
    el.setAttribute(
      'style',
      toInlineStyle({
        fontFamily: pre.fontFamily,
        fontSize: pre.fontSize,
        lineHeight: pre.lineHeight,
        color: pre.color,
        backgroundColor: 'transparent',
        padding: '0',
        borderRadius: '0',
        whiteSpace: 'inherit',
        wordBreak: 'inherit',
      }),
    )
    return
  }

  const styles: CSSProperties = { ...theme.styles[key] }

  // 引用块 / 列表内部的段落去掉外边距，避免出现多余空白
  if (tag === 'p' && (parentTag === 'blockquote' || parentTag === 'li')) {
    styles.margin = '0'
  }

  el.setAttribute('style', toInlineStyle(styles))

  if (tag === 'img') {
    el.setAttribute('width', '100%')
    el.setAttribute('loading', 'lazy')
    el.setAttribute('decoding', 'async')
  }
  if (tag === 'ul') {
    el.setAttribute('style', `${el.getAttribute('style')};list-style-type:disc`)
  }
  if (tag === 'ol') {
    el.setAttribute('style', `${el.getAttribute('style')};list-style-type:decimal`)
  }
  if (tag === 'a') {
    el.setAttribute('rel', 'noopener')
    const href = el.getAttribute('href') ?? ''
    if (!/^(https?:|mailto:|tel:|#)/i.test(href)) el.removeAttribute('href')
  }
}

/**
 * 给 Markdown 标签刷上主题内联样式。
 *
 * `skip` 里的节点是组件根节点：组件自带完整排版，主题的 p / strong 样式
 * 会把卡片内部布局盖掉，所以整棵子树跳过。
 */
export function walk(node: HTMLElement, theme: Theme, inPre: boolean, skip?: ReadonlySet<Element>) {
  const children = Array.from(node.children) as HTMLElement[]
  const parentTag = node.tagName.toLowerCase()
  for (const child of children) {
    if (skip?.has(child)) continue
    const tag = child.tagName.toLowerCase()
    if (DROP_TAGS.has(tag)) {
      child.remove()
      continue
    }
    const nextInPre = inPre || tag === 'pre'
    cleanUnsupported(child)
    styleElement(child, theme, inPre, parentTag)
    walk(child, theme, nextInPre, skip)
  }
}

export interface RenderResult {
  html: string
  plain: string
  /** 组件语法问题，预览顶部据此提示 */
  issues: BlockIssue[]
  /** 文档中所有章节标题，供目录组件使用 */
  headings: HeadingEntry[]
  /** 预览点选回写用的锚点表，顺序与文档一致；未开启 anchors 时为空 */
  anchors: Anchor[]
}

export interface RenderOptions {
  imageMap?: Record<string, string>
  imagesPerRow?: number
  /** kit 版式数据；传入时走版式渲染路径，结构随版式变化 */
  kit?: import('./kit').KitTheme
  /** 版式是否使用库自带主色（关闭时配色主题覆盖 kit 的颜色 token） */
  kitOwnColors?: boolean
  /** false 时关闭组件解析，整篇按普通 Markdown 渲染（排障与兼容用） */
  blocks?: boolean
  /**
   * 给顶层块打 `data-wx-seg` 并返回锚点表。
   *
   * 只有预览需要；复制到公众号、导出 Word 一律不传，产物里不会残留任何标记。
   */
  anchors?: boolean
}

const LOCAL_IMAGE_PREFIX = 'wx-img:'

/** 装配期登记的待打标节点：结构变换可能会移除其中一部分 */
interface PendingAnchor {
  node: HTMLElement
  anchor: Anchor
}

/** 模板里的图片位：`wx-img:slot-xxx`，渲染成虚线占位块而不是丢失提示 */
const SLOT_PREFIX = 'slot-'

/**
 * 图片占位块。
 *
 * 模板不可能自带真实图片（IndexedDB 里没有这些 id），直接走「图片已丢失」会让人
 * 以为哪里坏了。这里换成一块随主题变色的虚线框，把模板作者写好的图注当作标题，
 * 用户一看就知道「这里该放图」。
 *
 * `interactive` 只在预览里开启：给占位块挂上 `data-wx-slot`，点击就弹选图浮层。
 * 复制与导出不传这个开关，产物里不会残留任何属性。
 */
function buildImageSlot(
  source: HTMLImageElement,
  theme: Theme,
  slotId?: string,
): HTMLElement {
  const t = getTokens(theme)
  const doc = source.ownerDocument

  const box = doc.createElement('span')
  box.setAttribute(
    'style',
    [
      'display:block',
      'box-sizing:border-box',
      'padding:20px 14px',
      `border:1px dashed ${t.borderStrong}`,
      `border-radius:${t.radius}`,
      `background-color:${t.surfaceSunken}`,
      'text-align:center',
    ].join(';'),
  )
  if (slotId) {
    // 只挂一个标记属性：选图浮层按它找节点，复制/导出路径根本不带
    box.setAttribute('data-wx-slot', slotId)
    box.setAttribute('title', '点击替换为你的图片')
  }

  const label = (source.getAttribute('alt') ?? '').trim() || '图片占位'
  const title = doc.createElement('span')
  title.setAttribute('style', `display:block;color:${t.textMuted};font-size:13px;line-height:1.7`)
  title.textContent = label

  const hint = doc.createElement('span')
  hint.setAttribute(
    'style',
    `display:block;color:${t.textMuted};font-size:12px;line-height:1.7;opacity:0.7`,
  )
  hint.textContent = slotId ? '点击替换为你的图片' : '图片占位 · 换成你的图'

  box.appendChild(title)
  box.appendChild(hint)
  return box
}

export function resolveImage(
  el: HTMLImageElement,
  imageMap: Record<string, string>,
  theme: Theme,
  interactive = false,
) {
  const src = el.getAttribute('src') ?? ''
  if (!src.startsWith(LOCAL_IMAGE_PREFIX)) return
  const id = src.slice(LOCAL_IMAGE_PREFIX.length)
  const resolved = imageMap[id]
  if (resolved) {
    el.setAttribute('src', resolved)
    return
  }
  if (id.startsWith(SLOT_PREFIX)) {
    el.replaceWith(buildImageSlot(el, theme, interactive ? id : undefined))
    return
  }
  const placeholder = el.ownerDocument.createElement('span')
  placeholder.textContent = '［图片已丢失］'
  placeholder.setAttribute('style', 'color:#9aa3b2;font-size:13px')
  el.replaceWith(placeholder)
}

function isImageBlock(el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  if (tag === 'img') return true
  if (tag !== 'p') return false
  if ((el.textContent ?? '').trim()) return false
  const children = Array.from(el.children)
  return children.length > 0 && children.every((child) => child.tagName.toLowerCase() === 'img')
}

function collectImages(el: Element): HTMLElement[] {
  if (el.tagName.toLowerCase() === 'img') return [el as HTMLElement]
  return Array.from(el.querySelectorAll('img')) as HTMLElement[]
}

/**
 * 把连续的图片段落合并为多列表格（微信编辑器对 table 布局支持最稳定）。
 * 只看 root 的直接子级，组件内部的图片不会被误合并。
 */
function applyImageGrid(
  root: HTMLElement,
  theme: Theme,
  perRow: number,
  doc: Document,
) {
  if (perRow <= 1) return
  const children = Array.from(root.children)

  let index = 0
  while (index < children.length) {
    const start = children[index]
    if (!isImageBlock(start)) {
      index += 1
      continue
    }

    let end = index
    while (end + 1 < children.length && isImageBlock(children[end + 1])) end += 1

    const blocks = children.slice(index, end + 1)
    const images = blocks.flatMap(collectImages)

    if (images.length >= 2) {
      const table = doc.createElement('table')
      table.setAttribute(
        'style',
        'width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 18px',
      )
      const tbody = doc.createElement('tbody')

      for (let i = 0; i < images.length; i += perRow) {
        const rowImages = images.slice(i, i + perRow)
        const tr = doc.createElement('tr')
        for (const image of rowImages) {
          const td = doc.createElement('td')
          td.setAttribute(
            'style',
            `width:${Math.floor(100 / perRow)}%;padding:3px;vertical-align:top;border:none`,
          )
          const img = doc.createElement('img')
          img.setAttribute('src', image.getAttribute('src') ?? '')
          const alt = image.getAttribute('alt')
          if (alt) img.setAttribute('alt', alt)
          const base = theme.styles.img
          img.setAttribute(
            'style',
            toInlineStyle({
              ...base,
              width: '100%',
              maxWidth: '100%',
              display: 'block',
              margin: '0',
            }),
          )
          td.appendChild(img)
          tr.appendChild(td)
        }
        tbody.appendChild(tr)
      }

      table.appendChild(tbody)
      root.insertBefore(table, blocks[0])
      for (const block of blocks) block.remove()
    }

    index = end + 1
  }
}

/**
 * 将 Markdown 渲染为带内联样式的 HTML（微信编辑器可直接粘贴）。
 *
 * 管线：归一化 → 切块解析 → 逐段装配 → 刷新标签样式（跳过组件）→
 * 解析本地图片 → 合并连续图片 → 套容器样式。
 */
export function renderArticle(
  markdown: string,
  theme: Theme,
  options: RenderOptions = {},
): RenderResult {
  const { text, lineOffset, reflowed } = normalizeWithLines(markdown)
  if (!text) return { html: '', plain: '', issues: [], headings: [], anchors: [] }

  // kit 版式：只换组件的呈现与骨架顺序，Markdown 与锚点行号保持同源
  if (options.kit) {
    const parsed: ParseResult =
      options.blocks === false
        ? { segments: [{ type: 'md', text, line: lineOffset + 1 }], issues: [], headings: [] }
        : parseBlocks(text, lineOffset)
    return renderKitArticle(markdown, theme, options.kit, {
      tokens: getTokens(theme) as unknown as Record<string, string>,
      useOwnColors: Boolean(options.kitOwnColors),
      imageMap: options.imageMap ?? {},
      wantAnchors: Boolean(options.anchors) && !reflowed,
    }, parsed)
  }

  const imageMap = options.imageMap ?? {}
  const perRow = Math.min(3, Math.max(1, options.imagesPerRow ?? 1))
  // 纯文本被重排过，归一化后的行号与编辑器原文对不上，锚点一律不做
  const wantAnchors = Boolean(options.anchors) && !reflowed

  const pending: PendingAnchor[] = []
  let seq = 0

  /** 登记一个锚点，等所有结构变换做完再统一落到 DOM 上 */
  const pushAnchor = (node: HTMLElement, anchor: Omit<Anchor, 'id'>) => {
    seq += 1
    pending.push({ node, anchor: { ...anchor, id: `s${seq}` } })
  }

  /**
   * 给一段 Markdown 的顶层节点配上行区间。
   *
   * marked 的 token 数与 DOM 顶层元素数一致时逐个精确配对；不一致（例如一段
   * HTML 块拆成多个元素）就退化成整段一个锚点 —— 点哪儿都是编辑这整段，
   * 位置可能粗一点，但绝不会写错行。
   */
  const collectMdAnchors = (nodes: HTMLElement[], source: string, baseLine: number) => {
    if (!nodes.length) return
    const ranges = markdownBlockRanges(source, baseLine)

    if (ranges && ranges.length === nodes.length) {
      nodes.forEach((node, index) => {
        const range = ranges[index]
        pushAnchor(node, {
          kind: 'md',
          label: labelOfNode(node),
          startLine: range.startLine,
          endLine: range.endLine,
          text: range.source,
        })
      })
      return
    }

    const endLine = baseLine + lineOffsetAt(source, source.length)
    const anchor: Omit<Anchor, 'id'> = {
      kind: 'md',
      label: nodes.length > 1 ? '连续内容' : labelOfNode(nodes[0]),
      startLine: baseLine,
      endLine: Math.max(baseLine, endLine),
      text: source,
    }
    seq += 1
    const id = `s${seq}`
    // 多个节点共用同一个锚点：点其中任意一块都打开同一份原文
    for (const node of nodes) pending.push({ node, anchor: { ...anchor, id } })
  }

  const parsed: ParseResult =
    options.blocks === false
      ? { segments: [{ type: 'md', text, line: lineOffset + 1 }], issues: [], headings: [] }
      : parseBlocks(text, lineOffset)

  const blockRoots = new Set<Element>()
  const only = parsed.segments.length === 1 ? parsed.segments[0] : null
  let root: HTMLElement

  if (only && only.type === 'md') {
    // 没有组件：完全沿用原路径，保证既有文章与 41 套主题逐字节不变
    const rawHtml = marked.parse(text, { async: false }) as string
    const parsedDoc = new DOMParser().parseFromString(
      `<body><section data-root>${rawHtml}</section></body>`,
      'text/html',
    )
    root = parsedDoc.querySelector('[data-root]') as HTMLElement
    root.removeAttribute('data-root')
    if (wantAnchors) {
      collectMdAnchors(Array.from(root.children) as HTMLElement[], text, lineOffset + 1)
    }
  } else {
    const blockDoc = new DOMParser().parseFromString(
      '<body><section data-root></section></body>',
      'text/html',
    )
    root = blockDoc.querySelector('[data-root]') as HTMLElement
    root.removeAttribute('data-root')

    const ctx: BlockContext = {
      doc: blockDoc,
      theme,
      tokens: getTokens(theme),
      headings: parsed.headings,
    }

    for (const segment of parsed.segments) {
      if (segment.type === 'md') {
        const holder = blockDoc.createElement('div')
        holder.innerHTML = marked.parse(segment.text, { async: false }) as string
        if (wantAnchors) {
          collectMdAnchors(
            Array.from(holder.children) as HTMLElement[],
            segment.text,
            segment.line,
          )
        }
        while (holder.firstChild) root.appendChild(holder.firstChild)
        continue
      }

      // 空目录不出节点：渲染出来只有一句「目录还是空的」脚手架提示，
      // 复制进公众号就是读者能看到的怪文字。宁可什么都不显示。
      if (segment.name === 'toc' && !ctx.headings.length) continue

      let node: HTMLElement | null = null
      try {
        node = renderBlock(segment, ctx)
      } catch {
        node = null
        parsed.issues.push({
          line: segment.line,
          code: 'malformed',
          message: `「${segment.name}」渲染失败，已按原文显示`,
        })
      }

      if (node) {
        blockRoots.add(node)
        root.appendChild(node)
        if (wantAnchors) {
          pushAnchor(node, {
            kind: 'block',
            name: segment.name,
            label: labelOfBlock(segment.name),
            startLine: segment.line,
            endLine: segment.endLine,
            arg: segment.arg,
            body: segment.body,
            argEditable: ARG_EDITABLE.has(segment.name),
          })
        }
        continue
      }

      // 尚无渲染器或渲染异常：按原文降级，绝不丢内容
      const holder = blockDoc.createElement('div')
      holder.innerHTML = marked.parse(blockSource(segment), { async: false }) as string
      while (holder.firstChild) root.appendChild(holder.firstChild)
    }
  }

  const doc = root.ownerDocument

  walk(root, theme, false, blockRoots)
  for (const image of Array.from(root.querySelectorAll('img')) as HTMLImageElement[]) {
    resolveImage(image, imageMap, theme, wantAnchors)
  }
  applyImageGrid(root, theme, perRow, doc)
  root.setAttribute('style', toInlineStyle(theme.styles.container))

  // 锚点必须最后打：cleanUnsupported 会剥掉未知属性，图片并排也会重建 DOM
  const anchors: Anchor[] = []
  if (wantAnchors) {
    const seen = new Set<string>()
    for (const { node, anchor } of pending) {
      // 被清洗或并排合并掉的节点不再可点
      if (!node.isConnected || isImageBlock(node)) continue
      node.setAttribute('data-wx-seg', anchor.id)
      if (seen.has(anchor.id)) continue
      seen.add(anchor.id)
      anchors.push(anchor)
    }
  }

  // 纯文本：剔除纯装饰节点（分割线的点阵 / 短装饰符），避免复制时带出符号
  const clone = root.cloneNode(true) as HTMLElement
  clone.querySelectorAll('[data-wx-deco]').forEach((el) => el.remove())
  const plain = (clone.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
  // 序列化前清掉渲染期标记，保证复制结果干净
  root.querySelectorAll('[data-wx-deco]').forEach((el) => el.removeAttribute('data-wx-deco'))

  return { html: root.outerHTML, plain, issues: parsed.issues, headings: parsed.headings, anchors }
}
