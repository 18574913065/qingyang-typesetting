import { themes } from './themes'
import { buildKitCatalog } from './kit'
import { NO_STRUCTURE_SECTION, buildStructureSection } from './blocks/catalog'

export interface AiConfig {
  baseUrl: string
  apiKey: string
  model: string
  imageModel?: string
}

const STORAGE_KEY = 'wx-typeset.ai-config'

export const EMPTY_AI_CONFIG: AiConfig = { baseUrl: '', apiKey: '', model: '', imageModel: '' }

/**
 * 混淆存储：防止 localStorage 中明文直接暴露 Key（防偷瞄级别，非安全加密）。
 * XOR 固定盐值 + Base64；前缀用于识别混淆值，旧的明文条目原样透传，下次保存时自动转为混淆格式。
 */
const OBFUSCATE_PREFIX = 'enc:v1:'
const OBFUSCATE_SALT = 'mo-paiban::wx-typeset::ai-config'

function xorWithSalt(bytes: Uint8Array): Uint8Array {
  const salt = new TextEncoder().encode(OBFUSCATE_SALT)
  return bytes.map((byte, index) => byte ^ salt[index % salt.length])
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function obfuscateKey(value: string): string {
  if (!value || value.startsWith(OBFUSCATE_PREFIX)) return value
  return OBFUSCATE_PREFIX + bytesToBase64(xorWithSalt(new TextEncoder().encode(value)))
}

export function deobfuscateKey(value: string): string {
  if (!value.startsWith(OBFUSCATE_PREFIX)) return value
  try {
    return new TextDecoder().decode(
      xorWithSalt(base64ToBytes(value.slice(OBFUSCATE_PREFIX.length))),
    )
  } catch {
    return ''
  }
}

export const DEFAULT_AI_CONFIG: AiConfig = {
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  // 开源版不内置任何密钥，请用户在「设置 → AI 模型」自行填写
  apiKey: '',
  model: 'qwen3.8-flash',
  imageModel: 'qwen-image-3.0',
}

export function loadAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_AI_CONFIG
    const parsed = JSON.parse(raw) as Partial<AiConfig>
    const baseUrl = parsed.baseUrl ?? ''
    const apiKey = deobfuscateKey(parsed.apiKey ?? '')
    const model = parsed.model ?? ''
    if (!baseUrl && !apiKey && !model) return DEFAULT_AI_CONFIG
    const isDefaultEndpoint =
      normalizeBase(baseUrl).toLowerCase() === DEFAULT_AI_CONFIG.baseUrl.toLowerCase()
    return {
      baseUrl,
      apiKey: apiKey || (isDefaultEndpoint ? DEFAULT_AI_CONFIG.apiKey : ''),
      model,
      imageModel:
        parsed.imageModel?.trim() || (isDefaultEndpoint ? DEFAULT_AI_CONFIG.imageModel : ''),
    }
  } catch {
    return DEFAULT_AI_CONFIG
  }
}

export function saveAiConfig(config: AiConfig) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...config, apiKey: obfuscateKey(config.apiKey) }),
  )
}

export function isAiReady(config: AiConfig): boolean {
  return Boolean(config.baseUrl.trim() && config.apiKey.trim() && config.model.trim())
}

function normalizeBase(baseUrl: string): string {
  let base = baseUrl.trim()
  if (base && !/^https?:\/\//i.test(base)) base = `https://${base}`
  return base.replace(/\/+$/, '')
}

function resolveEndpoint(baseUrl: string): string {
  const base = normalizeBase(baseUrl)
  if (/\/chat\/completions$/.test(base)) return base
  return `${base}/chat/completions`
}

async function postChatRequest(
  url: string,
  body: unknown,
  apiKey: string,
  signal?: AbortSignal,
  scene = '模型',
): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error(
      `无法连接到${scene}服务：请检查网络，确认 Base URL 与密钥填写正确；部分服务商（如智谱）禁止浏览器跨域直连，请更换支持直连的服务。`,
    )
  }
  return response
}

