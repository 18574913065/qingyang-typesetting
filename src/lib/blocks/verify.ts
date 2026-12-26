import { parseBlocks, plainInline } from './parse'
import type { BlockName, BlockSegment } from './types'

/**
 * AI 结果保真校验。
 *
 * 目的不是「判断 AI 写得好不好」，而是回答一个可证实的问题：
 * **原文里的每一句话，是否都还在输出里？**
 *
 * 所以这里只做字符串层面的比对，不碰语义。代价是可能误报（长句被拆、
 * 表格被重排），所以产品上做成「软阻断 + 可撤销」，而不是硬失败。
 */
export interface VerifyResult {
  /** 没有缺失、没有新增、没有编造数字、没有丢图、没有多出编号 */
  ok: boolean
  /** 原文有、输出里找不到的句子 */
  missing: string[]
  /** 输出里有、但不属于原文的新句子（heading 标题行豁免） */
  added: string[]
  /** 引言卡里新写的导语。组件本意允许，单独报告，不影响 ok */
  introAdded: string[]
  /** AI 新写的章节标题（合法，仅用于展示） */
  headingsAdded: string[]
  /** :::stats 里出现、但原文里找不到的数字 */
  fabricatedNumbers: string[]
  /**
   * 段落末尾多出来、疑似模型自动编号的数字。
   * 「原文该句逐字都在、只是尾巴多一个数字」才会进这里 ——
   * 所以它比 added 更能说明问题，也更容易被用户看懂。
   */
  suspectedNumbering: NumberingHit[]
  /** 原文有、输出里丢掉的图片 id */
  missingImages: string[]
  /** 靠宽松比对才通过的原句数（长句被拆、标点被换） */
  repunctuated: number
  /** 内容对不上的代码块个数。代码不参与正文比对，只提示，不阻断 */
  codeDiff: number
  counts: { original: number; output: number; matched: number }
  /**
   * 被判为「改写」的句子对：原文一句 ↔ 输出里改动了几个字的对应句。
   * 一条改写会同时产生一条 missing + 一条 added，配对后如实展示「改了哪几个字」，
   * 而不是拆成「原文丢了 + 凭空多了」两条吓人的提示。
   */
  rewrites: RewritePair[]
}

/** 一句被 AI 改写的文字：原文 vs 改后，并按共同前后缀切出真正的差异段 */export interface RewritePair {
  /** 原文句子（去掉块标记后的可读文本） */
  original: string
  /** 输出里的对应句子 */
  revised: string
  /** 两句相同的开头 */
  prefix: string
  /** 原句里被改掉的那一段 */
  oldText: string
  /** 改后对应的那一段 */
  newText: string
  /** 两句相同的结尾 */
  suffix: string
}

/** 段落末尾疑似自动编号：原文逐字都在，只是尾巴多了一个数字 */
export interface NumberingHit {
  /** 带数字的完整句子，用于确认框里展示「长什么样」 */
  text: string
  /** 多出来的那个数字 */
  digit: string
}

const EMPTY_RESULT: VerifyResult = {
  ok: true,
  missing: [],
  added: [],
  introAdded: [],
  headingsAdded: [],
  fabricatedNumbers: [],
  suspectedNumbering: [],
  missingImages: [],
  repunctuated: 0,
  codeDiff: 0,
  counts: { original: 0, output: 0, matched: 0 },
  rewrites: [],
}

/** 正文必须逐字来自原文的组件。stats / dialogue 是重组过的形式，不参与「新增句」判定 */
const VERBATIM_BLOCKS = new Set<BlockName>(['quote', 'note'])

/**
 * 引言卡单独扫描：它的产品语义就是「一句导语」，模型几乎一定会自己写一句。
 * 所以只报告、不阻断 —— 硬拦会让每次排版都弹确认框，用户很快学会无脑点「仍然应用」。
 * 原文被改写仍然会被 missing 抓住，这里的宽容不会放过丢字。
 */
