import {
  isBlockName,
  type BlockIssue,
  type BlockSegment,
  type HeadingEntry,
  type ParseResult,
  type Segment,
} from './types'

/**
 * 判断「这段文本是否已经含有 Markdown 结构」。
 *
 * 相比旧版只多了两项：`~{3}`（波浪线围栏，否则围栏内的 ::: 会被拆段后误判成组件）
 * 与 `:{3}[ \t]*[A-Za-z]`（恰好 3 个冒号 + 组件名，不会误伤 `::`）。
 * 其余分支与 `\s` 语义保持原样，确保既有文章走同一条分支。
 */
const MD_MARKERS = /(^|\n)\s*(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\||~{3}|:{3}[ \t]*[A-Za-z])/

/** 开标记：`:::name` 或 `:::name 参数`，允许 0–3 个前导空格 */
const OPEN_RE = /^ {0,3}:{3}[ \t]*([A-Za-z][\w-]*)[ \t]*(.*)$/
/** 闭标记：独占一行的 `:::` */
const CLOSE_RE = /^ {0,3}:{3}[ \t]*$/
/** 代码围栏，块内出现的围栏不参与解析 */
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/

/** 这两类组件没有正文，允许写成单行 */
const NO_BODY: ReadonlySet<string> = new Set(['toc', 'divider'])

export interface NormalizedText {
  text: string
  /** 原文被裁掉的头部空行数，用于把 issue 行号还原成编辑器行号 */
  lineOffset: number
  /**
   * 纯文本被重排成了 `\n\n` 分隔的段落。
   *
   * 一旦重排，归一化后的行号就和编辑器原文对不上了 —— 预览点选回写必须
   * 在这里退化为不可用，否则会把文字写到错误的行上。
   */
  reflowed: boolean
}

/**
 * 归一化输入文本，并记录行号偏移。
 *
 * 旧实现直接 `trim()`，会把头部空行裁掉导致 issue 行号整体偏移；
 * 这里改成逐行裁，同时把偏移量带出去。
 */
export function normalizeWithLines(raw: string): NormalizedText {
  const lines = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').split('\n')

  let start = 0
  while (start < lines.length && !lines[start].trim()) start += 1
  let end = lines.length
  while (end > start && !lines[end - 1].trim()) end -= 1

  const body = lines.slice(start, end).join('\n')
  if (!body.trim()) return { text: '', lineOffset: 0, reflowed: false }

  // 与旧实现一致：整体 trim 掉首尾空白（含首行前导空格、末行尾随空格）
  const trimmed = body.trim()

  // 已是 Markdown：原样保留
  if (MD_MARKERS.test(trimmed)) return { text: trimmed, lineOffset: start, reflowed: false }

  // 纯文本：每一行拆成独立段落，避免整段挤在一起
  const reflowed = trimmed
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n\n')

  return {
    text: reflowed,
    lineOffset: start,
    // 只有真被重排过才算行号失效；「纯文本但本来就没有换行」仍然可回写
    reflowed: reflowed !== trimmed,
  }
}

/** 文档里是否存在组件开标记（快速路径守卫） */
export function hasBlockSyntax(source: string): boolean {
  return /^ {0,3}:{3}[ \t]*[A-Za-z]/m.test(source)
}

