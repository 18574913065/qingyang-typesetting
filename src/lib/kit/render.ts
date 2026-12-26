import { marked } from 'marked'
import type { Theme } from '../themes'
import type { ThemeTokens } from '../theme-tokens'
import { resolveImage, walk } from '../render'
import {
  ARG_EDITABLE,
  labelOfBlock,
  labelOfNode,
  markdownBlockRanges,
  renderBlock,
  type Anchor,
  type BlockName,
  type BlockSegment,
  type BlockIssue,
  type HeadingEntry,
  type ParseResult,
} from '../blocks'
import type { CSSProperties } from 'react'
import type { KitRenderOptions, KitTheme } from './types'

/**
 * kit 版式渲染：版式只决定「同一份 Markdown 怎么摆」。
 *
 * 与皮肤路径共用 parseBlocks / marked / walk / 图片解析 / 锚点行号，只替换：
 * 1. `:::` 组件用 kit 库里的 HTML 片段，换版式时结构真的不同
 * 2. 封面 / 目录按骨架现场生成，不写回源码
 * 3. 颜色 token（{{t.accent}}）按当前配色解析
 *
 * 铁律：不调 cleanUnsupported（会剥掉库里的 leaf=""），不调 applyImageGrid。
 */

const TOKEN_RE = /\{\{t\.([a-zA-Z]+)\}\}/g

/** 内容占位符（排除颜色 token {{t.xxx}}） */
const CONTENT_PARAM_RE = /\{\{(?!t\.)([^{}]+)\}\}/g

/** 从 kit 速查表里按角色关键词取一个色值 */
function ownColor(kit: KitTheme, pattern: RegExp, fallback: string): string {
  return Object.entries(kit.colors).find(([role]) => pattern.test(role))?.[1] ?? fallback
}

/**
 * 「版式原色」色板：优先取构建时固化的 colorTokens（角色分类决议），
 * 兜底用旧的角色名正则猜 + 库主色。标准渲染的降级组件共用这套色板，
 * 否则一篇文章里 kit 卡片用原色、降级卡片用配色，两套色系打架。
 */
function ownPalette(kit: KitTheme): Record<string, string> {
  const fixed = kit.colorTokens ?? {}
  return {
    accent: fixed.accent ?? kit.accent,
    accentSoft: fixed.accentSoft ?? ownColor(kit, /浅色|浅绿背景|浅米|浅底/, '#f0fdf4'),
    text: fixed.text ?? ownColor(kit, /标题色|正文色|深炭/, '#222222'),
    textMuted: fixed.textMuted ?? ownColor(kit, /次要|辅助|弱化|注释/, '#6b7280'),
    border: fixed.border ?? ownColor(kit, /边框|分隔线|细线/, '#e5e7eb'),
  }
}

