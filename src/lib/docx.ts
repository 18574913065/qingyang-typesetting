/**
 * 把渲染后的内联样式 HTML 转换成真正的 .docx（OOXML）文件。
 *
 * 之前的导出只是把 HTML 存成 .doc（Word 会以「网页」模式打开，
 * 文件本质是 HTML 而非 OOXML）。这里用 docx 库重新构建文档，
 * 逐个元素把内联样式映射为段落 / 文字 / 表格 / 图片，
 * 输出的 .docx 能被 Word、WPS、Pages 正常识别。
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IParagraphOptions,
  type ParagraphChild,
} from 'docx'

/** A4 正文可用宽度（twips），用于表格列宽估算 */
const CONTENT_WIDTH = 9638
/** 图片最大宽度（px，96dpi），与 Word 正文宽度大致对应 */
const MAX_IMAGE_WIDTH = 600

type StyleMap = Record<string, string>

type FontSpec = {
  ascii: string
  hAnsi: string
  eastAsia: string
  cs: string
}

type ImageType = 'jpg' | 'png' | 'gif' | 'bmp'

type InlineState = {
  bold: boolean
  italics: boolean
  underline: boolean
  strike: boolean
  color?: string
  size?: number
  font?: FontSpec
  shading?: string
}

type ImageEntry = {
  data: Uint8Array
  width: number
  height: number
  type: ImageType
}

type BorderSpec = {
  style: (typeof BorderStyle)[keyof typeof BorderStyle]
  size: number
  color: string
  space: number
}

type DocContext = {
  images: Map<Element, ImageEntry | null>
  olRefs: Map<Element, string>
  numberingConfig: {
    reference: string
    levels: {
      level: number
      format: (typeof LevelFormat)[keyof typeof LevelFormat]
      text: string
      alignment: (typeof AlignmentType)[keyof typeof AlignmentType]
    }[]
  }[]
}

/** docx 的段落选项全部是 readonly，这里用可变对象组装后统一收窄 */
type ParagraphOptionsDraft = Record<string, unknown>

/* -------------------------------------------------------------------------- */
/* 样式解析                                                                    */
/* -------------------------------------------------------------------------- */

function parseStyle(el: Element): StyleMap {
  const out: StyleMap = {}
  const raw = el.getAttribute('style') ?? ''
  for (const part of raw.split(';')) {
    const index = part.indexOf(':')
    if (index < 0) continue
    const key = part.slice(0, index).trim().toLowerCase()
    const value = part.slice(index + 1).trim()
    if (key && value) out[key] = value
  }
  return out
}

/** #rgb / #rrggbb / rgb() → RRGGBB */
function normalizeColor(value?: string): string | undefined {
  if (!value) return undefined
  const raw = value.trim().toLowerCase()
  if (!raw || raw === 'transparent' || raw === 'inherit' || raw === 'initial') return undefined
  if (raw.startsWith('#')) {
    const hex = raw.slice(1)
    if (hex.length === 3) {
      return hex
        .split('')
        .map((char) => char + char)
        .join('')
        .toUpperCase()
    }
    if (hex.length === 6) return hex.toUpperCase()
    return undefined
  }
  const rgb = raw.match(/^rgba?\(([^)]+)\)$/)
  if (rgb) {
    const [r, g, b] = rgb[1].split(',').map((part) => Number(part.trim()))
    if ([r, g, b].every((value) => Number.isFinite(value))) {
      return [r, g, b]
        .map((value) => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    }
  }
  return undefined
}

/** px → 半磅（docx 的字号单位是半磅，16px ≈ 12pt = 24） */
function fontSizeToHalfPoints(value?: string): number | undefined {
  if (!value) return undefined
  const match = value.match(/^([\d.]+)\s*(px|pt|em|rem)?$/)
  if (!match) return undefined
  const num = Number(match[1])
  if (!Number.isFinite(num)) return undefined
  const unit = match[2] ?? 'px'
  if (unit === 'pt') return Math.round(num * 2)
  if (unit === 'em' || unit === 'rem') return Math.round(num * 16 * 1.5)
  return Math.round(num * 1.5)
}