export interface AiFormatResult {
  markdown: string
  themeId?: string
  /** 结构重排推荐的版式 id；'standard' 表示回到标准版式 */
  kitId?: string
  summary?: string
}

export interface AiImageRef {
  id: string
  name: string
  alt: string
  dataUrl: string
}

type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface AiFormatOptions {
  /** 是否允许模型产出 ::: 结构块。关闭后退回纯 Markdown 排版 */
  structure?: boolean
  /** 结构重排等技能顺手选版式（<<<KIT:>>>）；默认不动版式 */
  recommendKit?: boolean
}

/**
 * 主题目录，按组分列。
 *
 * 一律带描述，两种模式共用一份：描述里的「适合……」是模型选主题的唯一依据，
 * 只给 id 与名称等于让它靠名字猜（「石墨极简」猜不出「适合科技评论」）。
 * 旧版为了把字符额度让给结构段，开启时用删掉描述的简版，省 912 字但让选择失准；
 * 现提示词已精简到 3.4k，加回描述仍短于旧版，不再需要这个取舍。
 */
function buildThemeCatalog(): string {
  const groups = new Map<string, string[]>()
  for (const theme of themes) {
    const list = groups.get(theme.group) ?? []
    list.push(`${theme.id}（${theme.name}）：${theme.description}`)
    groups.set(theme.group, list)
  }
  return [...groups.entries()].map(([group, list]) => `${group}：${list.join('；')}`).join('\n')
}

/**
 * 输出协议。
 *
 * 顺序有讲究：结构部分居中、语法白名单与输出格式靠后、自检放在最末 ——
 * 模型对结尾的服从度高于中间段落，所以「最后再看一眼」的检查项必须真的在最后。
 *
 * 保真、图片、脚注这些「不许改动」的约束不在这里，已经在技能任务文本的 C1–C8
 * 里说过一次。这里只说「怎么产出」，避免同一条规则在全文出现三四遍：
 * 旧版的通用约束 1–5 与任务重点 1–4 就有一半是重复的，编号还出现了两个 5。
 *
 * `recommendKit` 只给结构重排用：版式（骨架）由技能顺手选，输出里多一段
 * <<<KIT:>>>；智能排版不动版式，目录都不给，免得模型顺手改了用户的呈现。
 */
export function buildOutputProtocol({
  structure,
  recommendKit,
}: {
  structure: boolean
  recommendKit?: boolean
}): string {
  const themeCatalog = buildThemeCatalog()
  const syntaxLine = structure
    ? '只使用这些 Markdown 语法：# 一级标题、## 二级标题、### 三级标题、> 引用、- 无序列表、1. 有序列表、**加粗**、`行内代码`、```代码块```、| 表格 |，以及上面【结构组件】里的 ::: 语法。除 ::: 组件外不要输出任何 HTML 标签、CSS、class 或 style 属性。'
    : '只使用这些 Markdown 语法：# 一级标题、## 二级标题、### 三级标题、> 引用、- 无序列表、1. 有序列表、**加粗**、`行内代码`、```代码块```、| 表格 |。不要输出任何 HTML 标签、CSS、class 或 style 属性。'
  const structureSection = structure ? buildStructureSection() : NO_STRUCTURE_SECTION
  // 关闭模式没有组件，最后一条自检换成「确认真的没输出 :::」
  const lastCheck = structure
    ? '3 每个 ::: 都有对应的结束 :::，且前后各有空行吗？'
    : '3 有没有输出任何以 ::: 开头的块？'
  const kitSection = recommendKit
    ? `

版式目录（版式决定整篇骨架：封面、目录、章节卡的形态，只换呈现不改文字；id（版式名）：适用场景）：
${buildKitCatalog()}

版式选择规则：按文章气质挑骨架最贴切的一套，与主题可以不同源；拿不准写 standard（纯净正文，由配色决定样式）。`
    : ''
  const kitLine = recommendKit
    ? '\n<<<KIT:版式id>>>   ← 逐字复制上方版式目录里的 id；拿不准写 standard'
    : ''

  return `${structureSection}

主题目录（按组分列，格式：id（主题名）：适用场景）：
${themeCatalog}

主题选择规则：先按题材定组（节日庆典→节庆；行业职场/报告/营销→商务；技术教程/数码→科技；情感散文/生活美学→文艺或清新；夜读/暗色美学→深色），再在组里挑「适合……」描述最贴合的一套，别只看主题名；拿不准就选极简组或清新组的中性款，不选与文章气质冲突的。${kitSection}

可用语法：${syntaxLine}

【输出格式】只输出下面${recommendKit ? '四段' : '三段'}，不要 JSON，不要用 \`\`\` 包裹整篇内容
<<<MARKDOWN>>>
（含 # 标题的完整正文，不得省略任何段落）
<<<END_MARKDOWN>>>
<<<THEME:主题id>>>   ← 必须逐字复制上方目录里的 id，不得自造${kitLine}
<<<SUMMARY:20–40 字，只描述实际做过的调整，不编造>>>

【自检，任何一条不满足就重写】
1 原文每句话都在吗？有没有省略、改写、或按原文顺序合并？
2 所有数字、人名、日期、机构名都能在原文找到吗？
${lastCheck}`
}

