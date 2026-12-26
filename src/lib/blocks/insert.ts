import { isBlockName } from './types'

/** 与 parse.ts 保持同一套判定，避免「渲染认为是块、插入认为不是」 */
const OPEN_RE = /^ {0,3}:{3}[ \t]*([A-Za-z][\w-]*)[ \t]*(.*)$/
const CLOSE_RE = /^ {0,3}:{3}[ \t]*$/
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/

/** 没有正文的组件，允许 `:::toc` 单行写法 */
const NO_BODY: ReadonlySet<string> = new Set(['toc', 'divider'])

interface LineInfo {
  start: number
  end: number
  text: string
  /** 代码围栏内（含开始/结束行）：既不当组件标记，也不做段落吸附 */
  inFence: boolean
}

function splitLines(text: string): LineInfo[] {
  const lines: LineInfo[] = []
  let start = 0
  for (let i = 0; i <= text.length; i += 1) {
    if (i === text.length || text[i] === '\n') {
      lines.push({ start, end: i, text: text.slice(start, i), inFence: false })
      start = i + 1
    }
  }
  return lines
}

function markFences(lines: LineInfo[]) {
  let fence: { ch: string; len: number } | null = null
  for (const line of lines) {
    if (fence) {
      line.inFence = true
      const closed = line.text.match(FENCE_RE)
      if (closed && closed[1][0] === fence.ch && closed[1].length >= fence.len) fence = null
      continue
    }
    const opened = line.text.match(FENCE_RE)
    if (opened) {
      line.inFence = true
      fence = { ch: opened[1][0], len: opened[1].length }
    }
  }
}

/** 二分找到 offset 所在行；行首归本行，行尾换行符也归本行 */
function lineIndexAt(lines: LineInfo[], offset: number): number {
  let lo = 0
  let hi = lines.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (lines[mid].start <= offset) lo = mid
    else hi = mid - 1
  }
  return lo
}

interface BlockRange {
  open: number
  /** 结束行下标；单行写法时等于 open */
  end: number
  single: boolean
}

/**
 * 扫出所有会被解析成组件的块区间。
 *
 * 与 `parseBlocks` 同构：围栏内跳过、开标记必须位于块起始、未知组件名不算块。
 * 未闭合的块仍算危险区，但危险区只延伸到下一个块起始（或文末），
 * 否则后面的正常块会被漏掉，插入点被一路顶到文档末尾。
 */
function collectBlocks(lines: LineInfo[]): BlockRange[] {
  const blocks: BlockRange[] = []
  const atBlockStart = (index: number) => index === 0 || lines[index - 1].text.trim() === ''

  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].inFence) continue

    const open = lines[i].text.match(OPEN_RE)
    if (!open || !atBlockStart(i)) continue

    const name = open[1].toLowerCase()
    if (!isBlockName(name)) continue

    let close = -1
    for (let j = i + 1; j < lines.length; j += 1) {
      if (lines[j].inFence) continue
      if (CLOSE_RE.test(lines[j].text)) {
        close = j
        break
      }
      if (OPEN_RE.test(lines[j].text) && atBlockStart(j)) break
    }

    if (close >= 0) {
      blocks.push({ open: i, end: close, single: false })
      i = close
      continue
    }

    // 与 parseBlocks 一致：无正文组件允许「:::toc + 空行/结尾」的单行写法
    const next = lines[i + 1]
    if (NO_BODY.has(name) && (next === undefined || next.text.trim() === '')) {
      blocks.push({ open: i, end: i, single: true })
      continue
    }

    let stop = lines.length - 1
    for (let j = i + 1; j < lines.length; j += 1) {
      if (lines[j].inFence) continue
      if (OPEN_RE.test(lines[j].text) && atBlockStart(j)) {
        stop = j - 1
        break
      }
    }
    blocks.push({ open: i, end: Math.max(stop, i), single: false })
  }

  return blocks
}

/**
 * 把「插入点」修正到组件块之外、且独占整段的位置。
 *
 * 要解决两个问题：
 *
 * 1. **插进旧块里**。素材面板插入后会选中块内的示例文字，用户接着点下一个素材时，
 *    选区终点落在上一个块内部，新块就被塞进旧块里，把旧块撑坏
 *    （典型现象是金句卡的 `—— 署名` 被挤到 `:::` 结束行外面）。
 * 2. **切断段落**。块级组件插在句子中间会把一段拆成两段，预览里凭空多一个段落。
 *
 * 规则优先级：
 * - 位置在某个块内（开标记行内非行首 / 块体 / 闭标记行内）→ 跳到该块之后的行首；
 * - 位置正好在开标记行首 → 视为插在块前，安全，原样保留；
 * - 位置在某一行中间（非行首、非行尾）→ 跳到所在段落之后的行首；
 * - 代码围栏内、空行、行首、行尾 → 原样保留。
 */
export function resolveInsertPoint(text: string, pos: number): number {
  const target = Math.max(0, Math.min(pos, text.length))
  const lines = splitLines(text)
  markFences(lines)

  // 1) 组件块内部 → 块之后
  for (const block of collectBlocks(lines)) {
    const openLine = lines[block.open]
    const endLine = lines[block.end]
    if (!openLine || !endLine) continue
    if (target > openLine.start && target <= endLine.end) {
      const afterLine = block.single ? openLine : endLine
      return Math.min(afterLine.end + 1, text.length)
    }
  }

  // 2) 行内 → 段落之后
  const line = lines[lineIndexAt(lines, target)]
  if (!line || line.inFence) return target
  if (target <= line.start || target >= line.end) return target
  if (!line.text.trim()) return target

  let last = lineIndexAt(lines, target)
  while (
    last + 1 < lines.length &&
    lines[last + 1].text.trim() !== '' &&
    !lines[last + 1].inFence
  ) {
    last += 1
  }
  return Math.min(lines[last].end + 1, text.length)
}
