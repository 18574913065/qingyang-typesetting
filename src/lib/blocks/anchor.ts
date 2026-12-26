import { marked } from 'marked'
import type { Anchor, BlockName } from './types'

/**
 * 预览点选回写的行号换算。
 *
 * 设计原则：**只做行号，不猜语义**。
 *
 * 一个组件块在源文里就是 `:::name` 到 `:::` 的连续几行，替换整段即可；
 * 一段普通 Markdown 则先切成顶层块（段落 / 标题 / 列表 / 引用 / 表格 / 代码块），
 * 每块对应一段行区间。任何一步算不准，就退化成「整段一个锚点」，
 * 绝不让行号飘到别的地方去。
 */

export interface RangeSource {
  startLine: number
  endLine: number
  /** 该块对应的 Markdown 原文（已去掉尾部空行） */
  source: string
}

/** text 里 offset 位置的 0-based 行号 */
export function lineOffsetAt(text: string, offset: number): number {
  const limit = Math.max(0, Math.min(offset, text.length))
  let line = 0
  for (let i = 0; i < limit; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1
  }
  return line
}

/**
 * 把一段 Markdown 切成顶层块，返回每块的行区间。
 *
 * marked 的 token 自带 `raw`，累加长度就得到精确的字符偏移 —— 比按空行
 * 硬切可靠得多（松散列表、围栏代码块、表格都不会切错）。
 *
 * 返回 `null` 表示这一段没法安全切分，调用方应当退化成整段锚点。
 */
export function markdownBlockRanges(text: string, baseLine: number): RangeSource[] | null {
  let tokens: ReturnType<typeof marked.lexer>
  try {
    tokens = marked.lexer(text)
  } catch {
    return null
  }

  const ranges: RangeSource[] = []
  let cursor = 0

  for (const token of tokens) {
    const raw = typeof token.raw === 'string' ? token.raw : ''
    const from = cursor
    cursor += raw.length

    // 空行与链接定义不产生任何 DOM 节点
    if (token.type === 'space' || token.type === 'def') continue

    const source = raw.replace(/\s+$/, '')
    const startLine = baseLine + lineOffsetAt(text, from)
    const endLine =
      baseLine +
      (source ? lineOffsetAt(text, from + source.length - 1) : lineOffsetAt(text, from))

    ranges.push({ startLine, endLine, source })
  }

  return ranges
}

/** 顶层 DOM 节点 → 中文类型名 */
const TAG_LABELS: Record<string, string> = {
  h1: '一级标题',
  h2: '二级标题',
  h3: '三级标题',
  h4: '小标题',
  h5: '小标题',
  h6: '小标题',
  p: '段落',
  ul: '无序列表',
  ol: '有序列表',
  blockquote: '引用',
  pre: '代码块',
  table: '表格',
  hr: '分割线',
  img: '图片',
}

export function labelOfNode(node: Element): string {
  return TAG_LABELS[node.tagName.toLowerCase()] ?? '内容'
}

/** 9 个组件在浮层里显示的名字 */
const BLOCK_LABELS: Record<BlockName, string> = {
  cover: '封面',
  intro: '引言卡',
  heading: '章节标题',
  toc: '目录',
  quote: '金句卡',
  stats: '数据卡',
  gallery: '图片画廊',
  dialogue: '对话气泡',
  divider: '分割线',
  steps: '步骤条',
  timeline: '时间线',
  cards: '并列卡',
  tags: '关键词标签',
  note: '提示卡',
  list: '清单卡',
  center: '居中块',
}

export function labelOfBlock(name: BlockName): string {
  return BLOCK_LABELS[name]
}

/** 哪些组件的参数是有意义的（决定浮层显示不显示参数输入框） */
export const ARG_EDITABLE: ReadonlySet<BlockName> = new Set<BlockName>([
  'cover',
  'heading',
  'divider',
  'quote',
  'note',
])

/** 浮层里正文字段下方的一行格式提示 */
const BLOCK_HINTS: Partial<Record<BlockName, string>> = {
  cover: '三行：小标签 · 大标题 · 副标题',
  heading: '第一行是标题，第二行起是可选副标题',
  quote: '正文写完后，末行可加「—— 署名」；参数填 oneliner 或 center 换形态',
  stats: '每行一组：数值 | 说明',
  gallery: '每行一张图：![图注](wx-img:图片ID)',
  dialogue: '每行一句：左 | 文字，或 右 | 文字',
  divider: '这个组件没有正文',
  toc: '目录按章节标题自动生成，不需要正文',
  steps: '每行一步：标题 | 做法',
  timeline: '每行一组：时间点 | 发生的事',
  cards: '每行一组：名称 | 说明',
  tags: '每行一个关键词',
  note: 'warn 警示 / tip 建议；内容整句照搬原文',
  list: '每行一条：短语，或「短语 | 说明」',
  center: '整块居中，正文可放普通文字或标题',
}