function extractAlt(content: string, id: string): string {
  const match = new RegExp(`!\\[([^\\]]*)\\]\\(wx-img:${id}\\)`).exec(content)
  return match?.[1]?.trim() ?? ''
}

function buildImageInventory(content: string, images: AiImageRef[]): string {
  if (!images.length) return ''
  const lines = images.map((image, index) => {
    const alt = image.alt || extractAlt(content, image.id) || image.name
    return `${index + 1}. ![${alt}](wx-img:${image.id})  文件名：${image.name}`
  })
  return `\n\n文中图片清单（请按画面把它们插到对应段落，地址必须原样保留）：\n${lines.join('\n')}`
}

function buildUserText(content: string, images: AiImageRef[]): string {
  return `请按当前技能处理以下内容：\n\n${content}${buildImageInventory(content, images)}`
}

function buildUserMessage(content: string, images: AiImageRef[]) {
  const text = buildUserText(content, images)
  if (!images.length) {
    return { role: 'user' as const, content: text }
  }
  const parts: ChatContentPart[] = [{ type: 'text', text }]
  for (const image of images) {
    const alt = image.alt || extractAlt(content, image.id) || image.name
    parts.push({
      type: 'text',
      text: `这是图片 ![${alt}](wx-img:${image.id})，文件名：${image.name}`,
    })
    parts.push({
      type: 'image_url',
      image_url: { url: image.dataUrl },
    })
  }
  return { role: 'user' as const, content: parts }
}

function buildSystemPrompt(
  skillPrompt: string | undefined,
  structure: boolean,
  recommendKit: boolean,
): string {
  const task = skillPrompt?.trim()
    ? skillPrompt.trim()
    : `你是一位资深微信公众号编辑与视觉设计师。把用户提供的原始文字整理成适合公众号阅读的 Markdown，并根据内容气质推荐一个排版主题。`
  return `${task}

${buildOutputProtocol({ structure, recommendKit })}`
}