/** 从行内 Markdown 里取纯文本，供目录标题使用 */
export function plainInline(source: string): string {
  return source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 把归一化后的文本切成「Markdown 片段」与「组件片段」。
 *
 * 两条硬约束用来保证切点与 CommonMark 的块边界重合，不改变既有排版语义：
 * 1. 开标记必须位于文档首行、前一行为空行，或紧跟上一个块的闭标记 `:::`；
 * 2. 闭标记 `:::` 必须独占一行。
 *
 * 第 1 条里的「紧跟闭标记」是容错：AI 连续输出两个组件块时常漏掉中间的空行
 * （`:::` 下一行直接写 `:::quote`），而闭标记本身就是块边界，紧跟新块没有歧义。
 * 不认这种情况的话，第二个块会整段降级成普通文本，`:::quote` 字面量直接印进
 * 公众号 —— 用户看到的就是「有的块生效、有的块不生效」。
 *
 * 未知组件名与未闭合块一律降级为普通文本，并记一条 issue，
 * 宁可显示得丑，也不丢用户内容。
 */
export function parseBlocks(source: string, lineOffset = 0): ParseResult {
  if (!hasBlockSyntax(source)) {
    return {
      segments: [{ type: 'md', text: source, line: lineOffset + 1 }],
      issues: [],
      // 没有组件块的文章也要出目录：这里以前写死成空数组，
      // 于是「只用了 :::toc 没写 :::heading」的文章目录永远是空的
      headings: collectMdHeadings(source)
        .map((raw) => stripOrdinal(plainInline(raw)))
        .filter(Boolean)
        .map((title) => ({ title, number: '' })),
    }
  }

  const lines = source.split('\n')
  const segments: Segment[] = []
  const issues: BlockIssue[] = []

  let buffer: string[] = []
  let bufferStart = 0
  let fence: { ch: string; len: number } | null = null

  const pushLine = (text: string, index: number) => {
    if (!buffer.length) bufferStart = index
    buffer.push(text)
  }

  const flush = () => {
    if (!buffer.length) return
    // 首尾空行对 Markdown 无语义，去掉后片段更干净，也避免拼接出多余换行
    const raw = buffer.join('\n')
    const text = raw.replace(/^\n+|\n+$/g, '')
    if (text.trim()) {
      // 起始行号必须对准 `text` 的第一行。块后面通常跟一个空行，那一行会先被
      // push 进 buffer，按 bufferStart 算就会整体少一行 —— 预览点选会把改动写到上一行。
      const lead = raw.length - raw.replace(/^\n+/, '').length
      segments.push({ type: 'md', text, line: lineOffset + bufferStart + lead + 1 })
    }
    buffer = []
  }

  /**
   * 这一行能不能开始一个新的组件块。
   *
   * 除了「首行 / 前一行空行」，也认「前一行是闭标记 `:::`」：
   * AI 生成连续组件块时经常不写中间的空行，而 `:::` 已经是明确的块边界，
   * 后面紧跟 `:::quote` 不可能是上一个块的正文。
   */
  const atBlockStart = (index: number) =>
    index === 0 || lines[index - 1].trim() === '' || CLOSE_RE.test(lines[index - 1])

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]

    // 1) 围栏内只找同类闭合围栏，避免代码里的 ::: 被当成组件
    if (fence) {
      const closed = line.match(FENCE_RE)
      if (closed && closed[1][0] === fence.ch && closed[1].length >= fence.len) fence = null
      pushLine(line, i)
      continue
    }
    const opened = line.match(FENCE_RE)
    if (opened) {
      fence = { ch: opened[1][0], len: opened[1].length }
      pushLine(line, i)
      continue
    }

    // 2) 开标记必须位于块起始位置
    const open = line.match(OPEN_RE)
    if (!open || !atBlockStart(i)) {
      pushLine(line, i)
      continue
    }

    const name = open[1].toLowerCase()
    const arg = (open[2] ?? '').trim()

    if (!isBlockName(name)) {
      issues.push({
        line: lineOffset + i + 1,
        code: 'unknown',
        message: `未知组件「${name}」，已按普通文本显示`,
      })
      pushLine(line, i)
      continue
    }

    // 3) 往下找闭标记；遇到新的开标记或围栏说明外层没闭合
    let close = -1
    for (let j = i + 1; j < lines.length; j += 1) {
      if (CLOSE_RE.test(lines[j])) {
        close = j
        break
      }
      if (OPEN_RE.test(lines[j]) && atBlockStart(j)) break
      if (FENCE_RE.test(lines[j])) break
    }

    if (close < 0) {
      const next = lines[i + 1]
      // 无正文组件允许单行写法：:::toc 后面直接空行或文件结束
      if (NO_BODY.has(name) && (next === undefined || next.trim() === '')) {
        flush()
        segments.push({
          type: 'block',
          name: name as BlockSegment['name'],
          arg,
          body: '',
          line: lineOffset + i + 1,
          bodyLine: lineOffset + i + 2,
          endLine: lineOffset + i + 1,
        })
        continue
      }
      issues.push({
        line: lineOffset + i + 1,
        code: 'unclosed',
        message: `「:::${name}」缺少结束行 :::，已按普通文本显示`,
      })
      // 只把开标记那一行还回文本，块内内容继续按 Markdown 解析
      pushLine(line, i)
      continue
    }

    flush()
    segments.push({
      type: 'block',
      name: name as BlockSegment['name'],
      arg,
      body: lines
        .slice(i + 1, close)
        .join('\n')
        .replace(/^\n+|\n+$/g, ''),
      line: lineOffset + i + 1,
      bodyLine: lineOffset + i + 2,
      endLine: lineOffset + close + 1,
    })
    i = close
  }

  flush()
  return finalize(segments, issues)
}