/** px → twips */
function pxToTwips(value?: string): number | undefined {
  if (!value) return undefined
  const num = Number.parseFloat(value)
  if (!Number.isFinite(num)) return undefined
  return Math.round(num * 15)
}

const MONO_FONTS = ['jetbrains mono', 'sfmono-regular', 'consolas', 'liberation mono', 'menlo', 'monospace']
const SERIF_FONTS = ['georgia', 'songti sc', 'simsun', 'noto serif sc', 'serif']
const SANS_FONTS = [
  '-apple-system',
  'blinkmacsystemfont',
  'pingfang sc',
  'hiragino sans gb',
  'microsoft yahei',
  'helvetica neue',
  'sans-serif',
]

function pickFont(family?: string): FontSpec | undefined {
  if (!family) return undefined
  const first = family.split(',')[0].trim().replace(/['"]/g, '').toLowerCase()
  if (MONO_FONTS.includes(first)) {
    return { ascii: 'Consolas', hAnsi: 'Consolas', eastAsia: '微软雅黑', cs: 'Consolas' }
  }
  if (SERIF_FONTS.includes(first)) {
    return { ascii: 'Georgia', hAnsi: 'Georgia', eastAsia: '宋体', cs: 'Georgia' }
  }
  if (SANS_FONTS.includes(first) || !first) {
    return { ascii: 'Segoe UI', hAnsi: 'Segoe UI', eastAsia: '微软雅黑', cs: 'Segoe UI' }
  }
  return { ascii: first, hAnsi: first, eastAsia: '微软雅黑', cs: first }
}

/** 把 CSS 的 border 系列转成 docx 边框描述 */
function parseBorders(style: StyleMap): Record<string, BorderSpec> | undefined {
  const borders: Record<string, BorderSpec> = {}

  const push = (side: 'top' | 'bottom' | 'left' | 'right', value: string) => {
    const match = value.match(/^([\d.]+)px\s+(solid|dashed|dotted|none)\s*(.*)$/)
    if (!match) return
    if (match[2] === 'none' || Number(match[1]) === 0) return
    const width = Math.max(1, Math.round(Number(match[1]) * 0.75 * 8))
    const color = normalizeColor(match[3]) ?? 'CCCCCC'
    const dash =
      match[2] === 'dashed'
        ? BorderStyle.DASHED
        : match[2] === 'dotted'
          ? BorderStyle.DOTTED
          : BorderStyle.SINGLE
    borders[side] = { style: dash, size: width, color, space: 4 }
  }

  const shorthand = style.border
  if (shorthand) {
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      push(side, shorthand)
    }
  }
  push('top', style['border-top'] ?? '')
  push('bottom', style['border-bottom'] ?? '')
  push('left', style['border-left'] ?? '')
  push('right', style['border-right'] ?? '')

  return Object.keys(borders).length ? borders : undefined
}

/* -------------------------------------------------------------------------- */
/* 图片加载                                                                    */
/* -------------------------------------------------------------------------- */

/** 通过魔数判断图片格式，docx 需要显式声明 type */
function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length < 4) return null
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg'
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'gif'
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp'
  return null
}

function decodeDataUrl(src: string): { bytes: Uint8Array } | null {
  const match = src.match(/^data:[^;,]+(;base64)?,(.*)$/)
  if (!match) return null
  const payload = match[2]
  if (match[1]) {
    const binary = atob(payload)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return { bytes }
  }
  return { bytes: new TextEncoder().encode(decodeURIComponent(payload)) }
}