function stripOuterFence(text: string): string {
  return text
    .trim()
    .replace(/^```[a-zA-Z]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim()
}

function parseDelimited(raw: string): AiFormatResult | null {
  const startTag = '<<<MARKDOWN>>>'
  const endTag = '<<<END_MARKDOWN>>>'
  const start = raw.indexOf(startTag)
  if (start === -1) return null
  const end = raw.indexOf(endTag, start + startTag.length)
  if (end === -1) return null

  const markdown = stripOuterFence(raw.slice(start + startTag.length, end))
  if (!markdown) return null

  const tail = raw.slice(end + endTag.length)
  const themeMatch = /<<<THEME:\s*([A-Za-z0-9-]+)\s*>>>/.exec(tail)
  const kitMatch = /<<<KIT:\s*([A-Za-z0-9-]+)\s*>>>/.exec(tail)
  const summaryMatch = /<<<SUMMARY:\s*([\s\S]*?)>>>/.exec(tail)

  return {
    markdown,
    themeId: themeMatch?.[1],
    kitId: kitMatch?.[1],
    summary: summaryMatch?.[1].replace(/\s+/g, ' ').trim() || undefined,
  }
}

/**
 * 修复模型常见的 JSON 错误：字符串里直接换行、多余尾逗号。
 */
function repairJson(text: string): string {
  let out = ''
  let inString = false
  let escaped = false

  for (const ch of text) {
    if (inString) {
      if (escaped) {
        out += ch
        escaped = false
        continue
      }
      if (ch === '\\') {
        out += ch
        escaped = true
        continue
      }
      if (ch === '"') {
        inString = false
        out += ch
        continue
      }
      if (ch === '\n') {
        out += '\\n'
        continue
      }
      if (ch === '\r') continue
      if (ch === '\t') {
        out += '\\t'
        continue
      }
      out += ch
    } else {
      if (ch === '"') inString = true
      out += ch
    }
  }

  return out.replace(/,\s*([}\]])/g, '$1')
}

function tryParseJson(text: string): Record<string, unknown> | null {
  const candidates = [text, repairJson(text)]
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first !== -1 && last > first) {
    const sliced = text.slice(first, last + 1)
    candidates.push(sliced, repairJson(sliced))
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>
    } catch {
      continue
    }
  }
  return null
}

function unescapeString(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
}

/**
 * JSON 整体解析失败时，按字段名切出 markdown 内容。
 */
function extractField(text: string, field: string): string | null {
  const match = new RegExp(`"${field}"\\s*:\\s*"`).exec(text)
  if (!match) return null
  const start = match.index + match[0].length

  let end = -1
  for (let i = text.length - 1; i >= start; i -= 1) {
    if (text[i] !== '"') continue
    const rest = text.slice(i + 1).trim()
    if (rest === '' || /^[,}]/.test(rest)) {
      end = i
      break
    }
  }
  if (end <= start) return null

  const value = text.slice(start, end)
  if (!value.trim()) return null
  return unescapeString(value)
}

/** 兜底：去掉开头残留的 JSON 对象，避免把元数据当正文。 */
function stripLeadingJson(text: string): string {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{')) return trimmed

  let depth = 0
  let inString = false
  let escaped = false
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return trimmed.slice(i + 1).trim()
    }
  }
  return trimmed
}

/**
 * 解析模型返回内容，兼容分隔符协议、JSON、以及纯 Markdown 三种情况。
 */
export function parseAiResponse(raw: string): AiFormatResult {
  const trimmed = raw.trim()

  const delimited = parseDelimited(trimmed)
  if (delimited) {
    return {
      markdown: delimited.markdown,
      themeId: themes.some((t) => t.id === delimited.themeId) ? delimited.themeId : undefined,
      summary: delimited.summary,
    }
  }

  const bare = stripOuterFence(trimmed)
  const parsed = tryParseJson(bare)

  const themeId = typeof parsed?.themeId === 'string' ? parsed.themeId : undefined
  const summary = typeof parsed?.summary === 'string' ? parsed.summary : undefined
  let markdown = ''

  if (parsed) {
    const field = parsed.markdown ?? parsed.content ?? parsed.text
    if (typeof field === 'string') markdown = field.trim()
  } else {
    markdown = (extractField(bare, 'markdown') ?? '').trim()
  }

  if (!markdown) {
    markdown = stripOuterFence(stripLeadingJson(bare))
  }

  return {
    markdown,
    themeId: themes.some((t) => t.id === themeId) ? themeId : undefined,
    summary,
  }
}

