import type { CSSProperties } from 'react'
import { marked } from 'marked'
import { toInlineStyle } from '../html-style'
import { contrast, mix } from '../theme-tokens'
import { inlineHtml } from './inline'
import { registerBlock, type BlockRenderer } from './registry'
import type { BlockContext, BlockSegment } from './types'

/* -------------------------------------------------------------------------- */
/* 通用工具                                                                    */
/* -------------------------------------------------------------------------- */

/** 强调色压在某个底色上对比不足时退回正文色：能看清优先于好看 */
function readable(color: string, background: string, fallback: string): string {
  return contrast(color, background) >= 3 ? color : fallback
}

function fontOf(ctx: BlockContext): CSSProperties {
  const family = ctx.theme.styles.container.fontFamily
  return family ? { fontFamily: family } : {}
}

interface Card {
  table: HTMLTableElement
  tbody: HTMLTableSectionElement
}

/**
 * 卡片外壳。
 *
 * 一律用单层 table：微信编辑器和 docx 导出对 td 的背景 / 边框支持最完整，
 * 而 section 的 padding / border / background 在导出 Word 时会整段丢失。
 * `table-layout:fixed` 让 td 上的百分比宽度真正生效。
 */
function card(ctx: BlockContext, extra: CSSProperties = {}): Card {
  const table = ctx.doc.createElement('table')
  table.setAttribute(
    'style',
    toInlineStyle({
      width: '100%',
      borderCollapse: 'collapse',
      tableLayout: 'fixed',
      margin: '0 0 20px',
      ...fontOf(ctx),
      ...extra,
    }),
  )
  const tbody = ctx.doc.createElement('tbody')
  table.appendChild(tbody)
  return { table, tbody }
}

function row(ctx: BlockContext): HTMLTableRowElement {
  return ctx.doc.createElement('tr')
}

/** 单元格：默认无边框、无内边距、顶对齐，调用方按需覆盖 */
function cell(ctx: BlockContext, extra: CSSProperties = {}): HTMLTableCellElement {
  const td = ctx.doc.createElement('td')
  td.setAttribute(
    'style',
    toInlineStyle({ border: 'none', padding: '0', verticalAlign: 'top', ...extra }),
  )
  return td
}

function para(
  ctx: BlockContext,
  style: CSSProperties,
  options: { html?: string; text?: string } = {},
): HTMLParagraphElement {
  const p = ctx.doc.createElement('p')
  p.setAttribute('style', toInlineStyle({ margin: '0', ...style }))
  if (options.html) p.innerHTML = options.html
  else if (options.text !== undefined) p.textContent = options.text
  return p
}

/** 按空行切段落；单行内容里的换行由 inlineHtml 转成 <br> */
function bodyParts(body: string): string[] {
  return body
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
}