function resolveTokens(html: string, kit: KitTheme, options: KitRenderOptions): string {
  const own = ownPalette(kit)
  return html.replace(TOKEN_RE, (all, name: string) => {
    const value = options.useOwnColors ? own[name] ?? options.tokens[name] : options.tokens[name]
    return value ?? all
  })
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fields(body: string): string[] {
  return body
    .split('\n')
    .flatMap((line) => line.split('|'))
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * 按占位符顺序填内容。
 * 图片占位用 imageMap 解析；编号占位用章节号；标题位用标题；其余按顺序取字段。
 * 多余占位填「原值本身」以外的空串，保证不会有 {{xxx}} 漏进公众号。
 */
function fillComponent(
  html: string,
  body: string,
  title: string,
  number: string,
  imageMap: Record<string, string>,
  mode: 'cover' | 'template-cover' | 'block' | 'stats' = 'block',
): string {
  const values = fields(body)
  let cursor = 0
  let titleFilled = false
  let contentFilled = false
  return html.replace(CONTENT_PARAM_RE, (_all, rawName: string) => {
    const name = rawName.trim()
    if (/图片|URL|url/.test(name)) {
      const id = values.find((v) => /^(wx-img:|https?:\/\/|\/)/.test(v)) ?? values[cursor]
      cursor += 1
      if (!id) return ''
      const src = id.startsWith('wx-img:')
        ? imageMap[id.slice(7)] ?? ''
        : id
      return esc(src)
    }
    if (/^(编号|N|01|数字)$/.test(name) || /^\d+$/.test(name)) return esc(number)

    // 模板自带的 :::cover 块：body 是三行「眉标 / 主标题 / 副标题」。
    // 与自动封面不同，这里三行都要填，否则副标题会整段消失。
    if (mode === 'template-cover') {
      const lines = body
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
      const kicker = lines[0] ?? ''
      const title = lines[1] ?? lines[0] ?? ''
      const subtitle = lines.slice(2).join(' ')
      // 先判副标题，否则会被 /主标题|标题/ 抢先命中
      if (/副标题|subtitle/.test(name)) return esc(subtitle)
      if (/主标题|标题|title/.test(name)) return esc(title)
      if (/眉标|kicker|标签/.test(name)) return esc(kicker)
      return ''
    }

    // 封面：库模板有 10 个各不相同的占位（主标题行1/行2/标签/日期…），
    // 自动装配时只能把文章标题放进主标题位，其余装饰位留空 ——
    // 全填同一个 h1 会渲染出 6 行重复标题。
    if (mode === 'cover') {
      if (/主标题行1|大标题|主标题$/.test(name)) {
        titleFilled = true
        return esc(title)
      }
      if (/主标题行2|副标题说明/.test(name)) return ''
      return ''
    }

    // 正文块：标题/内容各只填一次第一个命中的位，其余同义位留空，
    // 避免「标题」在两个 span 里出现两次就印两遍。
    // stats 按占位名里的序号取第 n 组「数值 / 标签」，皮肤可以自由决定
    // 标签在左还是在右，不会因为 DOM 顺序变了就串位。
    if (mode === 'stats') {
      const hit = name.match(/(\d+)/)
      const index = hit ? Number(hit[1]) : NaN
      if (Number.isInteger(index) && index >= 1) {
        const base = (index - 1) * 2
        const isLabel = /标签|说明|描述|名称|label/i.test(name)
        return esc((isLabel ? values[base + 1] : values[base]) ?? '')
      }
      return esc(values[cursor++] ?? '')
    }

    if (/标题|章节名|name|title/.test(name)) {
      if (titleFilled) return ''
      titleFilled = true
      return esc(title || values[cursor++] || '')
    }
    if (/内容|金句|正文|观点|说明|描述|编者按|结论|副标题|高亮|文字/.test(name)) {
      if (contentFilled) return ''
      contentFilled = true
      return esc(values[cursor++] || title)
    }
    return esc(values[cursor++] ?? '')
  })
}

/** kit 没有对应组件：块内容按普通段落渲染，绝不丢字 */
function degrade(body: string): string {
  return marked.parse(body, { async: false }) as string
}

/**
 * 用标准组件渲染器产出一段 HTML。
 *
 * kit 模板的承载能力有限：画廊模板是「一张图 + 图注」的单图卡（摸鱼绿那套更是
 * 只剩一句注释），装不下两张并排 / 三张成三列；分割线块本身没有正文，而部分库的
 * 分隔组件靠 `{{文字}}` 撑起来。硬套这些模板的结果就是整块消失或只剩一条空白条，
 * 所以这类块退回标准渲染 —— 版式差异少一点，但内容一定在。
 */
function renderStandardBlock(
  seg: BlockSegment,
  theme: Theme,
  parsed: ParseResult,
  options: KitRenderOptions,
): string {
  const doc = new DOMParser().parseFromString('<body></body>', 'text/html')
  const node = renderBlock(seg, {
    doc,
    theme,
    // 用调用方给的 tokens：「版式原色」模式下这里已经是合并过版式色板的
    // stdOptions.tokens，直接取 getTokens(theme) 会把版式色系绕过去。
    // options.tokens 是宽松的 Record（token 注入设计），渲染器要的是完整 ThemeTokens 形状
    tokens: options.tokens as unknown as ThemeTokens,
    headings: parsed.headings,
  })
  if (!node) return degrade(seg.body)
  for (const img of Array.from(node.querySelectorAll('img')) as HTMLImageElement[]) {
    // 与标准渲染一致：要锚点时占位才可点选（画廊里的 wx-img:slot-x 才能换图）
    resolveImage(img, options.imageMap, theme, Boolean(options.wantAnchors))
  }
  return node.outerHTML
}

export interface KitRenderResult {
  html: string
  plain: string
  issues: BlockIssue[]
  headings: HeadingEntry[]
  anchors: Anchor[]
}

interface Piece {
  html: string
  /** 有源码对应的段落段：记录起止行，供点选回写；现场生成的为 null */
  source: { startLine: number; endLine: number; text: string; label: string } | null
  /** 组件块：kind=block。默认点击只跳转定位；inline=true 时在预览里就地编辑 */
  block?: { name: BlockName; startLine: number; endLine: number; body: string; arg: string }
  /**
   * 版式没有对应片段、退回标准渲染的组件：保留内联编辑。
   * 这类块必须登记成 block 锚点（body + 完整行区间），不能当 md 锚点 ——
   * 否则 anchorMatches 拿块内正文去比带 ::: 围栏的整块源码，永远对不上。
   */
  inline?: boolean
  /** 现场生成的装饰块（封面/目录）：无源码对应，标记出来避免误点 */
  decor?: string
}

/**
 * 渲染一个 kit 版式。纯函数：不写源码，切版式零副作用。
 * markdown 参数保留给未来骨架重排；当前按 segments 顺序装配。
 */
export function renderKitArticle(
  _markdown: string,
  theme: Theme,
  kit: KitTheme,
  options: KitRenderOptions,
  parsed: ParseResult,
): KitRenderResult {
  const hasSlot = (kind: 'cover' | 'toc' | 'intro' | 'body' | 'cta') =>
    kit.skeleton.some((s) => s.slot === kind)
  const hasCover = hasSlot('cover') && Boolean(kit.map.cover)
  // 模板自带的 :::cover 块优先：有它就不再从第一个 # 标题生成封面，避免出两套封面
  const hasCoverBlock = parsed.segments.some((s) => s.type === 'block' && s.name === 'cover')
  const hasToc = hasSlot('toc') && Boolean(kit.map.toc) && parsed.headings.length >= 2

  const pieces: Piece[] = []

  // 1. 封面：取第一个 # 标题的文案，现场生成
  if (hasCover && kit.map.cover && !hasCoverBlock) {
    const cover = kit.map.cover
    const h1 = parsed.segments
      .map((s) => {
        if (s.type !== 'md') return null
        const m = s.text.match(/^#\s+(.+)$/m)
        return m ? m[1].trim() : null
      })
      .find(Boolean)
    if (h1) {
      let html = resolveTokens(cover.html, kit, options)
      html = fillComponent(html, '', h1, '', options.imageMap, 'cover')
      pieces.push({
        html,
        source: null,
        decor: '封面由版式自动生成，标题取自源码第一个 # 标题；要改封面文字，请编辑源码里的标题行。',
      })
    }
  }

  // 2. 目录：kit 有组件且 >=2 章节时生成
  if (hasToc && kit.map.toc) {
    const toc = kit.map.toc
    let html = resolveTokens(toc.html, kit, options)
    const names = parsed.headings.slice(0, 3).map((h) => h.title)
    let i = 0
    html = html.replace(CONTENT_PARAM_RE, (_all, rawName: string) => {
      const name = rawName.trim()
      if (/^\d+$/.test(name)) return esc(String(i + 1))
      return esc(names[i++] ?? '')
    })
    pieces.push({
      html,
      source: null,
      decor: '目录由版式根据正文的 ## 标题自动生成，无需手动修改；要调整条目，请编辑源码里的章节标题。',
    })
  }

  // 3. 正文：md 刷主题内联样式 + 图片解析；组件换成 kit 形态
  // 「版式原色」模式下，降级的标准组件也注入版式色板——一篇文章只用一套色系
  const stdOptions = options.useOwnColors
    ? { ...options, tokens: { ...options.tokens, ...ownPalette(kit) } }
    : options
  for (const seg of parsed.segments) {
    if (seg.type === 'md') {
      let text = seg.text
      // 一级标题已被封面消费，正文里不再重复
      const coverH1 = hasCover && !hasCoverBlock ? /^#\s+.+$/m.exec(text) : null
      if (coverH1) text = text.replace(/^#\s+.+\n?/m, '')
      if (!text.trim()) continue
      const rawHtml = marked.parse(text, { async: false }) as string
      const doc = new DOMParser().parseFromString(`<body>${rawHtml}</body>`, 'text/html')
      walk(doc.body, theme, false)
      for (const img of Array.from(doc.body.querySelectorAll('img')) as HTMLImageElement[]) {
        resolveImage(img, options.imageMap, theme, false)
      }
      const holder = doc.createElement('div')
      while (doc.body.firstChild) holder.appendChild(doc.body.firstChild)
      const top = Array.from(holder.children) as HTMLElement[]

      // 与标准渲染路径一致：锚点存「源码原文 + 精确行区间」，
      // 绝不能存 node.textContent（渲染后纯文本）+ span 估算行号 —— 那样
      // anchorMatches 拿渲染文本跟源码逐字比对必然失败，误报「在别处被改过」。
      let ranges = markdownBlockRanges(seg.text, seg.line)
      if (coverH1 && ranges) {
        // 封面吃掉的那个一级标题有源码区间、但没有正文 DOM 节点，去掉它才能一一对齐
        let dropped = false
        ranges = ranges.filter((range) => {
          if (!dropped && /^#\s+/.test(range.source)) {
            dropped = true
            return false
          }
          return true
        })
      }

      if (ranges && ranges.length === top.length) {
        top.forEach((node, index) => {
          const range = ranges[index]
          pieces.push({
            html: node.outerHTML,
            source: {
              startLine: range.startLine,
              endLine: range.endLine,
              text: range.source,
              label: labelOfNode(node),
            },
          })
        })
      } else {
        // token 与 DOM 对不上：退化成整段一个锚点，位置粗一点但绝不写错行
        const whole = {
          startLine: seg.line,
          endLine: seg.line + seg.text.split('\n').length - 1,
          text: seg.text.replace(/\s+$/, ''),
          label: top.length > 1 ? '连续内容' : top.length === 1 ? labelOfNode(top[0]) : '正文',
        }
        for (const node of top) pieces.push({ html: node.outerHTML, source: { ...whole } })
      }
      continue
    }

    // 变体优先：`:::quote oneliner` 这类带参数的块先查 variants「语义.变体」，
    // 库没做这个形态就回落默认形态（map），再没有才降级标准渲染——
    // 形态可以缺，内容一个字都不能少
    const argTokens = seg.arg.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const variantKey = argTokens[0] ?? ''
    let comp =
      (variantKey ? kit.variants?.[`${seg.name}.${variantKey}`] : undefined) ??
      kit.map[seg.name] ??
      undefined
    // heading 的 badge / center 形态由标准渲染实现，版式库暂无对应片段：
    // 强制退回标准渲染，否则版式会忽略参数、继续用自己的章节标题。
    // 参数可能带显式编号（:::heading 05 center），所以要看全部 token 而不只是第一个。
    const headingStyle =
      seg.name === 'heading' ? argTokens.find((token) => token === 'badge' || token === 'center') : undefined
    if (headingStyle && !kit.variants?.[`heading.${headingStyle}`]) {
      comp = undefined
    }
    let templateHtml = comp?.html ?? ''

    // 版式库里的章节标题样例常把演示编号写死成 01（或「PART 01」「01 · …」），
    // 直接套用会让每节都显示 01。这里只替换第一个文本节点里的 01，避免碰
    // style 里的 #010101 这类色值；{{编号}} / {{01}} 模板仍交给 fillComponent。
    if (seg.name === 'heading' && templateHtml) {
      const number = seg.number ?? ''
      templateHtml = templateHtml.replace(
        />([^<]*)01([^<]*)</,
        (_all, before: string, after: string) => `>${before}${number}${after}<`,
      )
    }

    // 画廊：库模板只能装一张图，装不下并排/三列，也读不懂 Markdown 图片语法
    // 分割线：块本身没有正文，模板若靠 {{文字}} 撑起来，套上去只剩一条空白条
    const dividerNeedsText = seg.name === 'divider' && /\{\{(?!t\.)/.test(templateHtml)

    // 图片块：皮肤只能装一张图，多图并排会串版，所以只在单图时交给皮肤
    if (seg.name === 'gallery') {
      const single = seg.body.match(/!\[[^\]]*\]\(([^)]+)\)/)
      const imageCount = (seg.body.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length
      if (comp && single && imageCount === 1) {
        // 保留 wx-img: 前缀交给 resolveImage：已替换的换真图，没替换的
        // 生成可点选占位框 —— 直接填 src 会让套了皮肤的图片换不了图
        const raw = single[1].trim()
        let html = resolveTokens(comp.html, kit, options)
        html = html.replace(CONTENT_PARAM_RE, () => esc(raw))
        const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
        for (const img of Array.from(doc.body.querySelectorAll('img')) as HTMLImageElement[]) {
          resolveImage(img, options.imageMap, theme, Boolean(options.wantAnchors))
        }
        const node = doc.body.firstElementChild
        pieces.push({
          html: node ? node.outerHTML : html,
          source: null,
          block: {
            name: seg.name,
            startLine: seg.line,
            endLine: seg.endLine,
            body: seg.body,
            arg: seg.arg,
          },
        })
        continue
      }
      pieces.push({
        html: renderStandardBlock(seg, theme, parsed, stdOptions),
        source: null,
        block: {
          name: seg.name,
          startLine: seg.line,
          endLine: seg.endLine,
          body: seg.body,
          arg: seg.arg,
        },
      })
      continue
    }

    if (seg.name === 'divider' && (!comp || dividerNeedsText)) {
      pieces.push({
        html: renderStandardBlock(seg, theme, parsed, stdOptions),
        source: null,
        block: {
          name: seg.name,
          startLine: seg.line,
          endLine: seg.endLine,
          body: seg.body,
          arg: seg.arg,
        },
      })
      continue
    }

    // 清单：库里的胶囊列表是「一条一段」的可重复模板，按条填充再拼接。
    // 条目字段数超过模板容量（「标题 | 说明」撞上单参数模板）时整块降级
    // 标准渲染——风格可以退化，条目一个都不能丢。
    if (seg.name === 'list' && comp) {
      const items = seg.body
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
      const capacity = comp.params.length
      const overflows = items.some(
        (item) => item.split('|').filter((s) => s.trim()).length > capacity,
      )
      const standard = renderStandardBlock(seg, theme, parsed, stdOptions)
      if (items.length && !overflows) {
        const template = resolveTokens(comp.html, kit, options)
        const html = items
          .map((item) => fillComponent(template, item, '', '', options.imageMap, 'block'))
          .join('\n')
        pieces.push({
          html,
          source: null,
          block: {
            name: seg.name,
            startLine: seg.line,
            endLine: seg.endLine,
            body: seg.body,
            arg: seg.arg,
          },
        })
      } else {
        pieces.push({
          html: standard,
          source: null,
          block: {
            name: seg.name,
            startLine: seg.line,
            endLine: seg.endLine,
            body: seg.body,
            arg: seg.arg,
          },
        })
      }
      continue
    }

    if (!comp) {
      // 没有 kit 片段：退回标准组件渲染——组件长相在，颜色走 stdOptions
      // 的版式色板。旧实现把有正文的块降级成普通段落：字不丢但组件全没了，
      // steps / timeline 这类暂无 kit 片段的组件在版式下会变成一坨纯文本。
      //
      // 这里必须登记成 block 锚点：渲染是标准组件，同行内编辑器的期望值
      // 由 body + arg 拼回整块源码；当成 md 锚点只存 body，保存时永远对不上。
      pieces.push({
        html: renderStandardBlock(seg, theme, parsed, stdOptions),
        source: null,
        block: {
          name: seg.name,
          startLine: seg.line,
          endLine: seg.endLine,
          body: seg.body,
          arg: seg.arg,
        },
        inline: true,
      })
      continue
    }
    const isHeading = seg.name === 'heading'
    const title = isHeading ? seg.body : ''
    const mode =
      seg.name === 'stats' ? 'stats' : seg.name === 'cover' ? 'template-cover' : 'block'
    // quote / note 的正文合成一行再填：它们的模板只有一个内容位，
    // fields() 按行拆会把第二行起静默丢掉（金句的「—— 署名」就是这么丢的）
    const bodyForFill =
      seg.name === 'quote' || seg.name === 'note'
        ? seg.body
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .join(' ')
        : seg.body
    let html = resolveTokens(templateHtml, kit, options)
    html = fillComponent(html, bodyForFill, title, seg.number ?? '', options.imageMap, mode)
    pieces.push({
      html,
      source: null,
      block: {
        name: seg.name,
        startLine: seg.line,
        endLine: seg.endLine,
        body: seg.body,
        arg: seg.arg,
      },
    })
  }

  // 4. 组装 + 打锚点
  // 先滤掉空片段：pieces 与 root.children 必须一一对应，夹一个空串就会让
  // 后面的锚点整体错位，点 A 块跳到 B 行。
  const rendered = pieces.filter((piece) => piece.html.trim())
  const containerStyle = toStyle(theme.styles.container)
  // 模板皮肤可指定整篇背景（只能是纯色，微信会过滤背景图）
  const surface = (kit as { surface?: string }).surface
  const rootStyle = surface ? `${containerStyle};background-color:${surface}` : containerStyle
  const rootHtml = `<section style="${esc(rootStyle)}">${rendered.map((p) => p.html).join('\n')}</section>`
  const doc = new DOMParser().parseFromString(`<body>${rootHtml}</body>`, 'text/html')
  const root = doc.body.firstElementChild as HTMLElement

  const anchors: Anchor[] = []
  if (options.wantAnchors) {
    const top = Array.from(root.children) as HTMLElement[]
    // rendered 与 root.children 一一对应（每个 piece 是一个顶层节点或一段 html）
    top.forEach((node, index) => {
      const piece = rendered[index]
      if (!piece) return
      if (piece.block) {
        anchors.push({
          id: `s${anchors.length + 1}`,
          kind: 'block',
          name: piece.block.name,
          label: labelOfBlock(piece.block.name),
          startLine: piece.block.startLine,
          endLine: piece.block.endLine,
          body: piece.block.body,
          arg: piece.block.arg,
          argEditable: ARG_EDITABLE.has(piece.block.name),
        })
        // 版式拼装的组件块与源码行对不上，点击只跳转；退回标准渲染的降级块
        // 行号是准的，就不挂 jump，让 PreviewPane 走 seg 分支弹内联编辑器。
        if (!piece.inline) {
          node.setAttribute('data-wx-jump', String(piece.block.startLine))
        }
        // 块里可能有图片占位（画廊）：再挂一个 seg 标记，占位才能定位到这一块、
        // 点开选图浮层；不挂的话点占位只会被当成「点了组件」，跳去源码。
        node.setAttribute('data-wx-seg', `s${anchors.length}`)
      } else if (piece.decor) {
        // 现场生成的装饰块：没有源码行，标记为只读并给出说明，避免点了没反应
        node.setAttribute('data-wx-decor', piece.decor)
        node.setAttribute('title', piece.decor)
      } else if (piece.source) {
        anchors.push({
          id: `s${anchors.length + 1}`,
          kind: 'md',
          label: piece.source.label,
          startLine: piece.source.startLine,
          endLine: piece.source.endLine,
          text: piece.source.text,
        })
        node.setAttribute('data-wx-seg', `s${anchors.length}`)
      }
    })
  }

  const plain = (root.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
  return { html: root.outerHTML, plain, issues: parsed.issues, headings: parsed.headings, anchors }
}

function toStyle(styles: CSSProperties): string {
  return Object.entries(styles)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${String(v)}`)
    .join(';')
}