const CAPTION_LINE_RE = /^\s*\*{0,2}\s*(?:配图|图)\s*[：:][^*]{0,80}\*?\s*$/
const DIVIDER_LINE_RE = /^\s*(?:-{3,}|\*{3,})\s*$/

function collectImageIds(content: string): Set<string> {
  const ids = new Set<string>()
  for (const match of content.matchAll(/!\[[^\]]*\]\(wx-img:([^)]+)\)/g)) {
    ids.add(match[1].trim())
  }
  return ids
}

function collectImageUrls(content: string): Set<string> {
  const urls = new Set<string>()
  for (const match of content.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)) {
    urls.add(match[1])
  }
  return urls
}

/**
 * 清理模型幻觉生成的图片：原文无图时删掉全部图片标记与配图说明行，
 * 原文有图时只删原文中不存在的图，并折叠删图后残留的多余分隔线与空行。
 */
function stripPhantomImages(markdown: string, original: string): string {
  const knownIds = collectImageIds(original)
  const knownUrls = collectImageUrls(original)
  const originalHasImages = knownIds.size > 0 || knownUrls.size > 0

  const lines: string[] = []
  for (const line of markdown.split('\n')) {
    const work = line
      .replace(/!\[[^\]]*\]\(wx-img:([^)]+)\)/g, (span, id) =>
        knownIds.has(String(id).trim()) ? span : '',
      )
      .replace(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g, (span, url) =>
        knownUrls.has(url) ? span : '',
      )
      .replace(/<img\b[^>]*>/gi, '')
    if (!work.trim() && line.trim()) continue
    if (!originalHasImages && CAPTION_LINE_RE.test(work)) continue
    lines.push(work)
  }

  const collapsed: string[] = []
  for (const line of lines) {
    if (DIVIDER_LINE_RE.test(line)) {
      let last = collapsed.length - 1
      while (last >= 0 && !collapsed[last].trim()) last -= 1
      if (last >= 0 && DIVIDER_LINE_RE.test(collapsed[last])) continue
    }
    collapsed.push(line)
  }
  return collapsed.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

interface ChatChoice {
  message?: { content?: string }
  text?: string
  finish_reason?: string
}

export async function testAiConnection(
  config: AiConfig,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAiReady(config)) throw new Error('请先填写 Base URL、API Key 与模型名称。')
  const response = await postChatRequest(
    resolveEndpoint(config.baseUrl),
    withThinkingOff(config.model, {
      model: config.model.trim(),
      max_tokens: 16,
      messages: [{ role: 'user', content: '只回复：ok' }],
    }),
    config.apiKey,
    signal,
  )
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `连接失败（HTTP ${response.status}）${detail ? `：${detail.slice(0, 200)}` : ''}`,
    )
  }
  const data = (await response.json()) as { choices?: ChatChoice[] }
  const text = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? ''
  return String(text).trim() || '连接成功'
}

/** 排版类请求的输出上限。不传的话服务商的默认上限可能小于长文长度，尾部会被静默截断 */
const FORMAT_MAX_TOKENS = 8192

/**
 * 千问 3.8 系列默认开启深度思考（reasoning_effort=xhigh），且思考 token
 * 不计入 max_tokens，慢在「看不见的推理」而不是正文长度。排版是照搬原文
 * 加结构，属于确定性任务，显式关掉思考能明显缩短等待；其他 OpenAI 兼容
 * 模型不受影响（不带这个参数）。
 */
function withThinkingOff(model: string, body: Record<string, unknown>): Record<string, unknown> {
  return /^qwen3\.8/i.test(model.trim()) ? { ...body, enable_thinking: false } : body
}