/** 读取图片二进制并测量宽高；失败返回 null（导出时降级为占位文字） */
async function loadImage(src: string): Promise<ImageEntry | null> {
  let bytes: Uint8Array | null = null

  try {
    if (src.startsWith('data:')) {
      const decoded = decodeDataUrl(src)
      if (!decoded) return null
      bytes = decoded.bytes
    } else if (/^https?:/i.test(src)) {
      const response = await fetch(src, { mode: 'cors' })
      if (!response.ok) return null
      bytes = new Uint8Array(await response.arrayBuffer())
    } else {
      return null
    }
  } catch {
    return null
  }

  const type = detectImageType(bytes)
  if (!type) return null

  try {
    const blobUrl = URL.createObjectURL(new Blob([bytes as unknown as BlobPart]))
    const size = await new Promise<{ width: number; height: number }>((resolve) => {
      const probe = new Image()
      probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight })
      probe.onerror = () => resolve({ width: 0, height: 0 })
      probe.src = blobUrl
    })
    URL.revokeObjectURL(blobUrl)

    if (!size.width || !size.height) return null
    return { data: bytes, width: size.width, height: size.height, type }
  } catch {
    return null
  }
}

/* -------------------------------------------------------------------------- */
/* 行内内容 → docx Run                                                        */
/* -------------------------------------------------------------------------- */

function runProps(state: InlineState) {
  const props: Record<string, unknown> = {}
  if (state.bold) props.bold = true
  if (state.italics) props.italics = true
  if (state.strike) props.strike = true
  if (state.underline) props.underline = { type: 'single' }
  if (state.color) props.color = state.color
  if (state.size) props.size = state.size
  if (state.font) props.font = state.font
  if (state.shading) {
    props.shading = { type: ShadingType.CLEAR, color: 'auto', fill: state.shading }
  }
  return props
}

const PLAIN_STATE: InlineState = { bold: false, italics: false, underline: false, strike: false }

/**
 * 从容器（p / td）的样式推出文字属性的初始值。
 *
 * 之前 run 一律从 PLAIN_STATE 起步，导致 `p` 上的字号、颜色在 Word 里全部丢失，
 * 组件卡片（大号数值、彩色标题）会退化成一种字号。普通段落没有这些属性，
 * 所以既有的导出结果不受影响。
 */
function seedState(style: StyleMap): InlineState {
  const state: InlineState = { ...PLAIN_STATE }
  const color = normalizeColor(style.color)
  if (color) state.color = color
  const size = fontSizeToHalfPoints(style['font-size'])
  if (size) state.size = size
  const font = pickFont(style['font-family'])
  if (font) state.font = font
  const weight = style['font-weight']
  if (weight && (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600)) {
    state.bold = true
  }
  return state
}