const INTRO_BLOCKS = new Set<BlockName>(['intro'])

/** 全角 → 半角、中文标点 → ASCII，两边都走同一条规则才有可比性 */
const PUNCT_MAP: Record<string, string> = {
  '。': '.',
  '、': ',',
  '；': ';',
  '：': ':',
  '！': '!',
  '？': '?',
  '「': '"',
  '」': '"',
  '『': '"',
  '』': '"',
  '“': '"',
  '”': '"',
  '‘': "'",
  '’': "'",
  '（': '(',
  '）': ')',
  '《': '<',
  '》': '>',
  '【': '[',
  '】': ']',
  '—': '-',
  '–': '-',
  '－': '-',
  '…': '.',
  '　': ' ',
}

/** 句末切分。英文句点不切，避免 1.5 / e.g. 被误伤 */
const SENTENCE_RE = /[。！？；!?;\r]+|\n+/

/**
 * 把代码块整体抽出来换成空白，单独存一份用于指纹比对。
 *
 * 代码不能参与正文切句：里面的换行、缩进、符号会把句子切得稀碎，
 * 而且 AI 缩进变一下就会满屏误报。
 */
function extractCodeBlocks(markdown: string): { text: string; codes: string[] } {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  const codes: string[] = []
  let fence: { ch: string; len: number } | null = null
  let buffer: string[] = []

  for (const line of lines) {
    const marker = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) {
      if (marker && marker[1][0] === fence.ch && marker[1].length >= fence.len) {
        codes.push(buffer.join('\n'))
        buffer = []
        fence = null
        out.push('')
      } else {
        buffer.push(line)
      }
      continue
    }
    if (marker) {
      fence = { ch: marker[1][0], len: marker[1].length }
      out.push('')
      continue
    }
    out.push(line)
  }
  // 未闭合的围栏：剩下的都当代码，别让它们污染正文
  if (fence) codes.push(buffer.join('\n'))

  return { text: out.join('\n'), codes }
}

/** 标题序号：一、/（二）/ 3. —— 编号由渲染层重新生成，不算文字差异 */
const HEADING_ORDINAL = /^[（(]?[一二三四五六七八九十百零〇]{1,3}[）)]?\s*[、.．]\s*/
const HEADING_ARABIC = /^\d{1,2}\s*[、.．]\s*/
/** 标题前缀：结语：/ 前言：/ 第一部分—— 属于骨架，允许改写 */
const HEADING_PREFIX = /^[^：:——]{1,6}[：:]\s*/

/** 去掉行首的块级标记，保留句子本身 */
function stripLineMarker(line: string): string {
  let out = line
  const heading = /^[ \t]{0,3}#{1,6}[ \t]+/.exec(out)
  if (heading) {
    // 标题是唯一允许改写的文字：剥掉序号与「结语：」这类前缀后，只比对剩下的标题主体。
    // 否则模型把 `## 一、长大` 换成 `:::heading 长大` 时，「一、」会天天被判成丢字
    return out
      .slice(heading[0].length)
      .replace(HEADING_ORDINAL, '')
      .replace(HEADING_ARABIC, '')
      .replace(HEADING_PREFIX, '')
  }
  out = out.replace(/^[ \t]{0,3}>[ \t]?/, '')
  out = out.replace(/^[ \t]{0,3}[-*+][ \t]+/, '')
  out = out.replace(/^[ \t]{0,3}\d{1,3}[.)][ \t]+/, '')
  return out
}

/** 只含图片的行（允许并排多张） */
function isImageOnly(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return false
  return trimmed.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[ \t]/g, '') === ''
}

/** 斜体整行：「*上图：……*」这种图注最常见的写法 */
const CAPTION_ITALIC = /^[*_][^*_][\s\S]*[*_]$/
/** 图注开头词 */
const CAPTION_LEAD = /^(?:图注|图片|图片来源|配图|摄影|上图|下图|左图|右图)[：:]/