async function requestFormat(
  content: string,
  config: AiConfig,
  signal: AbortSignal | undefined,
  skillPrompt: string | undefined,
  images: AiImageRef[],
  structure: boolean,
  recommendKit: boolean,
): Promise<string> {
  const response = await postChatRequest(
    resolveEndpoint(config.baseUrl),
    withThinkingOff(config.model, {
      model: config.model.trim(),
      // 结构模式下要贴着原文搬，温度越低越不容易顺手润色
      temperature: structure ? 0.2 : 0.4,
      max_tokens: FORMAT_MAX_TOKENS,
      messages: [
        { role: 'system', content: buildSystemPrompt(skillPrompt, structure, recommendKit) },
        buildUserMessage(content, images),
      ],
    }),
    config.apiKey,
    signal,
  )

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `模型请求失败（HTTP ${response.status}）${detail ? `：${detail.slice(0, 300)}` : ''}`,
    )
  }

  const data = (await response.json()) as {
    choices?: ChatChoice[]
    error?: { message?: string }
  }
  if (data.error?.message) throw new Error(data.error.message)

  const choice = data.choices?.[0]
  // 截断的结果既不能校验也不能写回：保真校验会报几十条「缺失」，
  // 用户以为是 AI 坏了。这里直接挑明。
  if (choice?.finish_reason === 'length') {
    throw new Error('输出被截断了：文章偏长，模型没写完。请再试一次，或把文章拆成两半分别排版。')
  }

  const raw = choice?.message?.content ?? choice?.text ?? ''
  if (!raw.trim()) throw new Error('模型没有返回内容，请检查模型名称是否正确。')
  return raw
}

function isVisionUnsupported(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /image|vision|multimodal|视觉|图片|不支持/i.test(message)
}

export async function aiFormat(
  content: string,
  config: AiConfig,
  signal?: AbortSignal,
  skillPrompt?: string,
  images: AiImageRef[] = [],
  options: AiFormatOptions = {},
): Promise<AiFormatResult> {
  if (!content.trim()) throw new Error('请先在左侧输入需要排版的内容。')
  if (!isAiReady(config)) throw new Error('请先在 AI 设置中填写 Base URL、API Key 与模型名称。')

  const structure = Boolean(options.structure)
  const recommendKit = Boolean(options.recommendKit)
  let raw: string
  try {
    raw = await requestFormat(content, config, signal, skillPrompt, images, structure, recommendKit)
  } catch (error) {
    if (!images.length || !isVisionUnsupported(error)) throw error
    raw = await requestFormat(content, config, signal, skillPrompt, [], structure, recommendKit)
  }

  const result = parseAiResponse(raw)
  if (!result.markdown) {
    throw new Error('模型返回内容无法识别，请重试或更换模型')
  }
  result.markdown = stripPhantomImages(result.markdown, content)
  return result
}

export interface AiTopic {
  title: string
  summary: string
  angle: string
}

const TOPIC_SYSTEM_PROMPT = `你是资深公众号选题编辑。围绕用户给出的主题，提供 5 个切入角度互不重复的文章选题。
以 JSON 数组输出，每项形如：
{"title":"文章标题，12-24字","summary":"60-80字的内容摘要，概括这篇文章会写什么、适合什么读者","angle":"8-16字的切入角度短标签，如「城市记忆视角」「科学辟谣向」，不写完整句子"}
标题吸引人但避免夸张的标题党。只输出 JSON 数组，不要输出任何其他文字。`

const DRAFT_SYSTEM_PROMPT = `你是经验丰富的公众号写手，用平实自然的中性文风写作。
根据用户给出的选题信息，写一篇完整的公众号文章草稿：
- 800-1200 字，Markdown 格式
- 第一行用 H1 作为文章标题，正文分 2-4 个小节，小节用 H2 标题
- 开头快速切入主题，结尾给出小结或行动建议
- 语言亲切自然，观点清楚，多用短句，少用空话
- 禁止出现图片、表格、代码块与链接占位符
- 只输出文章的 Markdown 正文，不要输出任何解释`