function collectInline(node: Node, state: InlineState, out: ParagraphChild[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? ''
    if (!text) return
    out.push(new TextRun({ text, ...runProps(state) }))
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return

  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  if (tag === 'br') {
    out.push(new TextRun({ break: 1 }))
    return
  }

  const style = parseStyle(el)
  const next: InlineState = { ...state }

  if (tag === 'strong' || tag === 'b') next.bold = true
  if (tag === 'em' || tag === 'i') next.italics = true
  if (style['font-weight']) {
    const weight = style['font-weight']
    if (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600) next.bold = true
  }
  if (style['font-style']?.includes('italic')) next.italics = true
  if (style['text-decoration']?.includes('underline')) next.underline = true
  if (style['text-decoration']?.includes('line-through')) next.strike = true

  const color = normalizeColor(style.color)
  if (color) next.color = color
  const size = fontSizeToHalfPoints(style['font-size'])
  if (size) next.size = size
  const font = pickFont(style['font-family'])
  if (font) next.font = font

  if (tag === 'code' || tag === 'pre') {
    next.font = { ascii: 'Consolas', hAnsi: 'Consolas', eastAsia: '微软雅黑', cs: 'Consolas' }
    const shading = normalizeColor(style['background-color'])
    if (shading) next.shading = shading
  }

  if (tag === 'a') {
    const href = el.getAttribute('href') ?? ''
    const linkState: InlineState = { ...next, underline: true, color: next.color ?? '0563C1' }
    const linkRuns: ParagraphChild[] = []
    for (const child of Array.from(el.childNodes)) collectInline(child, linkState, linkRuns)
    if (/^(https?:|mailto:|tel:|#)/i.test(href) && linkRuns.length) {
      out.push(new ExternalHyperlink({ children: linkRuns, link: href }))
    } else {
      out.push(...linkRuns)
    }
    return
  }

  for (const child of Array.from(el.childNodes)) collectInline(child, next, out)
}

/* -------------------------------------------------------------------------- */
/* 段落与块级元素                                                              */
/* -------------------------------------------------------------------------- */

function buildParagraphOptions(
  style: StyleMap,
  extra: ParagraphOptionsDraft = {},
): IParagraphOptions {
  const options: ParagraphOptionsDraft = { ...extra }

  const align = style['text-align']
  if (align === 'center') options.alignment = AlignmentType.CENTER
  else if (align === 'right') options.alignment = AlignmentType.RIGHT
  else if (align === 'justify') options.alignment = AlignmentType.JUSTIFIED

  const before = pxToTwips(style['margin-top'])
  const after = pxToTwips(style['margin-bottom'])
  const lineHeight = style['line-height']
  const line =
    lineHeight && /^\d/.test(lineHeight)
      ? Math.round(Number.parseFloat(lineHeight) * 240)
      : undefined
  if (before !== undefined || after !== undefined || line !== undefined) {
    options.spacing = {
      before: before ?? 0,
      after: after ?? 0,
      line: line ?? 240,
      lineRule: 'auto',
    }
  }

  const indentLeft = pxToTwips(style['margin-left'] ?? style['padding-left'])
  const indentRight = pxToTwips(style['margin-right'] ?? style['padding-right'])
  if (indentLeft !== undefined || indentRight !== undefined) {
    options.indent = { left: indentLeft ?? 0, right: indentRight ?? 0 }
  }

  const shading = normalizeColor(style['background-color'])
  if (shading) {
    options.shading = { type: ShadingType.CLEAR, color: 'auto', fill: shading }
  }

  const borders = parseBorders(style)
  if (borders) options.border = borders

  return options as IParagraphOptions
}

const HEADING_LEVELS: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
  h1: HeadingLevel.HEADING_1,
  h2: HeadingLevel.HEADING_2,
  h3: HeadingLevel.HEADING_3,
  h4: HeadingLevel.HEADING_4,
  h5: HeadingLevel.HEADING_5,
  h6: HeadingLevel.HEADING_6,
}

function buildImageParagraph(el: Element, ctx: DocContext, maxWidth: number): Paragraph {
  const entry = ctx.images.get(el)
  const alt = el.getAttribute('alt') ?? '图片'
  if (!entry) {
    return new Paragraph({
      children: [new TextRun({ text: `[${alt}]`, italics: true, color: '9AA3B2', size: 20 })],
      alignment: AlignmentType.CENTER,
    })
  }
  const ratio = entry.height / entry.width
  const width = Math.min(maxWidth, entry.width)
  const height = Math.round(width * ratio)
  return new Paragraph({
    children: [
      new ImageRun({
        type: entry.type,
        data: entry.data,
        transformation: { width, height },
      }),
    ],
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 160 },
  })
}

function buildParagraphFromContainer(
  container: Element,
  style: StyleMap,
  ctx: DocContext,
  extra: ParagraphOptionsDraft = {},
  maxWidth = MAX_IMAGE_WIDTH,
): Paragraph {
  const children: ParagraphChild[] = []
  const seed = seedState(style)
  for (const child of Array.from(container.childNodes)) {
    const tag = child.nodeType === Node.ELEMENT_NODE ? (child as Element).tagName.toLowerCase() : ''
    if (tag === 'img') {
      const entry = ctx.images.get(child as Element)
      children.push(new TextRun({ break: 1 }))
      if (!entry) {
        children.push(new TextRun({ text: '[图片]', color: '9AA3B2', size: 20 }))
        continue
      }
      const ratio = entry.height / entry.width
      const width = Math.min(maxWidth, entry.width)
      children.push(
        new ImageRun({
          type: entry.type,
          data: entry.data,
          transformation: { width, height: Math.round(width * ratio) },
        }),
      )
      continue
    }
    collectInline(child, seed, children)
  }
  return new Paragraph({ children, ...buildParagraphOptions(style, extra) })
}