/**
 * 图注行：紧跟在图片之后、用来描述图片的那一行。
 *
 * 它不参与文字比对，因为 AI 会把图注搬进 `![图注](wx-img:id)` 的方括号里，
 * 而方括号里的描述按协定本来就可以改写 —— 于是图注在清理管线里随图片一起被抹掉，
 * 每张配图都会凭空多出两句「原文没出现在结果里」。这是误报，不是丢字。
 */
function isCaptionLine(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed) return false
  return CAPTION_ITALIC.test(trimmed) || CAPTION_LEAD.test(trimmed)
}

/**
 * 净化管线。顺序不能换：先抽代码 → 去图片 → 删 ::: 围栏行 → 去标签 →
 * 去行首标记 → 剥表格管道 → 去强调符。任何一步提前，都会让后一步把
 * 本该保留的正文当成标记删掉。
 */
function stripMarkup(markdown: string): { text: string; codes: string[]; headings: string[] } {
  const { text, codes } = extractCodeBlocks(markdown)
  const kept: string[] = []
  /** 标题行文本（已剥序号与「结语：」类前缀）：C2 允许新写，单独收集以便豁免 */
  const headings: string[] = []
  /** 上一行是纯图片行时，紧跟的说明行按图注处理 */
  let afterImage = false

  for (const raw of text.split('\n')) {
    const line = raw.replace(/[ \t]+$/, '')
    // 空行不重置 afterImage：图注与图片之间常隔一个空行
    if (!line.trim()) continue

    if (afterImage && isCaptionLine(line)) {
      afterImage = false
      continue
    }
    afterImage = isImageOnly(line)

    // 组件围栏行（含 :: 后面那一截参数）整行不参与文字比对
    if (/^[ \t]{0,3}:{3}[ \t]*\S*[ \t]*$/.test(line)) continue
    // 水平分隔线
    if (/^[ \t]{0,3}(?:\*{3,}|-{3,}|_{3,})[ \t]*$/.test(line)) continue

    const stripped = stripLineMarker(line)
      // 整张图（含图注）不与正文比对：图注本来就允许改写，id 单独校验
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/<[^>]+>/g, ' ')

    // Markdown 标题行：与 :::heading 标题同等对待，收集起来供豁免与展示
    if (/^[ \t]{0,3}#{1,6}[ \t]+/.test(line)) {
      headings.push(stripped.replace(/[*_~`]/g, ''))
    }

    // 表格分隔行 / 纯符号行
    if (/^[\s|:\-.]+$/.test(stripped)) continue
    kept.push(stripped.replace(/\|/g, ' '))
  }

  // 强调符与行内代码会在句子中间出现，前面删会破坏行首标记的判断，放最后统一去
  return { text: kept.join('\n').replace(/[*_~`]/g, ''), codes, headings }
}

function normalizeStrict(input: string): string {
  let out = ''
  for (const ch of input) {
    const mapped = PUNCT_MAP[ch]
    if (mapped !== undefined) {
      out += mapped
      continue
    }
    const code = ch.codePointAt(0) ?? 0
    if (code >= 0xff01 && code <= 0xff5e) {
      out += String.fromCharCode(code - 0xfee0)
      continue
    }
    out += ch
  }
  return out.replace(/\s+/g, '')
}

/** 宽松形：去掉全部标点与符号，用于容忍「长句被拆 / 标点被换」 */
function toLoose(strict: string): string {
  return strict.replace(/[\p{P}\p{S}]/gu, '')
}

function splitSentences(text: string): string[] {
  return text
    .split(SENTENCE_RE)
    .map((part) => part.trim())
    .filter(Boolean)
}

/**
 * 句号后跟一个孤立数字时先并回前句。
 *
 * 模型有两种写法：「…已匆匆而过2」和「…已匆匆而过。2」。后者在切句时会把 2 变成
 * 一个独立的「句子」，长度不到门槛就被丢掉了，编号检测会漏。统一成前一种再比对。
 */
function mergeTrailingNumbers(text: string): string {
  return text.replace(
    // 数字后面必须紧跟句末（句号/换行/结尾）才算段落编号。
    // 不能放宽到任意空格 —— 「11：30 到自暇区」里的 30 会被当成编号，把冒号吞掉。
    /([。！？；!?;：])\s*(\d{1,3})(?=\s*(?:$|\n|[。！？；!?;]))/g,
    (_match, _punct: string, digit: string) => digit,
  )
}

/**
 * 抓「模型自己给段落编号」这类新增：原文这一句逐字都在，句尾却多了一个 1–3 位数字。
 *
 * 判据必须两边都成立才认：
 * - 去掉数字后的句子在原文里**逐字可查**（说明数字是贴上去的，不是句子本身）；
 * - 带数字的整句在原文里**查不到**（否则原文本来就以数字结尾，属于正常）。
 *
 * 第二个条件同时挡住了最常见的误报：原文「…增长到 2024」原样保留时，
 * 整句能查到，直接跳过。
 */
const TRAILING_NUMBER_RE = /(\d{1,3})$/
/** 编号常见的包装：…[2]、…(2)、…2.，先剥掉再取数字 */
const NUMBER_WRAP_RE = /[)\]】"'」』.]+$/