async function requestChat(
  config: AiConfig,
  messages: { role: 'system' | 'user'; content: string }[],
  signal: AbortSignal | undefined,
  maxTokens: number,
  temperature = 0.7,
): Promise<string> {
  const response = await postChatRequest(
    resolveEndpoint(config.baseUrl),
    {
      model: config.model.trim(),
      temperature,
      max_tokens: maxTokens,
      messages,
    },
    config.apiKey,
    signal,
  )

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `模型请求失败（HTTP ${response.status}）${detail ? `：${detail.slice(0, 300)}` : ''}`,
    )
  }

  const data = (await response.json()) as {
    choices?: ChatChoice[]
    error?: { message?: string }
  }
  if (data.error?.message) throw new Error(data.error.message)

  const raw = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? ''
  if (!raw.trim()) throw new Error('模型没有返回内容，请检查模型名称是否正确。')
  return raw
}

function parseTopics(raw: string): AiTopic[] {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start === -1 || end <= start) throw new Error('选题结果解析失败，请重试。')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.slice(start, end + 1))
  } catch {
    throw new Error('选题结果解析失败，请重试。')
  }
  if (!Array.isArray(parsed)) throw new Error('选题结果解析失败，请重试。')
  const topics = parsed
    .map((item) => item as Record<string, unknown>)
    .filter((item) => typeof item?.title === 'string' && (item.title as string).trim())
    .slice(0, 5)
    .map((item) => ({
      title: String(item.title).trim(),
      summary: typeof item.summary === 'string' ? item.summary.trim() : '',
      angle: typeof item.angle === 'string' ? item.angle.trim() : '',
    }))
  if (!topics.length) throw new Error('模型没有给出有效选题，请重试。')
  return topics
}

export async function aiSearchTopics(
  keyword: string,
  config: AiConfig,
  signal?: AbortSignal,
  avoidTitles: string[] = [],
): Promise<AiTopic[]> {
  if (!keyword.trim()) throw new Error('请先输入主题关键词。')
  if (!isAiReady(config)) throw new Error('请先在 AI 设置中填写 Base URL、API Key 与模型名称。')
  const avoidHint = avoidTitles.length
    ? `\n\n以下选题已经给过，必须全部避开（选题、含义或切入角度相近也算重复）：\n${avoidTitles.map((title) => `- ${title}`).join('\n')}`
    : ''
  const raw = await requestChat(
    config,
    [
      { role: 'system', content: TOPIC_SYSTEM_PROMPT },
      { role: 'user', content: `文章主题：${keyword.trim()}${avoidHint}` },
    ],
    signal,
    2048,
    0.9,
  )
  return parseTopics(raw)
}

export async function aiDraftArticle(
  topic: AiTopic,
  config: AiConfig,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAiReady(config)) throw new Error('请先在 AI 设置中填写 Base URL、API Key 与模型名称。')
  const raw = await requestChat(
    config,
    [
      { role: 'system', content: DRAFT_SYSTEM_PROMPT },
      {
        role: 'user',
        content: `选题标题：${topic.title}\n内容摘要：${topic.summary || '（无）'}\n切入角度：${topic.angle || '（无）'}`,
      },
    ],
    signal,
    8192,
  )
  const markdown = stripOuterFence(raw.trim())
  if (!markdown) throw new Error('文章生成失败，请重试。')
  return markdown
}

export type AiImageSize = '1:1' | '16:9' | '4:3' | '3:4'

export const AI_IMAGE_SIZES: { id: AiImageSize; label: string; value: string }[] = [
  { id: '1:1', label: '1:1', value: '1024x1024' },
  { id: '16:9', label: '16:9', value: '1280x720' },
  { id: '4:3', label: '4:3', value: '1024x768' },
  { id: '3:4', label: '3:4', value: '768x1024' },
]

const IMAGE_PROMPT_SYSTEM_PROMPT = `你是 AI 绘画提示词专家。用户会给你一段公众号文章文字，请提炼它的画面感，写成一条用于文生图模型的中文提示词：
- 描述画面主体、场景、构图、风格、光影与色彩氛围，贴合文章意境
- 作为公众号配图，风格偏杂志插画或摄影质感，画面简洁有留白
- 80-150 字，直接输出提示词正文，不要任何解释、引号或前缀`