function renderList(listEl: Element, ctx: DocContext, level: number): Paragraph[] {
  const tag = listEl.tagName.toLowerCase()
  const ordered = tag === 'ol'
  const reference = ordered ? ctx.olRefs.get(listEl) : undefined
  const listStyle = parseStyle(listEl)

  const items = Array.from(listEl.children).filter(
    (child) => child.tagName.toLowerCase() === 'li',
  )
  const result: Paragraph[] = []

  for (const item of items) {
    const itemStyle = parseStyle(item)
    const nested = Array.from(item.children).filter((child) =>
      ['ul', 'ol'].includes(child.tagName.toLowerCase()),
    )
    const inlineContainer = Array.from(item.childNodes).filter(
      (node) =>
        !(
          node.nodeType === Node.ELEMENT_NODE &&
          ['ul', 'ol'].includes((node as Element).tagName.toLowerCase())
        ),
    )

    const extra: ParagraphOptionsDraft = {}
    if (ordered && reference) {
      extra.numbering = { reference, level }
    } else {
      extra.bullet = { level }
    }

    const children: ParagraphChild[] = []
    for (const node of inlineContainer) {
      collectInline(node, PLAIN_STATE, children)
    }

    result.push(
      new Paragraph({
        children,
        ...buildParagraphOptions({ ...listStyle, ...itemStyle }, extra),
      }),
    )

    for (const child of nested) {
      result.push(...renderList(child, ctx, level + 1))
    }
  }

  return result
}

/** 只取本表直属的 tr，避免把单元格内嵌套表格的行算进来 */
function tableRows(tableEl: Element): Element[] {
  const sections = Array.from(tableEl.children).filter((child) =>
    ['thead', 'tbody', 'tfoot'].includes(child.tagName.toLowerCase()),
  )
  const rows = sections.flatMap((section) =>
    Array.from(section.children).filter((child) => child.tagName.toLowerCase() === 'tr'),
  )
  if (rows.length) return rows
  return Array.from(tableEl.children).filter((child) => child.tagName.toLowerCase() === 'tr')
}

function rowCells(tr: Element): Element[] {
  return Array.from(tr.children).filter((child) =>
    ['td', 'th'].includes(child.tagName.toLowerCase()),
  )
}

/** 读 `width:33%` 这类百分比宽度，不是百分比或缺失时返回 undefined */
function percentWidth(style: StyleMap): number | undefined {
  const match = style.width?.trim().match(/^([\d.]+)%$/)
  if (!match) return undefined
  const value = Number(match[1])
  return Number.isFinite(value) && value > 0 ? value : undefined
}

/**
 * 取「每一列的百分比」。
 *
 * 只有某一行所有单元格都写了百分比、且合计在 100 附近时才采用，
 * 否则按列数均分 —— 组件能借此精确控制 14% / 86% 这类布局，
 * 普通 Markdown 表格的列宽行为保持不变。
 */
function columnPercents(rows: Element[], columnCount: number): number[] | null {
  for (const tr of rows) {
    const cells = rowCells(tr)
    if (cells.length !== columnCount) continue
    const percents = cells.map((cell) => percentWidth(parseStyle(cell)))
    if (percents.some((value) => value === undefined)) continue
    const total = percents.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    if (total >= 95 && total <= 105) return percents as number[]
  }
  return null
}

/** 作者显式写过 border 系列属性（哪怕是 none） */
function hasBorderDeclaration(style: StyleMap): boolean {
  return ['border', 'border-top', 'border-bottom', 'border-left', 'border-right'].some(
    (key) => (style[key] ?? '').trim() !== '',
  )
}

const DEFAULT_CELL_BORDERS: Record<string, BorderSpec> = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD', space: 4 },
}