/** 空内容时的占位卡片，避免整块「消失」让用户以为语法没生效 */
function placeholderCard(ctx: BlockContext, hint: string): HTMLTableElement {
  const t = ctx.tokens
  const { table, tbody } = card(ctx)
  const tr = row(ctx)
  const td = cell(ctx, {
    border: `1px dashed ${t.border}`,
    borderRadius: '8px',
    padding: '14px 16px',
  })
  td.appendChild(
    para(ctx, { fontSize: '13px', lineHeight: '1.7', color: t.textMuted }, { text: hint }),
  )
  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 0. cover 封面（模板门面，也能当素材单独插入）                                 */
/* -------------------------------------------------------------------------- */

interface CoverPalette {
  from: string
  to: string
  text: string
  muted: string
  kicker: string
}

/**
 * 封面预设配色。
 *
 * 模板里写 `:::cover navy` 就把视觉钉死，换主题时封面不跟着变 ——
 * 封面是模板签名的一部分，正文才跟主题走。
 * 不写参数（`:::cover`）则由主题强调色临时生成一套，用作通用素材。
 */
const COVER_PRESETS: Record<string, CoverPalette> = {
  navy: {
    from: '#16305e',
    to: '#0b1b3a',
    text: '#f5f8ff',
    muted: '#bfd0ea',
    kicker: '#7aa7e8',
  },
  paper: {
    from: '#f4ead7',
    to: '#e5d3b3',
    text: '#2e2519',
    muted: '#6f6250',
    kicker: '#a4712c',
  },
  ink: {
    from: '#1b1d24',
    to: '#0b0c10',
    text: '#f5f2ea',
    muted: '#a9a49a',
    kicker: '#d9b26a',
  },
  mint: {
    from: '#0f6b5f',
    to: '#073b36',
    text: '#f0fdf9',
    muted: '#a8d8cf',
    kicker: '#6fdcc4',
  },
  gold: {
    from: '#3b2c14',
    to: '#1a1207',
    text: '#fdf7e8',
    muted: '#d5bd92',
    kicker: '#e6c281',
  },
}

/** 在白字与黑字之间挑对比度更高的那个，浅色主题的强调色也能用 */
function onColor(background: string): string {
  return contrast('#ffffff', background) >= contrast('#111111', background)
    ? '#ffffff'
    : '#111111'
}

function coverPalette(ctx: BlockContext, arg: string): CoverPalette {
  const preset = COVER_PRESETS[arg.trim().toLowerCase()]
  if (preset) return preset

  const accent = ctx.tokens.accent
  const text = onColor(accent)
  return {
    from: accent,
    to: mix(accent, '#000000', 0.34),
    text,
    muted: mix(text, accent, 0.28),
    kicker: mix(text, accent, 0.1),
  }
}

/** 封面的大字不做行内解析：标题是设计元素，去掉标记符号只留文字 */
function plainTitle(source: string): string {
  return source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`]/g, '')
    .trim()
}

const renderCover: BlockRenderer = (segment, ctx) => {
  const lines = segment.body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  if (!lines.length) {
    return placeholderCard(
      ctx,
      '封面还是空的：第一行写小标签，第二行写标题，第三行写副标题。',
    )
  }

  // 一行只有标题；两行起：第一行当小标签，第二行当标题，其余合并成副标题
  const kicker = lines.length >= 2 ? plainTitle(lines[0]) : ''
  const title = plainTitle(lines.length >= 2 ? lines[1] : lines[0])
  const subtitle = plainTitle(lines.slice(2).join(' '))
  const palette = coverPalette(ctx, segment.arg)

  const { table, tbody } = card(ctx)
  const tr = row(ctx)
  const td = cell(ctx, {
    // 纯色兜底：docx 导出只认 background-color，渐变会丢
    backgroundColor: palette.from,
    backgroundImage: `linear-gradient(135deg, ${palette.from} 0%, ${palette.to} 100%)`,
    borderRadius: '16px',
    padding: '30px 24px 32px',
  })

  if (kicker) {
    const head = para(ctx, { margin: '0 0 16px', lineHeight: '1' })

    const bar = ctx.doc.createElement('span')
    bar.setAttribute(
      'style',
      toInlineStyle({
        display: 'inline-block',
        width: '20px',
        height: '2px',
        marginRight: '8px',
        verticalAlign: 'middle',
        backgroundColor: palette.kicker,
      }),
    )

    const label = ctx.doc.createElement('span')
    label.setAttribute(
      'style',
      toInlineStyle({
        color: palette.kicker,
        fontSize: '11px',
        letterSpacing: '1.4px',
        verticalAlign: 'middle',
      }),
    )
    label.textContent = kicker.toUpperCase()

    head.appendChild(bar)
    head.appendChild(label)
    td.appendChild(head)
  }

  td.appendChild(
    para(
      ctx,
      {
        margin: subtitle ? '0 0 12px' : '0',
        fontSize: '32px',
        lineHeight: '1.24',
        fontWeight: 'bold',
        color: palette.text,
        letterSpacing: '0.5px',
      },
      { text: title },
    ),
  )

  if (subtitle) {
    td.appendChild(
      para(
        ctx,
        {
          margin: '0',
          fontSize: '14px',
          lineHeight: '1.75',
          color: palette.muted,
          letterSpacing: '0.2px',
        },
        { text: subtitle },
      ),
    )
  }

  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 1. intro 引言卡                                                             */
/* -------------------------------------------------------------------------- */

const renderIntro: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const bg = t.accentSoft
  const parts = bodyParts(segment.body)

  if (!parts.length) {
    return placeholderCard(ctx, '引言卡还是空的：在 :::intro 与 ::: 之间写一到两句话。')
  }

  const { table, tbody } = card(ctx)
  const tr = row(ctx)
  const td = cell(ctx, {
    backgroundColor: bg,
    borderLeft: `4px solid ${t.accent}`,
    borderRadius: '0 8px 8px 0',
    padding: '16px 18px',
  })

  parts.forEach((part, index) => {
    td.appendChild(
      para(
        ctx,
        {
          margin: index === parts.length - 1 ? '0' : '0 0 8px',
          fontSize: '15px',
          lineHeight: '1.8',
          color: t.text,
          letterSpacing: '0.3px',
        },
        { html: inlineHtml(ctx, part, bg) },
      ),
    )
  })

  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 2. heading 章节标题                                                         */
/* -------------------------------------------------------------------------- */

/**
 * heading badge 变体：居中的方块编号 + 标题（默认左对齐，加 center 居中）。
 *
 * 用一个居中段落包住 inline-block 方块，而不是再嵌一张 table：table 在
 * 公众号里容易被撑满 100%，方块就不再是「小块」；span 的背景色复制和
 * 导出都稳定，和清单卡的胶囊标签同一套做法。
 */
const renderBadgeHeading = (
  segment: BlockSegment,
  ctx: BlockContext,
  centered: boolean,
): HTMLElement => {
  const t = ctx.tokens
  const lines = segment.body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  // 空标题只留编号占位：占号但不写「章节标题」，等用户填标题后自动出现
  const title = lines[0]
  const extra = lines.slice(1)

  const { table, tbody } = card(ctx, { margin: '36px 0 20px' })
  const tr = row(ctx)
  const td = cell(ctx, { padding: '0' })

  const badgeLine = para(ctx, { margin: '0 0 16px', textAlign: 'center', lineHeight: '1.2' })
  const badge = ctx.doc.createElement('span')
  badge.setAttribute(
    'style',
    toInlineStyle({
      display: 'inline-block',
      padding: '5px 11px',
      backgroundColor: t.accent,
      color: t.onAccent,
      fontSize: '15px',
      fontWeight: 700,
      lineHeight: '1.2',
      letterSpacing: '1px',
      ...fontOf(ctx),
    }),
  )
  badge.textContent = segment.number ?? '01'
  badgeLine.appendChild(badge)
  td.appendChild(badgeLine)

  if (title) {
    td.appendChild(
      para(
        ctx,
        {
          fontSize: '20px',
          fontWeight: 700,
          lineHeight: '1.5',
          color: t.text,
          textAlign: centered ? 'center' : 'left',
        },
        { html: inlineHtml(ctx, title, t.surface) },
      ),
    )
    for (const line of extra) {
      td.appendChild(
        para(
          ctx,
          {
            margin: '8px 0 0',
            fontSize: '14px',
            lineHeight: '1.7',
            color: t.textMuted,
            textAlign: centered ? 'center' : 'left',
          },
          { html: inlineHtml(ctx, line, t.surface) },
        ),
      )
    }
  }

  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

const renderHeading: BlockRenderer = (segment, ctx) => {
  const args = segment.arg
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  const centered = args.includes('center')
  // badge：居中方块编号 + 标题（教育、干货类分节常用；加 center 则标题居中）
  if (args.includes('badge')) {
    return renderBadgeHeading(segment, ctx, centered)
  }

  const t = ctx.tokens
  const lines = segment.body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  const title = lines[0] ?? '章节标题'
  const extra = lines.slice(1)

  // 这一块必须用 separate：collapse 模式下 td 的边框画在网格线正中（一半在
  // 单元格内、一半在外），底部横线会比右侧色块的底边低 1px，看起来像「线没对齐」。
  // separate + border-spacing:0 让边框落在单元格内侧，横线与色块底边严丝合缝。
  const { table, tbody } = card(ctx, {
    margin: '30px 0 16px',
    borderCollapse: 'separate',
    borderSpacing: '0',
  })
  const tr = row(ctx)

  const badge = cell(ctx, {
    width: '14%',
    backgroundColor: t.accent,
    padding: '9px 2px',
    textAlign: 'center',
    verticalAlign: 'middle',
  })
  badge.appendChild(
    para(
      ctx,
      {
        fontSize: '17px',
        fontWeight: 700,
        lineHeight: '1.2',
        letterSpacing: '0.5px',
        color: t.onAccent,
      },
      { text: segment.number ?? '01' },
    ),
  )

  // 上 6 / 下 3：横线占 2px，色块通高。这组内边距让标题的视觉中心落在色块
  // 中心上（旧值 2/6 会把标题顶高约 3px，看着像浮在色块上方）。
  const main = cell(ctx, {
    width: '86%',
    padding: '6px 0 3px 12px',
    verticalAlign: 'middle',
    borderBottom: `2px solid ${t.accent}`,
  })
  main.appendChild(
    para(
      ctx,
      {
        fontSize: '18px',
        fontWeight: 700,
        lineHeight: '1.5',
        color: t.text,
        ...(centered ? { textAlign: 'center' } : {}),
      },
      { html: inlineHtml(ctx, title, t.surface) },
    ),
  )
  for (const line of extra) {
    main.appendChild(
      para(
        ctx,
        {
          margin: '6px 0 0',
          fontSize: '14px',
          lineHeight: '1.7',
          color: t.textMuted,
          ...(centered ? { textAlign: 'center' } : {}),
        },
        { html: inlineHtml(ctx, line, t.surface) },
      ),
    )
  }

  tr.append(badge, main)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 3. toc 目录                                                                 */
/* -------------------------------------------------------------------------- */

const TOC_LIMIT = 12

/** 单行目录项：编号 + 标题，末项不加分隔线 */
function tocItem(ctx: BlockContext, number: string, title: string, last: boolean): HTMLElement {
  const t = ctx.tokens
  const p = para(ctx, {
    padding: '6px 0',
    fontSize: '14px',
    lineHeight: '1.6',
    color: t.text,
    ...(last ? {} : { borderBottom: `1px dashed ${t.border}` }),
  })
  // 普通 ## 标题自带「一、」这类序号，编号位留空，别把序号再印一遍
  if (number) {
    const num = ctx.doc.createElement('span')
    num.setAttribute(
      'style',
      toInlineStyle({
        display: 'inline-block',
        minWidth: '24px',
        marginRight: '6px',
        fontSize: '13px',
        fontWeight: 700,
        color: t.accent,
      }),
    )
    num.textContent = number
    p.appendChild(num)
  }
  const label = ctx.doc.createElement('span')
  label.textContent = title
  p.append(label)
  return p
}

const renderToc: BlockRenderer = (_segment, ctx) => {
  const t = ctx.tokens
  // 没有章节就不生成目录。以前这里会渲染一句「目录还是空的：……」，
  // 那是给编辑器看的脚手架提示，一旦复制进公众号就是读者能看到的怪文字。
  // 正文渲染管线会提前跳过空目录，这里返回空表只是兜底。
  if (!ctx.headings.length) return card(ctx, { margin: '0' }).table

  const { table, tbody } = card(ctx, { margin: '0 0 24px' })
  const tr = row(ctx)
  const td = cell(ctx, {
    backgroundColor: t.surfaceSunken,
    borderLeft: `3px solid ${t.accent}`,
    borderRadius: '0 6px 6px 0',
    padding: '16px 18px',
  })

  td.appendChild(
    para(
      ctx,
      {
        margin: '0 0 10px',
        fontSize: '12px',
        fontWeight: 600,
        letterSpacing: '3px',
        lineHeight: '1.4',
        color: t.textMuted,
      },
      { text: '目录' },
    ),
  )

  const shown = ctx.headings.slice(0, TOC_LIMIT)
  shown.forEach((heading, index) => {
    td.appendChild(tocItem(ctx, heading.number, heading.title, index === shown.length - 1))
  })

  const rest = ctx.headings.length - shown.length
  if (rest > 0) {
    td.appendChild(
      para(
        ctx,
        { margin: '8px 0 0', fontSize: '12px', lineHeight: '1.6', color: t.textMuted },
        { text: `…还有 ${rest} 个章节` },
      ),
    )
  }

  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 4. quote 金句卡                                                             */
/* -------------------------------------------------------------------------- */

/** 末行形如「—— 作者」时抽成署名 */
const AUTHOR_RE = /^[—–\-~]{1,3}\s*(\S.*)$/

/** 金句变体：oneliner 一句话亮点卡 / center 居中金句分隔（kit 层各有对应长相） */
function quoteVariantCard(ctx: BlockContext, body: string, variant: 'oneliner' | 'center'): HTMLElement {
  const t = ctx.tokens
  const parts = bodyParts(body)

  let author = ''
  if (parts.length > 1) {
    const match = parts[parts.length - 1].match(AUTHOR_RE)
    if (match) {
      author = match[1].trim()
      parts.pop()
    }
  }
  if (!parts.length) {
    return placeholderCard(ctx, '金句卡还是空的：写一句值得被引用的话，末行可用「—— 作者」署名。')
  }

  if (variant === 'center') {
    return para(
      ctx,
      {
        margin: '22px 0',
        padding: '12px 0',
        borderTop: `1px solid ${t.border}`,
        borderBottom: `1px solid ${t.border}`,
        textAlign: 'center',
        fontSize: '14px',
        fontWeight: 700,
        letterSpacing: '1px',
        lineHeight: '1.9',
        color: readable(t.accent, t.surface, t.text),
      },
      { html: inlineHtml(ctx, parts.join(' '), t.surface) },
    )
  }

  const wrap = para(ctx, { margin: '6px 0 22px', textAlign: 'center', lineHeight: '2.1' })
  parts.forEach((part) => {
    const span = ctx.doc.createElement('span')
    span.setAttribute(
      'style',
      toInlineStyle({
        display: 'inline-block',
        fontSize: '16px',
        fontWeight: 700,
        color: readable(t.accent, t.surface, t.text),
        borderBottom: `3px solid ${t.accentSoft}`,
        paddingBottom: '2px',
        margin: '0 0 8px',
        ...fontOf(ctx),
      }),
    )
    span.innerHTML = inlineHtml(ctx, part, t.surface)
    wrap.appendChild(span)
    wrap.appendChild(ctx.doc.createElement('br'))
  })
  if (author) {
    wrap.appendChild(
      para(ctx, { margin: '2px 0 0', fontSize: '13px', lineHeight: '1.6', color: t.textMuted }, {
        text: `—— ${author}`,
      }),
    )
  }
  return wrap
}

const renderQuote: BlockRenderer = (segment, ctx) => {
  const variant = segment.arg.trim().toLowerCase().split(/\s+/)[0]
  if (variant === 'oneliner' || variant === 'center') {
    return quoteVariantCard(ctx, segment.body, variant)
  }
  const t = ctx.tokens
  const bg = t.accentSoft
  const parts = bodyParts(segment.body)

  let author = ''
  if (parts.length > 1) {
    const match = parts[parts.length - 1].match(AUTHOR_RE)
    if (match) {
      author = match[1].trim()
      parts.pop()
    }
  }

  if (!parts.length) {
    return placeholderCard(ctx, '金句卡还是空的：写一句值得被引用的话，末行可用「—— 作者」署名。')
  }

  const { table, tbody } = card(ctx, { margin: '6px 0 22px' })
  const tr = row(ctx)
  const td = cell(ctx, {
    backgroundColor: bg,
    borderTop: `1px solid ${t.accentBorder}`,
    borderBottom: `1px solid ${t.accentBorder}`,
    borderRadius: '10px',
    padding: '22px 20px 18px',
    textAlign: 'center',
  })

  const mark = para(
    ctx,
    { margin: '0 0 2px', fontSize: '26px', lineHeight: '1', fontWeight: 700, color: t.accentBorder },
    { text: '“' },
  )
  // 纯装饰字符，算纯文本时剔除，避免复制出孤立的引号
  mark.setAttribute('data-wx-deco', '')
  td.appendChild(mark)

  parts.forEach((part) => {
    td.appendChild(
      para(
        ctx,
        {
          margin: '0 0 4px',
          fontSize: '17px',
          fontWeight: 600,
          lineHeight: '1.9',
          letterSpacing: '0.5px',
          color: t.text,
          textAlign: 'center',
        },
        { html: inlineHtml(ctx, part, bg) },
      ),
    )
  })

  if (author) {
    td.appendChild(
      para(
        ctx,
        { margin: '14px 0 0', fontSize: '13px', lineHeight: '1.6', color: t.textMuted, textAlign: 'right' },
        { html: `—— ${inlineHtml(ctx, author, bg)}` },
      ),
    )
  }

  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 5. stats 数据卡                                                             */
/* -------------------------------------------------------------------------- */

interface StatGroup {
  value: string
  label: string
}

/** 每行「数值 | 说明」，首个半角或全角竖线分割 */
function parseStats(body: string): StatGroup[] {
  const groups: StatGroup[] = []
  for (const line of body.split('\n')) {
    const text = line.trim()
    if (!text) continue
    const index = text.search(/[|｜]/)
    if (index < 0) groups.push({ value: text, label: '' })
    else groups.push({ value: text.slice(0, index).trim(), label: text.slice(index + 1).trim() })
  }
  return groups.filter((group) => group.value || group.label)
}

const renderStats: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const groups = parseStats(segment.body)

  if (!groups.length) {
    return placeholderCard(ctx, '数据卡还是空的：每行写「98% | 用户满意度」。')
  }

  const cols = Math.min(3, Math.max(2, groups.length))
  const width = `${Math.floor(100 / cols)}%`
  const { table, tbody } = card(ctx)

  for (let start = 0; start < groups.length; start += cols) {
    const slice = groups.slice(start, start + cols)
    const tr = row(ctx)

    for (const group of slice) {
      const td = cell(ctx, {
        width,
        backgroundColor: t.surfaceSunken,
        border: `1px solid ${t.border}`,
        padding: '16px 8px',
        textAlign: 'center',
      })
      td.appendChild(
        para(
          ctx,
          {
            fontSize: '21px',
            fontWeight: 700,
            lineHeight: '1.25',
            color: readable(t.accent, t.surfaceSunken, t.text),
          },
          { html: inlineHtml(ctx, group.value, t.surfaceSunken) },
        ),
      )
      if (group.label) {
        td.appendChild(
          para(
            ctx,
            { margin: '6px 0 0', fontSize: '12px', lineHeight: '1.6', color: t.textMuted },
            { html: inlineHtml(ctx, group.label, t.surfaceSunken) },
          ),
        )
      }
      tr.appendChild(td)
    }

    // 只填了一格时补一个「再补一组」，暗示这里是多列结构
    if (slice.length === 1 && groups.length === 1) {
      const pad = cell(ctx, {
        width: '50%',
        border: `1px dashed ${t.border}`,
        padding: '16px 8px',
        textAlign: 'center',
      })
      pad.appendChild(
        para(
          ctx,
          { fontSize: '12px', lineHeight: '1.6', color: t.textMuted },
          { html: '再补一组<br>数据更完整' },
        ),
      )
      tr.appendChild(pad)
    }

    tbody.appendChild(tr)
  }

  return table
}

/* -------------------------------------------------------------------------- */
/* 6. gallery 画廊                                                             */
/* -------------------------------------------------------------------------- */

interface Shot {
  src: string
  alt: string
}

const IMG_LINE = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)$/

/** 每行一张 Markdown 图片；`wx-img:<id>` 原样保留，交给 resolveImage 解析 */
function parseGallery(body: string): Shot[] {
  const shots: Shot[] = []
  for (const line of body.split('\n')) {
    const text = line.trim()
    if (!text) continue
    const match = text.match(IMG_LINE)
    if (match) shots.push({ alt: match[1].trim(), src: match[2].trim() })
  }
  return shots
}

const renderGallery: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const shots = parseGallery(segment.body)

  if (!shots.length) {
    return placeholderCard(ctx, '画廊还是空的：每行放一张图片，两张并排、三张成三列。')
  }

  const cols = shots.length >= 3 ? 3 : shots.length
  const width = `${Math.floor(100 / cols)}%`
  const { table, tbody } = card(ctx)

  for (let start = 0; start < shots.length; start += cols) {
    const slice = shots.slice(start, start + cols)
    const tr = row(ctx)

    for (const shot of slice) {
      const td = cell(ctx, { width, padding: '4px' })

      const img = ctx.doc.createElement('img')
      img.setAttribute('src', shot.src)
      img.setAttribute('alt', shot.alt)
      img.setAttribute('loading', 'lazy')
      img.setAttribute('decoding', 'async')
      img.setAttribute(
        'style',
        toInlineStyle({
          width: '100%',
          maxWidth: '100%',
          display: 'block',
          margin: '0',
          borderRadius: t.radius,
        }),
      )
      td.appendChild(img)

      if (shot.alt) {
        td.appendChild(
          para(
            ctx,
            {
              margin: '6px 0 0',
              fontSize: '12px',
              lineHeight: '1.6',
              color: t.textMuted,
              textAlign: 'center',
            },
            { html: inlineHtml(ctx, shot.alt, t.surface) },
          ),
        )
      }

      tr.appendChild(td)
    }

    tbody.appendChild(tr)
  }

  return table
}

/* -------------------------------------------------------------------------- */
/* 7. dialogue 对话                                                            */
/* -------------------------------------------------------------------------- */

interface Turn {
  side: 'left' | 'right'
  name: string
  text: string
}

const LEFT_LABEL = /^(左|左方|左侧|对方|a)$/i
const RIGHT_LABEL = /^(右|右方|右侧|我方|b)$/i

/**
 * 每行一轮对话。首个竖线左侧是「方向」或「角色名」：
 * - 左 / 右 / 对方 / 我方 → 指定方向，不带角色名
 * - 其它短词（≤8 字）→ 当作角色名，方向自动交替
 */
function parseDialogue(body: string): Turn[] {
  const turns: Turn[] = []
  let auto: 'left' | 'right' = 'left'

  for (const line of body.split('\n')) {
    const text = line.trim()
    if (!text) continue

    const index = text.search(/[|｜]/)
    const head = index >= 0 ? text.slice(0, index).trim() : ''
    let rest = index >= 0 ? text.slice(index + 1).trim() : text

    let side: 'left' | 'right'
    let name = ''

    if (head && LEFT_LABEL.test(head)) side = 'left'
    else if (head && RIGHT_LABEL.test(head)) side = 'right'
    else if (head && head.length <= 8) {
      side = auto
      name = head
    } else {
      side = auto
      rest = text
    }

    auto = side === 'left' ? 'right' : 'left'
    turns.push({ side, name, text: rest })
  }

  return turns
}

/** 气泡列宽：两侧各 46%，中间留 8% 做间距，保证手机宽度下每行能放下 8–9 个汉字 */
const BUBBLE_WIDTH = '46%'
const BUBBLE_GAP = '8%'

function bubble(ctx: BlockContext, turn: Turn): HTMLTableCellElement {
  const t = ctx.tokens
  const bg = turn.side === 'left' ? t.accentSoft : t.surfaceSunken

  const td = cell(ctx, {
    width: BUBBLE_WIDTH,
    backgroundColor: bg,
    borderRadius: '12px',
    padding: '10px 12px',
  })

  if (turn.name) {
    td.appendChild(
      para(
        ctx,
        { margin: '0 0 4px', fontSize: '12px', fontWeight: 600, lineHeight: '1.4', color: t.textMuted },
        { html: inlineHtml(ctx, turn.name, bg) },
      ),
    )
  }
  td.appendChild(
    para(
      ctx,
      { fontSize: '14px', lineHeight: '1.7', color: t.text },
      { html: inlineHtml(ctx, turn.text, bg) },
    ),
  )

  return td
}

const renderDialogue: BlockRenderer = (segment, ctx) => {
  const turns = parseDialogue(segment.body)

  if (!turns.length) {
    return placeholderCard(ctx, '对话还是空的：每行写「左 | 内容」或「角色名 | 内容」。')
  }

  const { table, tbody } = card(ctx, { margin: '6px 0 20px' })

  for (const turn of turns) {
    const tr = row(ctx)
    tr.appendChild(turn.side === 'left' ? bubble(ctx, turn) : cell(ctx, { width: BUBBLE_WIDTH }))
    tr.appendChild(cell(ctx, { width: BUBBLE_GAP }))
    tr.appendChild(turn.side === 'right' ? bubble(ctx, turn) : cell(ctx, { width: BUBBLE_WIDTH }))
    tbody.appendChild(tr)
  }

  return table
}

/* -------------------------------------------------------------------------- */
/* 8. divider 分割                                                             */
/* -------------------------------------------------------------------------- */

const renderDivider: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const kind = segment.arg.trim().toLowerCase()

  if (kind === 'line') {
    return para(ctx, {
      margin: '26px 0',
      height: '0',
      fontSize: '0',
      lineHeight: '0',
      borderTop: `1px solid ${t.border}`,
    })
  }

  if (kind === 'short') {
    const p = para(ctx, { margin: '26px 0', fontSize: '0', lineHeight: '0', textAlign: 'center' })
    const bar = ctx.doc.createElement('span')
    bar.setAttribute(
      'style',
      toInlineStyle({ display: 'inline-block', width: '42px', height: '0', borderTop: `2px solid ${t.accent}` }),
    )
    p.appendChild(bar)
    return p
  }

  const p = para(ctx, {
    margin: '24px 0',
    fontSize: '12px',
    lineHeight: '1',
    textAlign: 'center',
  })
  for (let i = 0; i < 3; i += 1) {
    const dot = ctx.doc.createElement('span')
    dot.setAttribute(
      'style',
      toInlineStyle({ display: 'inline-block', margin: '0 5px', color: t.accentBorder }),
    )
    dot.textContent = '●'
    p.appendChild(dot)
  }
  p.setAttribute('data-wx-deco', '')
  return p
}

/* -------------------------------------------------------------------------- */
/* 9. steps 步骤条                                                            */
/* -------------------------------------------------------------------------- */

export interface StepItem {
  title: string
  detail: string
}

/** 「左 | 右」按第一个竖线切；没有竖线时整行当左值 */
function splitPair(line: string): { left: string; right: string } | null {
  const text = line.trim()
  if (!text) return null
  const idx = text.indexOf('|')
  if (idx < 0) return { left: text, right: '' }
  return { left: text.slice(0, idx).trim(), right: text.slice(idx + 1).trim() }
}

/** 每行「步骤标题 | 做法」，做法可省 */
export function parseSteps(body: string): StepItem[] {
  const steps: StepItem[] = []
  for (const line of body.split('\n')) {
    const pair = splitPair(line)
    if (pair?.left) steps.push({ title: pair.left, detail: pair.right })
  }
  return steps
}

const renderSteps: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const steps = parseSteps(segment.body)

  if (!steps.length) {
    return placeholderCard(ctx, '步骤条还是空的：每行写「步骤标题 | 做法」，编号自动生成。')
  }

  const { table, tbody } = card(ctx)
  steps.forEach((step, index) => {
    const tr = row(ctx)
    const badge = cell(ctx, { width: '40px', padding: '14px 8px 14px 0', verticalAlign: 'top' })
    badge.appendChild(
      para(
        ctx,
        {
          width: '24px',
          height: '24px',
          lineHeight: '24px',
          borderRadius: '6px',
          backgroundColor: t.accent,
          color: '#FFFFFF',
          fontSize: '12px',
          fontWeight: 700,
          textAlign: 'center',
        },
        { text: String(index + 1).padStart(2, '0') },
      ),
    )
    tr.appendChild(badge)

    const body = cell(ctx, { padding: '12px 0', verticalAlign: 'top' })
    body.appendChild(
      para(
        ctx,
        { fontSize: '15px', fontWeight: 600, lineHeight: '1.5', color: t.text },
        { html: inlineHtml(ctx, step.title, t.surface) },
      ),
    )
    if (step.detail) {
      body.appendChild(
        para(
          ctx,
          { margin: '4px 0 0', fontSize: '13px', lineHeight: '1.7', color: t.textMuted },
          { html: inlineHtml(ctx, step.detail, t.surface) },
        ),
      )
    }
    tr.appendChild(body)
    tbody.appendChild(tr)
  })
  return table
}

/* -------------------------------------------------------------------------- */
/* 10. timeline 时间线                                                         */
/* -------------------------------------------------------------------------- */

export interface TimelineItem {
  time: string
  event: string
}

/** 每行「时间点 | 发生的事」 */
export function parseTimeline(body: string): TimelineItem[] {
  const items: TimelineItem[] = []
  for (const line of body.split('\n')) {
    const pair = splitPair(line)
    if (pair?.left) items.push({ time: pair.left, event: pair.right })
  }
  return items
}

const renderTimeline: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const items = parseTimeline(segment.body)

  if (!items.length) {
    return placeholderCard(ctx, '时间线还是空的：每行写「时间点 | 发生的事」。')
  }

  const { table, tbody } = card(ctx)
  for (const item of items) {
    const tr = row(ctx)
    const timeCell = cell(ctx, {
      width: '26%',
      padding: '4px 10px 18px 0',
      verticalAlign: 'top',
    })
    timeCell.appendChild(
      para(
        ctx,
        {
          fontSize: '12px',
          fontWeight: 600,
          lineHeight: '1.6',
          color: readable(t.accent, t.surface, t.text),
        },
        { html: inlineHtml(ctx, item.time, t.surface) },
      ),
    )
    tr.appendChild(timeCell)
    // 中间列用左边框连成竖轴，圆点落在每条事件顶部
    const rail = cell(ctx, {
      width: '16px',
      padding: '4px 0 18px',
      verticalAlign: 'top',
      borderLeft: `2px solid ${t.accentBorder}`,
    })
    rail.appendChild(
      para(ctx, { margin: '0 0 0 -5px', fontSize: '10px', lineHeight: '1.6', color: t.accent }, { text: '●' }),
    )
    tr.appendChild(rail)
    const eventCell = cell(ctx, { padding: '2px 0 18px 12px', verticalAlign: 'top' })
    eventCell.appendChild(
      para(
        ctx,
        { fontSize: '14px', lineHeight: '1.7', color: t.text },
        { html: inlineHtml(ctx, item.event, t.surface) },
      ),
    )
    tr.appendChild(eventCell)
    tbody.appendChild(tr)
  }
  return table
}

/* -------------------------------------------------------------------------- */
/* 11. cards 并列卡                                                            */
/* -------------------------------------------------------------------------- */

export interface CompareItem {
  title: string
  detail: string
}

/** 每行「名称 | 一句话说明」 */
export function parseCards(body: string): CompareItem[] {
  const items: CompareItem[] = []
  for (const line of body.split('\n')) {
    const pair = splitPair(line)
    if (pair?.left) items.push({ title: pair.left, detail: pair.right })
  }
  return items
}

const renderCards: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const items = parseCards(segment.body)

  if (!items.length) {
    return placeholderCard(ctx, '并列卡还是空的：每行写「名称 | 一句话说明」，2–4 组并排对比。')
  }

  const cols = Math.min(3, Math.max(1, items.length))
  const width = `${Math.floor(100 / cols)}%`
  const { table, tbody } = card(ctx)

  for (let start = 0; start < items.length; start += cols) {
    const slice = items.slice(start, start + cols)
    const tr = row(ctx)
    for (const item of slice) {
      const td = cell(ctx, {
        width,
        padding: '14px 12px',
        verticalAlign: 'top',
        border: `1px solid ${t.border}`,
        borderRadius: '8px',
      })
      td.appendChild(
        para(
          ctx,
          {
            fontSize: '14px',
            fontWeight: 600,
            lineHeight: '1.5',
            color: readable(t.accent, t.surface, t.text),
          },
          { html: inlineHtml(ctx, item.title, t.surface) },
        ),
      )
      if (item.detail) {
        td.appendChild(
          para(
            ctx,
            { margin: '6px 0 0', fontSize: '12px', lineHeight: '1.7', color: t.textMuted },
            { html: inlineHtml(ctx, item.detail, t.surface) },
          ),
        )
      }
      tr.appendChild(td)
    }
    tbody.appendChild(tr)
  }
  return table
}

/* -------------------------------------------------------------------------- */
/* 12. tags 关键词标签                                                          */
/* -------------------------------------------------------------------------- */

/** 每行一个关键词（空行忽略） */
export function parseTags(body: string): string[] {
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

const renderTags: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const tags = parseTags(segment.body)

  if (!tags.length) {
    return placeholderCard(ctx, '标签还是空的：每行写一个关键词，3–6 个排成一行。')
  }

  const wrap = para(ctx, { margin: '0 0 20px', lineHeight: '2.2' })
  for (const tag of tags) {
    const pill = ctx.doc.createElement('span')
    pill.setAttribute(
      'style',
      toInlineStyle({
        display: 'inline-block',
        margin: '0 8px 8px 0',
        padding: '2px 12px',
        borderRadius: '999px',
        backgroundColor: t.accentSoft,
        color: readable(t.accent, t.accentSoft, t.text),
        fontSize: '12px',
        lineHeight: '1.8',
        ...fontOf(ctx),
      }),
    )
    pill.textContent = tag
    wrap.appendChild(pill)
  }
  return wrap
}

/* -------------------------------------------------------------------------- */
/* 13. note 提示卡                                                             */
/* -------------------------------------------------------------------------- */

const renderNote: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const variant = segment.arg.trim().toLowerCase().split(/\s+/)[0]
  const tip = variant === 'tip'
  const bg = tip ? t.surfaceSunken : t.accentSoft
  const lines = segment.body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  if (!lines.length) {
    return placeholderCard(
      ctx,
      tip ? '提示卡还是空的：写一句原文里的建议或补充说明。' : '提示卡还是空的：写一句原文里的风险或注意事项。',
    )
  }

  const { table, tbody } = card(ctx, { margin: '6px 0 20px' })
  const tr = row(ctx)
  const td = cell(ctx, {
    backgroundColor: bg,
    borderLeft: `3px solid ${tip ? t.accentBorder : t.accent}`,
    borderRadius: '0 8px 8px 0',
    padding: '12px 16px',
  })
  for (const line of lines) {
    td.appendChild(
      para(
        ctx,
        {
          margin: '0 0 4px',
          fontSize: '13px',
          lineHeight: '1.75',
          color: t.text,
          fontWeight: tip ? 400 : 600,
        },
        { html: inlineHtml(ctx, line, bg) },
      ),
    )
  }
  tr.appendChild(td)
  tbody.appendChild(tr)
  return table
}

/* -------------------------------------------------------------------------- */
/* 14. list 清单卡                                                             */
/* -------------------------------------------------------------------------- */

/** 与并列卡同构：每行「短语」或「短语 | 一句话说明」 */
function parseList(body: string): CompareItem[] {
  return parseCards(body)
}

const renderList: BlockRenderer = (segment, ctx) => {
  const t = ctx.tokens
  const items = parseList(segment.body)

  if (!items.length) {
    return placeholderCard(ctx, '清单还是空的：每行一条要点，可写「短语 | 一句话说明」。')
  }

  const { table, tbody } = card(ctx, { margin: '0 0 20px' })
  for (const item of items) {
    const tr = row(ctx)
    const td = cell(ctx, { padding: '0 0 10px', verticalAlign: 'top' })
    const line = para(ctx, { margin: '0', lineHeight: '2.1' })
    const pill = ctx.doc.createElement('span')
    pill.setAttribute(
      'style',
      toInlineStyle({
        display: 'inline-block',
        padding: '2px 12px',
        borderRadius: '999px',
        backgroundColor: t.accentSoft,
        color: readable(t.accent, t.accentSoft, t.text),
        fontSize: '13px',
        fontWeight: 600,
        lineHeight: '1.9',
        ...fontOf(ctx),
      }),
    )
    pill.innerHTML = inlineHtml(ctx, item.title, t.accentSoft)
    line.appendChild(pill)
    td.appendChild(line)
    if (item.detail) {
      td.appendChild(
        para(
          ctx,
          { margin: '2px 0 0 14px', fontSize: '13px', lineHeight: '1.7', color: t.textMuted },
          { html: inlineHtml(ctx, item.detail, t.surface) },
        ),
      )
    }
    tr.appendChild(td)
    tbody.appendChild(tr)
  }
  return table
}

/* -------------------------------------------------------------------------- */
/* 15. center 居中块                                                            */
/* -------------------------------------------------------------------------- */

/** center 块允许的标签：组件子树会跳过 walk/cleanUnsupported，这里自己兜底 */
const CENTER_TAGS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li',
  'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'hr',
  'br', 'strong', 'b', 'em', 'i', 'a', 'del', 's', 'span',
])
const CENTER_LINK = /^(https?:|mailto:|tel:|#)/i

/**
 * 整块居中：正文按 Markdown 解析，再给每个标签套上主题样式。
 *
 * 组件根节点会被 render 的 walk 跳过（组件自带完整排版），所以这里要自己
 * 做标签白名单清洗，并把 p / h1–h6 / blockquote 等主题样式贴回去，额外加
 * text-align:center；否则普通段落会丢掉字号、行距和颜色。
 */
const renderCenter: BlockRenderer = (segment, ctx) => {
  const wrap = ctx.doc.createElement('section')
  const body = segment.body.trim()
  if (!body) return wrap

  wrap.setAttribute(
    'style',
    toInlineStyle({ margin: '0 0 20px', textAlign: 'center', ...fontOf(ctx) }),
  )

  const holder = ctx.doc.createElement('div')
  holder.innerHTML = marked.parse(body, { async: false }) as string

  // 白名单清洗：保留文字，去掉 script/style/事件属性等
  for (const el of Array.from(holder.querySelectorAll<HTMLElement>('*'))) {
    const tag = el.tagName.toLowerCase()
    if (!CENTER_TAGS.has(tag)) {
      el.replaceWith(...Array.from(el.childNodes))
      continue
    }
    if (tag === 'a') {
      const href = el.getAttribute('href') ?? ''
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name)
      if (CENTER_LINK.test(href)) el.setAttribute('href', href)
    } else if (tag === 'img') {
      const src = el.getAttribute('src') ?? ''
      const alt = el.getAttribute('alt') ?? ''
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name)
      el.setAttribute('src', src)
      if (alt) el.setAttribute('alt', alt)
    } else {
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name)
    }
  }

  const styles = ctx.theme.styles as unknown as Record<string, CSSProperties | undefined>
  const centerTags = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'])
  for (const el of Array.from(holder.querySelectorAll<HTMLElement>('*'))) {
    const tag = el.tagName.toLowerCase()
    const base: CSSProperties = { ...(styles[tag] ?? {}) }
    if (tag === 'img') {
      el.setAttribute(
        'style',
        toInlineStyle({ ...base, display: 'block', margin: '0 auto', maxWidth: '100%' }),
      )
      continue
    }
    if (centerTags.has(tag)) base.textAlign = 'center'
    if (Object.keys(base).length) el.setAttribute('style', toInlineStyle(base))
  }

  while (holder.firstChild) wrap.appendChild(holder.firstChild)
  return wrap
}

/* -------------------------------------------------------------------------- */
/* 注册                                                                        */
/* -------------------------------------------------------------------------- */

/** 由 blocks/index.ts 在模块加载时调用一次 */
export function registerComponents(): void {
  registerBlock('cover', renderCover)
  registerBlock('intro', renderIntro)
  registerBlock('heading', renderHeading)
  registerBlock('toc', renderToc)
  registerBlock('quote', renderQuote)
  registerBlock('stats', renderStats)
  registerBlock('gallery', renderGallery)
  registerBlock('dialogue', renderDialogue)
  registerBlock('divider', renderDivider)
  registerBlock('steps', renderSteps)
  registerBlock('timeline', renderTimeline)
  registerBlock('cards', renderCards)
  registerBlock('tags', renderTags)
  registerBlock('note', renderNote)
  registerBlock('list', renderList)
  registerBlock('center', renderCenter)
}

/** 供素材面板与回归用例复用同一份解析逻辑 */
export { parseStats, parseGallery, parseDialogue }
export type { StatGroup, Shot, Turn }