function detectNumbering(sentences: readonly string[], sourceStrict: string): NumberingHit[] {
  const hits: NumberingHit[] = []
  for (const sentence of sentences) {
    const strict = normalizeStrict(sentence).replace(NUMBER_WRAP_RE, '')
    if (strict.length < 8) continue
    const match = TRAILING_NUMBER_RE.exec(strict)
    if (!match) continue
    if (sourceStrict.includes(strict)) continue
    const base = strict.slice(0, match.index).replace(/[([【]+$/, '')
    if (base.length < 6) continue
    if (!sourceStrict.includes(base)) continue
    hits.push({ text: sentence, digit: match[1] })
  }
  return hits
}

/**
 * 判断一个句子能不能由若干原句首尾相接拼出来。
 *
 * 用来放过「合句」：原文两行没有句号，输出把它们连成一句，字没变，
 * 不该被判成新增。真新增的句子拼不出来，照样会被抓到。
 */
function coverable(candidate: string, bank: readonly string[]): boolean {
  let pos = 0
  let guard = 0
  while (pos < candidate.length) {
    guard += 1
    if (guard > 400) return false
    let best = ''
    for (const piece of bank) {
      if (piece.length > best.length && candidate.startsWith(piece, pos)) best = piece
    }
    if (!best) return false
    pos += best.length
  }
  return true
}

/** 千分位统一：1,200 与 1200 必须算同一个数字 */
function ungroupNumbers(text: string): string {
  return text.replace(/(\d)[,，](?=\d{3}(?!\d))/g, '$1')
}

function collectNumbers(text: string): string[] {
  return ungroupNumbers(text).match(/\d+(?:\.\d+)?/g) ?? []
}

function collectImageIds(text: string): string[] {
  return Array.from(text.matchAll(/wx-img:([\w-]+)/g)).map((match) => match[1])
}

/**
 * 校验入口。原文过短（不足 20 字）时直接放行 —— 三个字的文章，
 * 任何一个比对规则都会误报。
 */
export function verifyFidelity(original: string, output: string): VerifyResult {
  const source = stripMarkup(original)
  if (normalizeStrict(source.text).length < 20) return EMPTY_RESULT

  const target = stripMarkup(output)
  const parsed = parseBlocks(output)

  const originalSentences = splitSentences(source.text)
  const outputStrict = normalizeStrict(target.text)
  const outputLoose = toLoose(outputStrict)

  const bank: string[] = []
  const missing: string[] = []
  let matched = 0
  let repunctuated = 0

  for (const sentence of originalSentences) {
    const strict = normalizeStrict(sentence)
    // 三字以下的碎片（表格单元格、短列表项）不参与比对：它们在任何重排里都会变位置
    if (strict.length < 3) continue
    bank.push(strict)

    if (outputStrict.includes(strict)) {
      matched += 1
      continue
    }
    const loose = toLoose(strict)
    if (loose && outputLoose.includes(loose)) {
      matched += 1
      repunctuated += 1
      continue
    }
    missing.push(sentence)
  }

  // 新增句只在「md 片段 + 逐字搬运类组件的正文」里找。
  // stats / dialogue 的正文是重新拼的（数字 | 标签、左 | 原话），
  // 拿去跟原句比对必然误报。
  const blockBody = (names: Set<BlockName>): string =>
    parsed.segments
      .filter((segment): segment is BlockSegment => segment.type === 'block' && names.has(segment.name))
      .map((segment) => segment.body)
      .join('\n\n')

  const scanned = [
    ...parsed.segments.filter((segment) => segment.type === 'md').map((segment) => segment.text),
    blockBody(VERBATIM_BLOCKS),
  ].join('\n\n')
  const introScanned = blockBody(INTRO_BLOCKS)

  const sourceStrictAll = normalizeStrict(source.text)
  const sourceLooseAll = toLoose(sourceStrictAll)
  const bankLoose = bank.map(toLoose)

  // 标题行是唯一允许新写的文字：:::heading 块标题与 Markdown 标题（智能排版
  // 补的 ## 小标题）都豁免，正文新增句仍照抓
  const headingAllow = [
    ...parsed.segments
      .filter((segment): segment is BlockSegment => segment.type === 'block')
      .filter((segment) => segment.name === 'heading')
      .map((segment) => toLoose(normalizeStrict(segment.body))),
    ...target.headings.map((heading) => toLoose(normalizeStrict(heading))),
  ].join('')

  const isNewSentence = (sentence: string): boolean => {
    const strict = normalizeStrict(sentence)
    if (strict.length < 3) return false
    if (sourceStrictAll.includes(strict)) return false

    const loose = toLoose(strict)
    if (!loose) return false
    if (sourceLooseAll.includes(loose)) return false
    if (headingAllow && headingAllow.includes(loose)) return false
    return !coverable(loose, bankLoose)
  }

  const scannedSentences = splitSentences(mergeTrailingNumbers(stripMarkup(scanned).text))
  const suspectedNumbering = detectNumbering(scannedSentences, sourceStrictAll)
  const numberedStrict = new Set(suspectedNumbering.map((hit) => normalizeStrict(hit.text)))

  // 编号句已经从 suspectedNumbering 里单列，再算进 added 就成了同一处问题报两遍
  const added = scannedSentences
    .filter(isNewSentence)
    .filter((sentence) => !numberedStrict.has(normalizeStrict(sentence)))
  const introAdded = splitSentences(stripMarkup(introScanned).text).filter(isNewSentence)

  // 标题行是唯一允许新写的文字。改成「不在原句集合里」才计入，
  // 这样「标题就是原文某一句」不会被当成新增。
  const originalSentenceSet = new Set(bank)
  const headingsAdded: string[] = []
  for (const segment of parsed.segments) {
    if (segment.type !== 'block' || segment.name !== 'heading') continue
    const first = segment.body.split('\n').find((line) => line.trim()) ?? ''
    const title = plainInline(first)
    if (!title) continue
    if (!originalSentenceSet.has(normalizeStrict(title))) headingsAdded.push(title)
  }
  // Markdown 标题（## 小标题）同理：合法新增，只记不拦
  for (const heading of target.headings) {
    const title = plainInline(heading)
    if (!title) continue
    if (!originalSentenceSet.has(normalizeStrict(title))) headingsAdded.push(title)
  }

  // 编造数字：只看 :::stats。全文比对会把标题编号、日期、列表序号全打成误报
  const sourceNumbers = new Set(collectNumbers(source.text))
  const fabricated = new Set<string>()
  for (const segment of parsed.segments) {
    if (segment.type !== 'block' || segment.name !== 'stats') continue
    for (const number of collectNumbers(segment.body)) {
      if (!sourceNumbers.has(number)) fabricated.add(number)
    }
  }

  const outputImages = new Set(collectImageIds(output))
  const missingImages = Array.from(new Set(collectImageIds(original))).filter(
    (id) => !outputImages.has(id),
  )

  let codeDiff = 0
  const codeCount = Math.max(source.codes.length, target.codes.length)
  for (let index = 0; index < codeCount; index += 1) {
    if ((source.codes[index] ?? '').trim() !== (target.codes[index] ?? '').trim()) codeDiff += 1
  }

  const fabricatedNumbers = Array.from(fabricated)

  return {
    ok:
      missing.length === 0 &&
      added.length === 0 &&
      fabricatedNumbers.length === 0 &&
      suspectedNumbering.length === 0 &&
      missingImages.length === 0,
    missing,
    added,
    introAdded,
    headingsAdded,
    fabricatedNumbers,
    suspectedNumbering,
    missingImages,
    repunctuated,
    codeDiff,
    counts: {
      original: originalSentences.length,
      output: splitSentences(target.text).length,
      matched,
    },
    rewrites: pairRewrites(missing, added),
  }
}

/**
 * 编辑距离（Levenshtein），滚动数组实现。
 * 只用于给 missing / added 配对：句子一般几十字，代价可忽略。
 */
function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, index) => index)
  let cur = new Array<number>(b.length + 1)
  for (let i = 1; i <= a.length; i += 1) {
    cur[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
    }
    const swap = prev
    prev = cur
    cur = swap
  }
  return prev[b.length]
}