function renderTable(tableEl: Element, ctx: DocContext): Table {
  const trs = tableRows(tableEl)

  let columnCount = 0
  for (const tr of trs) {
    columnCount = Math.max(columnCount, rowCells(tr).length)
  }
  columnCount = Math.max(columnCount, 1)

  // docx 的 WidthType.PERCENTAGE 传的是「百分比」（内部再乘 50 转成 OOXML 的千分之一），
  // 所以这里必须写 33，而不是 1666
  const percents = columnPercents(trs, columnCount)
  const defaultPercent = Math.floor(100 / columnCount)
  const columnWidths = (percents ?? Array.from({ length: columnCount }, () => defaultPercent)).map(
    (percent) => Math.floor((CONTENT_WIDTH * percent) / 100),
  )

  const rows: TableRow[] = []

  for (const tr of trs) {
    const cells = rowCells(tr)
    const rowCellsOut: TableCell[] = []

    cells.forEach((cell, index) => {
      const cellStyle = parseStyle(cell)
      const cellChildren: (Paragraph | Table)[] = []
      const cellMaxWidth = Math.floor(MAX_IMAGE_WIDTH / columnCount)

      const blockChildren = Array.from(cell.children).filter((child) =>
        ['p', 'img', 'ul', 'ol', 'table'].includes(child.tagName.toLowerCase()),
      )

      if (!blockChildren.length) {
        cellChildren.push(buildParagraphFromContainer(cell, cellStyle, ctx, {}, cellMaxWidth))
      } else {
        for (const block of blockChildren) {
          const blockTag = block.tagName.toLowerCase()
          if (blockTag === 'img') {
            cellChildren.push(buildImageParagraph(block, ctx, cellMaxWidth))
          } else if (blockTag === 'p') {
            // 段落自己的样式优先，其次才落到单元格样式
            cellChildren.push(
              buildParagraphFromContainer(
                block,
                { ...cellStyle, ...parseStyle(block) },
                ctx,
                {},
                cellMaxWidth,
              ),
            )
          } else if (blockTag === 'ul' || blockTag === 'ol') {
            cellChildren.push(...renderList(block, ctx, 0))
          } else if (blockTag === 'table') {
            cellChildren.push(renderTable(block, ctx))
          }
        }
      }

      const shading = normalizeColor(cellStyle['background-color'])
      // 显式写了 border（含 none）就完全按作者的来，不再兜底加灰线
      const borders =
        parseBorders(cellStyle) ?? (hasBorderDeclaration(cellStyle) ? undefined : DEFAULT_CELL_BORDERS)
      const percent = percents?.[index] ?? defaultPercent

      rowCellsOut.push(
        new TableCell({
          children: cellChildren.length ? cellChildren : [new Paragraph({ children: [] })],
          width: { size: percent, type: WidthType.PERCENTAGE },
          margins: { top: 80, bottom: 80, left: 120, right: 120 },
          ...(borders ? { borders } : {}),
          ...(shading
            ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: shading } }
            : {}),
        }),
      )
    })

    rows.push(new TableRow({ children: rowCellsOut }))
  }

  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths,
  })
}