/** 标题序号：一、/（二）/ 3. —— 目录里不该重复一遍，编号由组件自己生成 */
const HEADING_ORDINAL = /^[（(]?[一二三四五六七八九十百零〇]{1,3}[）)]?\s*[、.．]\s*/
const HEADING_ARABIC = /^\d{1,2}\s*[、.．]\s*/

/** 从 markdown 片段里抽二级标题，跳过围栏代码块（代码里的 # 注释不是标题） */
function collectMdHeadings(text: string): string[] {
  const out: string[] = []
  let fence = ''
  for (const line of text.split('\n')) {
    const marker = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
    if (marker) {
      if (!fence) fence = marker[1][0]
      else if (marker[1][0] === fence) fence = ''
      continue
    }
    if (fence) continue
    const title = /^[ \t]{0,3}##[ \t]+(.+)$/.exec(line)
    if (title) out.push(title[1].trim())
  }
  return out
}

/** 剥掉标题自带的序号，目录里的编号由组件统一生成 */
function stripOrdinal(title: string): string {
  return title.replace(HEADING_ORDINAL, '').replace(HEADING_ARABIC, '').trim()
}

/**
 * 统一给章节标题编号，并汇总出目录需要的标题列表。
 *
 * 位次按出现顺序自增；显式编号只覆盖显示值、不改变位次。
 * 为了避免「显式写 07 + 第 7 个自动标题也拿到 07」这种重号，
 * 先扫一遍全文收集显式编号，自动编号遇到已被占用的号就顺延。
 */
function finalize(segments: Segment[], issues: BlockIssue[]): ParseResult {
  const pad = (value: number) => String(value).padStart(2, '0')

  const explicit = new Set<string>()
  for (const segment of segments) {
    if (segment.type !== 'block' || segment.name !== 'heading') continue
    if (/^\d+$/.test(segment.arg.trim())) explicit.add(segment.arg.trim().padStart(2, '0'))
  }

  const headings: HeadingEntry[] = []
  const taken = new Set<string>()
  let sequence = 0

  for (const segment of segments) {
    // 普通 ## 标题也进目录。AI 常原样保留原文的二级标题而不用 :::heading，
    // 目录若只认 heading 块就会空掉，渲染出一句「目录还是空的」脚手架文字。
    // 这类标题自带「一、」序号，编号位留空，不要把序号再印一遍。
    if (segment.type === 'md') {
      for (const raw of collectMdHeadings(segment.text)) {
        const title = stripOrdinal(plainInline(raw))
        if (title) headings.push({ title, number: '' })
      }
      continue
    }
    if (segment.name !== 'heading') continue
    sequence += 1

    const arg = segment.arg.trim()
    let number: string

    if (/^\d+$/.test(arg)) {
      number = arg.padStart(2, '0')
    } else {
      let candidate = sequence
      while (taken.has(pad(candidate)) || explicit.has(pad(candidate))) candidate += 1
      number = pad(candidate)
    }

    taken.add(number)
    segment.number = number

    const firstLine = segment.body.split('\n').find((line) => line.trim()) ?? ''
    const title = plainInline(firstLine)
    // 空标题只占编号，不进目录：等用户把标题填上，它才会出现在目录里
    if (title) headings.push({ title, number })
  }

  return { segments, issues, headings }
}

/** 把组件片段还原成原始语法文本，用于渲染失败时降级 */
export function blockSource(segment: BlockSegment): string {
  const head = segment.arg ? `:::${segment.name} ${segment.arg}` : `:::${segment.name}`
  const body = segment.body ? `\n${segment.body}\n` : '\n'
  return `${head}${body}:::`
}