/**
 * 判断两条句子是不是「同一句被改了几个字」。
 * 用宽松形（去标点空格）算相似度：差异占比越小越可能是改写；
 * 阈值 0.55 足以放过「一齐→一起」「大家→各位」，又不会把两句无关的话配起来。
 */
function looksLikeRewrite(original: string, revised: string): boolean {
  const a = toLoose(normalizeStrict(original))
  const b = toLoose(normalizeStrict(revised))
  if (!a || !b) return false
  const max = Math.max(a.length, b.length)
  // 长度差超过一半，基本不可能是同一句
  if (Math.abs(a.length - b.length) / max > 0.5) return false
  const distance = editDistance(a, b)
  return 1 - distance / max >= 0.55
}

/** 按共同前缀/后缀，把一对句子切成「相同开头 + 改动段 + 相同结尾」 */
function makeRewritePair(original: string, revised: string): RewritePair {
  let prefixLen = 0
  const maxPrefix = Math.min(original.length, revised.length)
  while (prefixLen < maxPrefix && original[prefixLen] === revised[prefixLen]) prefixLen += 1

  // 后缀不能吃掉前缀已经覆盖的字符
  let suffixLen = 0
  const maxSuffix = Math.min(original.length, revised.length) - prefixLen
  while (
    suffixLen < maxSuffix &&
    original[original.length - 1 - suffixLen] === revised[revised.length - 1 - suffixLen]
  ) {
    suffixLen += 1
  }

  return {
    original,
    revised,
    prefix: original.slice(0, prefixLen),
    oldText: original.slice(prefixLen, original.length - suffixLen),
    newText: revised.slice(prefixLen, revised.length - suffixLen),
    suffix: suffixLen ? original.slice(original.length - suffixLen) : '',
  }
}