function renderBlocks(container: Element, ctx: DocContext): (Paragraph | Table)[] {
  const result: (Paragraph | Table)[] = []

  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').trim()
      if (!text) continue
      const children: ParagraphChild[] = []
      collectInline(node, PLAIN_STATE, children)
      result.push(new Paragraph({ children }))
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue

    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const style = parseStyle(el)

    if (tag === 'hr') {
      result.push(
        new Paragraph({
          children: [],
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'DDDDDD', space: 1 } },
          spacing: { before: 120, after: 120 },
        }),
      )
      continue
    }

    if (tag === 'img') {
      result.push(buildImageParagraph(el, ctx, MAX_IMAGE_WIDTH))
      continue
    }

    if (tag === 'table') {
      result.push(renderTable(el, ctx))
      continue
    }

    if (tag === 'ul' || tag === 'ol') {
      result.push(...renderList(el, ctx, 0))
      continue
    }

    if (tag === 'blockquote') {
      const inner = Array.from(el.children).filter(
        (child) => child.tagName.toLowerCase() === 'p',
      )
      const source = inner.length ? inner : [el]
      for (const block of source) {
        const blockStyle = parseStyle(block)
        const children: ParagraphChild[] = []
        for (const child of Array.from(block.childNodes)) {
          collectInline(child, PLAIN_STATE, children)
        }
        result.push(
          new Paragraph({
            children,
            ...buildParagraphOptions({ ...style, ...blockStyle }, {
              indent: { left: 480, right: 240 },
            }),
          }),
        )
      }
      continue
    }

    if (tag === 'pre') {
      const text = el.textContent ?? ''
      result.push(
        new Paragraph({
          children: [
            new TextRun({
              text,
              font: { ascii: 'Consolas', hAnsi: 'Consolas', eastAsia: '微软雅黑', cs: 'Consolas' },
              size: 20,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F5F5F5' },
            }),
          ],
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F5F5F5' },
          spacing: { before: 120, after: 120 },
        }),
      )
      continue
    }

    if (HEADING_LEVELS[tag]) {
      const children: ParagraphChild[] = []
      for (const child of Array.from(el.childNodes)) {
        collectInline(child, PLAIN_STATE, children)
      }
      result.push(
        new Paragraph({
          children,
          heading: HEADING_LEVELS[tag],
          ...buildParagraphOptions(style),
        }),
      )
      continue
    }

    if (tag === 'p') {
      const images = Array.from(el.querySelectorAll('img'))
      const hasText = Boolean(el.textContent?.trim())
      if (!hasText && images.length) {
        for (const image of images) result.push(buildImageParagraph(image, ctx, MAX_IMAGE_WIDTH))
        continue
      }
      result.push(buildParagraphFromContainer(el, style, ctx))
      continue
    }

    if (tag === 'div' || tag === 'section' || tag === 'article') {
      result.push(...renderBlocks(el, ctx))
      continue
    }

    // 其余标签按段落处理
    const children: ParagraphChild[] = []
    for (const child of Array.from(el.childNodes)) {
      collectInline(child, PLAIN_STATE, children)
    }
    if (children.length) {
      result.push(new Paragraph({ children, ...buildParagraphOptions(style) }))
    }
  }

  return result
}

/* -------------------------------------------------------------------------- */
/* 对外接口                                                                    */
/* -------------------------------------------------------------------------- */

export async function buildDocx(html: string): Promise<Blob> {
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const root = (parsed.body.querySelector('section') ?? parsed.body) as HTMLElement

  const imageEls = Array.from(root.querySelectorAll('img')) as HTMLElement[]
  const imageEntries = await Promise.all(
    imageEls.map(async (el) => {
      const src = el.getAttribute('src') ?? ''
      const entry = src ? await loadImage(src) : null
      return [el, entry] as const
    }),
  )

  const olEls = Array.from(root.querySelectorAll('ol'))
  const olRefs = new Map<Element, string>()
  const numberingConfig: DocContext['numberingConfig'] = []
  olEls.forEach((el, index) => {
    const reference = `ol-${index}`
    olRefs.set(el, reference)
    numberingConfig.push({
      reference,
      levels: Array.from({ length: 6 }, (_, level) => ({
        level,
        format: LevelFormat.DECIMAL,
        text: `%${level + 1}.`,
        alignment: AlignmentType.START,
      })),
    })
  })

  const ctx: DocContext = {
    images: new Map(imageEntries),
    olRefs,
    numberingConfig,
  }

  const body = renderBlocks(root, ctx)
  const pageFill = normalizeColor(parseStyle(root)['background-color'])

  const document = new Document({
    creator: '清样',
    title: '清样导出',
    numbering: { config: numberingConfig },
    ...(pageFill ? { background: { color: pageFill } } : {}),
    styles: {
      default: {
        document: {
          run: {
            font: { ascii: 'Segoe UI', hAnsi: 'Segoe UI', eastAsia: '微软雅黑', cs: 'Segoe UI' },
            size: 24,
          },
          paragraph: { spacing: { line: 444, lineRule: 'auto' } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } },
        },
        children: body.length ? body : [new Paragraph({ children: [] })],
      },
    ],
  })

  return Packer.toBlob(document)
}