export function hintOfBlock(name?: BlockName): string | undefined {
  return name ? BLOCK_HINTS[name] : undefined
}

/** 取锚点的可编辑正文（md 块取原文，组件块取 body） */
export function bodyOf(anchor: Anchor): string {
  return anchor.kind === 'block' ? (anchor.body ?? '') : (anchor.text ?? '')
}

/**
 * 把浮层里的改动拼回一段可以整块替换源文的文本。
 *
 * 注意保持用户原本的写法：本来就是单行 `:::toc` 的，不要凭空补一个 `:::` 行。
 */
export function composeSegment(anchor: Anchor, arg: string, body: string): string {
  if (anchor.kind === 'md') return body.replace(/\s+$/, '')

  const name = anchor.name ?? ''
  const head = arg.trim() ? `:::${name} ${arg.trim()}` : `:::${name}`
  const trimmed = body.replace(/^\n+|\n+$/g, '')

  if (!trimmed) {
    const single = anchor.endLine <= anchor.startLine
    return single ? head : `${head}\n:::`
  }
  return `${head}\n${trimmed}\n:::`
}

/** 把 1-based 行号夹进 `1..total` */
export function clampLine(total: number, line: number): number {
  if (!Number.isFinite(line)) return 1
  return Math.min(Math.max(1, Math.round(line)), Math.max(1, total))
}

/**
 * 纯字符串版本的行区间替换。
 *
 * 编辑器可用时走 CodeMirror 事务（撤销链完整）；编辑器被卸载（移动端切到
 * 预览页）时退化成这个，保证同一个锚点在两种状态下改出来结果一致。
 */
export function replaceLineRange(
  source: string,
  startLine: number,
  endLine: number,
  text: string,
): string {
  const lines = source.split('\n')
  const from = clampLine(lines.length, startLine) - 1
  const to = clampLine(lines.length, endLine) - 1
  const start = Math.min(from, to)
  const end = Math.max(from, to)
  lines.splice(start, end - start + 1, ...text.split('\n'))
  return lines.join('\n')
}

/**
 * 取某行区间的原文，按归一化口径去掉每行行尾空白。
 *
 * 锚点里存的文本本来就出自归一化之后的文本，所以比对前必须走同一套口径，
 * 否则用户随手在行尾打了个空格就会被误判成「这一块变了」。
 */
export function blockTextAt(source: string, startLine: number, endLine: number): string {
  const lines = source.split('\n')
  const from = clampLine(lines.length, startLine) - 1
  const to = clampLine(lines.length, endLine) - 1
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  return lines
    .slice(lo, hi + 1)
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
}

/**
 * 锚点还对得上现在的正文吗？
 *
 * 点选浮层和选图浮层都是「按行号」写回的，行号只在锚点生成的那一刻成立。
 * 一旦正文在别处被改过（哪怕只是上面多了一行），照旧行号写下去就会改错地方。
 * 写之前先比一次：对不上就不写，让用户重新点一下。
 */
export function anchorMatches(content: string, anchor: Anchor): boolean {
  const expected =
    anchor.kind === 'block'
      ? composeSegment(anchor, anchor.arg ?? '', bodyOf(anchor))
      : (anchor.text ?? '')
  const live = blockTextAt(content, anchor.startLine, anchor.endLine)
  return live.replace(/\s+$/, '') === expected.replace(/\s+$/, '')
}

/**
 * 把某个行区间里的图片占位换成真实图片 id。
 *
 * 只在区间内替换，所以同一个模板套用两次（两个 `wx-img:slot-1`）也不会串台：
 * 点哪一块就只改哪一块。区间内找不到占位时返回 `null`，由调用方提示重试，
 * 绝不做「全篇兜底替换」——宁可让人再点一次，也不能改错别处的图。
 *
 * 返回值是**这一段的新文本**（不是整篇），交给 `replaceLines` 或
 * `replaceLineRange` 落盘，撤销行为和手动改字完全一致。
 */
export function replaceImageRef(
  source: string,
  startLine: number,
  endLine: number,
  slotId: string,
  imageId: string,
): string | null {
  const lines = source.split('\n')
  const from = clampLine(lines.length, startLine) - 1
  const to = clampLine(lines.length, endLine) - 1
  const start = Math.min(from, to)
  const end = Math.max(from, to)

  const block = lines.slice(start, end + 1).join('\n')
  const needle = `wx-img:${slotId}`
  if (!block.includes(needle)) return null
  return block.split(needle).join(`wx-img:${imageId}`)
}