/** 把 missing / added 里内容相近的句子两两配对成「改写」 */
function pairRewrites(missing: string[], added: string[]): RewritePair[] {
  const pairs: RewritePair[] = []
  const usedAdded = new Set<number>()
  for (const original of missing) {
    let best = -1
    let bestLen = 0
    for (let index = 0; index < added.length; index += 1) {
      if (usedAdded.has(index)) continue
      if (!looksLikeRewrite(original, added[index])) continue
      // 同分优先取更长的那句，减少把短句错配给长句
      const len = Math.min(original.length, added[index].length)
      if (len > bestLen) {
        best = index
        bestLen = len
      }
    }
    if (best >= 0) {
      usedAdded.add(best)
      pairs.push(makeRewritePair(original, added[best]))
    }
  }
  return pairs
}

/** 确认框里的一条差异。rewrite 用 pair 渲染成「原文 → 改后」对比，其余用 text */
export type VerifyChange =
  | { kind: 'rewrite'; pair: RewritePair }
  | { kind: 'missing'; text: string }
  | { kind: 'added'; text: string }
  | { kind: 'note'; text: string }

/**
 * 把校验结果转成展示用的差异列表。
 * 已配成「改写」的句子不再重复算丢失/新增，否则用户会看到同一句话被说成三种问题。
 */