export async function aiImagePrompt(
  text: string,
  config: AiConfig,
  signal?: AbortSignal,
): Promise<string> {
  if (!isAiReady(config)) throw new Error('请先在 AI 设置中填写 Base URL、API Key 与模型名称。')
  const raw = await requestChat(
    config,
    [
      { role: 'system', content: IMAGE_PROMPT_SYSTEM_PROMPT },
      { role: 'user', content: text.slice(0, 2000) },
    ],
    signal,
    1024,
    0.8,
  )
  return stripOuterFence(raw.trim()).replace(/^["'「]|["'」]$/g, '')
}

function resolveImagesEndpoint(baseUrl: string): string {
  const base = normalizeBase(baseUrl).replace(/\/chat\/completions$/, '')
  return `${base}/images/generations`
}

export interface AiImageResult {
  kind: 'dataUrl' | 'url'
  value: string
}

export async function aiGenerateImage(
  prompt: string,
  size: AiImageSize,
  config: AiConfig,
  signal?: AbortSignal,
): Promise<AiImageResult> {
  if (!prompt.trim()) throw new Error('请先填写生图提示词。')
  const isDefaultEndpoint =
    normalizeBase(config.baseUrl).toLowerCase() === DEFAULT_AI_CONFIG.baseUrl.toLowerCase()
  const model = config.imageModel?.trim() || (isDefaultEndpoint ? DEFAULT_AI_CONFIG.imageModel : '')
  if (!model) throw new Error('请先在 AI 设置中填写生图模型名称。')
  if (!config.baseUrl.trim()) throw new Error('请先在 AI 设置中填写 Base URL。')

  const sizeValue = AI_IMAGE_SIZES.find((item) => item.id === size)?.value ?? '1024x1024'
  const normalizedSize = isDefaultEndpoint ? sizeValue.replace('x', '*') : sizeValue

  const response = await postChatRequest(
    isDefaultEndpoint
      ? // DashScope 旧域名的 compatible-mode 下没有 images/generations（网关 404），
        // 生图走原生同步协议，经 /api/dashscope 代理转发；生产环境由 Workers 同路径反代。
        '/api/dashscope/api/v1/services/aigc/multimodal-generation/generation'
      : resolveImagesEndpoint(config.baseUrl),
    isDefaultEndpoint
      ? {
          model,
          input: {
            messages: [{ role: 'user', content: [{ text: prompt.trim() }] }],
          },
          parameters: { size: normalizedSize },
        }
      : { model, prompt: prompt.trim(), size: normalizedSize },
    config.apiKey,
    signal,
    '生图',
  )

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `生图请求失败（HTTP ${response.status}）${detail ? `：${detail.slice(0, 300)}` : ''}`,
    )
  }

  if (isDefaultEndpoint) {
    const data = (await response.json()) as {
      output?: {
        choices?: Array<{
          message?: { content?: Array<{ image?: string }> }
        }>
      }
      message?: string
    }
    if (data.message) throw new Error(data.message)
    const content = data.output?.choices?.[0]?.message?.content
    const image = Array.isArray(content)
      ? content.find((item) => typeof item?.image === 'string')?.image
      : undefined
    if (image) return { kind: 'url', value: image }
    throw new Error('生图接口没有返回图片，请重试或更换生图模型。')
  }

  const data = (await response.json()) as {
    data?: Array<{ url?: string; b64_json?: string }>
    error?: { message?: string }
  }
  if (data.error?.message) throw new Error(data.error.message)
  const first = data.data?.[0]
  if (first?.url) return { kind: 'url', value: first.url }
  if (first?.b64_json) return { kind: 'dataUrl', value: `data:image/png;base64,${first.b64_json}` }
  throw new Error('生图接口没有返回图片，请检查生图模型名称是否正确。')
}