export function verifyChanges(result: VerifyResult): VerifyChange[] {
  const changes: VerifyChange[] = result.rewrites.map((pair) => ({ kind: 'rewrite', pair }))

  const pairedOriginals = new Set(result.rewrites.map((pair) => pair.original))
  const pairedRevised = new Set(result.rewrites.map((pair) => pair.revised))

  for (const text of result.missing) {
    if (!pairedOriginals.has(text)) changes.push({ kind: 'missing', text })
  }
  for (const text of result.added) {
    if (!pairedRevised.has(text)) changes.push({ kind: 'added', text })
  }
  if (result.introAdded.length) {
    changes.push({
      kind: 'note',
      text: `引言卡里有 ${result.introAdded.length} 句 AI 写的导语（组件本意允许，删掉不影响正文）`,
    })
  }
  if (result.suspectedNumbering.length) {
    const sample = result.suspectedNumbering[0].text.replace(/\s+/g, ' ').slice(-18)
    changes.push({
      kind: 'note',
      text: `${result.suspectedNumbering.length} 处在段落末尾多出数字（如「${sample}」），原文没有，疑似自动编号`,
    })
  }
  if (result.fabricatedNumbers.length) {
    changes.push({
      kind: 'note',
      text: `数据卡里出现原文没有的数字：${result.fabricatedNumbers.slice(0, 4).join('、')}`,
    })
  }
  if (result.missingImages.length) {
    changes.push({ kind: 'note', text: `${result.missingImages.length} 张图片在结果里丢失了` })
  }
  if (result.codeDiff) {
    changes.push({
      kind: 'note',
      text: `${result.codeDiff} 个代码块内容与原文不一致（不影响应用）`,
    })
  }
  return changes
}

/** 一句「改写成什么样」的简短结论，用于 toast 等非确认框场景 */
export function rewriteSummary(result: VerifyResult): string | null {
  const count = result.rewrites.length
  if (!count) return null
  const first = result.rewrites[0]
  const sample = first.oldText && first.newText ? `${first.oldText} → ${first.newText}` : ''
  return sample ? `${count} 处文字被改写，例如「${sample}」` : `${count} 处文字被改写`
}

/** 给人看的几条结论，用于确认框里列出「AI 哪里动了」（纯文本兜底） */
export function verifySummary(result: VerifyResult): string[] {
  const changes = verifyChanges(result)
  return changes.map((change) => {
    if (change.kind === 'rewrite') {
      const { oldText, newText } = change.pair
      return oldText && newText
        ? `文字改写：「${oldText}」→「${newText}」`
        : '1 处文字被改写'
    }
    if (change.kind === 'missing') return `原文这句没出现在结果里：「${change.text.slice(0, 32)}」`
    if (change.kind === 'added') return `结果里有原文没有的新句：「${change.text.slice(0, 32)}」`
    return change.text
  })
}
