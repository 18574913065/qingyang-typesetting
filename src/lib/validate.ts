/**
 * 公众号合规校验器 —— gzh-design-skill `scripts/validate_gzh_html.py` 的 TS 移植。
 *
 * 设计意图与原版一致：把「必须遵守的平台限制」从模型自觉变成确定性兜底，
 * 让提示词可以瘦身——硬约束搬到这里，错了机器能查出来。
 *
 * 本应用的 HTML 由渲染器确定性生成，理论上合规；校验器兜两类真实风险：
 * 1. kit 主题库（转换自 gzh-design-skill 组件库）的 HTML 片段漂移；
 * 2. AI 产出 Markdown 的文风问题（半角标点、结构块失衡、多个 H1）。
 *
 * 与 Python 版的差异（都是误报率适配，不是规则放松）：
 * - leaf 检查默认 auto：全文出现过 span[leaf] 才要求全覆盖。标准版渲染路径
 *   不包 leaf（逐标签内联样式，粘贴已验证可用），kit 路径的库 HTML 自带 leaf，
 *   同一函数服务两条管线，靠模式区分避免互相误报。
 * - 半角标点在 HTML 侧可关闭：本应用正文按保真约束 C1 原样保留用户原文，
 *   标点不是 AI 能改的，粘贴前大呼小叫只会变噪音。AI 产出侧由
 *   lintMarkdownSource 以「仅提示、原文已有的可忽略」口径报告。
 *
 * 零依赖：可直接在 node / 浏览器里跑，也方便日后搬进 scripts/ 做 CI。
 */

export interface LintReport {
  /** 会被公众号过滤或粘贴后样式失效，必须修 */
  errors: string[]
  /** 建议检查；可保留，保留时注明风险 */
  warnings: string[]
  /** 全文 <span leaf> 出现次数 */
  leafCount: number
}

export type LeafMode = 'auto' | 'enforce' | 'off'

export interface HtmlLintOptions {
  /** auto：出现过 leaf 才要求全覆盖（默认）；enforce：必须全覆盖；off：不查 */
  leaf?: LeafMode
  /** 是否检查正文半角标点，默认开（给脚本/CI 用；复制链路按需关掉） */
  punctuation?: boolean
}

/** (正则, 级别, 说明) —— 与 Python 版逐条对应 */
const FORBIDDEN: readonly { re: RegExp; level: 'error' | 'warning'; msg: string }[] = [
  { re: /<style[\s>]/i, level: 'error', msg: '<style> 标签会被过滤，样式必须内联' },
  { re: /<script[\s>]/i, level: 'error', msg: '<script> 标签会被过滤' },
  { re: /<\/?div[\s>]/i, level: 'error', msg: '<div> 会被改写，请用 <section>' },
  { re: /<link[\s>]/i, level: 'error', msg: '外部 <link>（CSS/字体）会被过滤' },
  { re: /\sclass\s*=/i, level: 'error', msg: 'class 属性会被剥离，请用内联 style' },
  { re: /\sid\s*=/i, level: 'error', msg: 'id 属性会被剥离' },
  { re: /position\s*:\s*(fixed|absolute|sticky)/i, level: 'error', msg: 'position fixed/absolute/sticky 不被支持' },
  { re: /float\s*:/i, level: 'error', msg: 'float 不被支持' },
  { re: /@media/i, level: 'error', msg: '@media 媒体查询不被支持' },
  { re: /@keyframes/i, level: 'error', msg: '@keyframes 动画不被支持' },
  { re: /@import/i, level: 'error', msg: '@import 不被支持' },
  { re: /display\s*:\s*grid/i, level: 'error', msg: 'display:grid 不被支持，请用 flex' },
  { re: /var\s*\(\s*--/i, level: 'error', msg: 'CSS 变量 var(--x) 不被支持，请写死值' },
  { re: /url\s*\(\s*['"]?https?:\/\/[^)]*\.(woff2?|ttf|otf|eot)/i, level: 'error', msg: '外部字体不被支持' },
]

const CJK = /[一-鿿㐀-䶿]/
/** 中文字后紧跟半角逗号/分号/叹号/问号；只查「中文在前」避免中英混排误伤 */
const HALF_PUNCT = /[一-鿿㐀-䶿][,;!?]/
const ASCII_QUOTE = /["']/
/** 代码区特征：等宽字体或 white-space:pre —— 其内半角符号是正常的 */
const CODE_STYLE = /monospace|white-space\s*:\s*pre|courier|consolas|sf mono/i
/** 跳过 CSS 注释、字符串和图片 URL 中的示例文字，再查渐变 */
const CSS_NON_FUNCTION =
  /\/\*.*?\*\/|url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)])*)\s*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gis
const GRADIENT_BACKGROUND =
  /(?:^|;)\s*background(?:-image)?\s*:[^;]*\b(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/i

const SKIP_TAGS = new Set(['head', 'title', 'style', 'script'])
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

interface ScanCtx {
  leafDepth: number
  codeDepth: number
}

interface OpenTag {
  tag: string
  leaf: boolean
  code: boolean
}

/**
 * 极简 HTML 扫描器：只提取「标签嵌套 + 文本节点」，够校验用。
 *
 * 应用的 HTML 是 DOM 序列化产物，结构规整，正则分词是安全的；
 * 不引 DOMParser 是为了让脚本/CI（node 无 DOM）也能跑同一份规则。
 */
function scanHtml(
  html: string,
  onText: (text: string, ctx: ScanCtx) => void,
  onOpenTag: (tag: string, style: string, hasLeaf: boolean) => void,
): number {
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g
  const stack: OpenTag[] = []
  let leafCount = 0
  let cursor = 0
  let match: RegExpExecArray | null

  const emitText = (raw: string) => {
    const text = raw.replace(/&[a-zA-Z#0-9]+;/g, ' ').trim()
    if (!text) return
    onText(text, {
      leafDepth: stack.filter((t) => t.leaf).length,
      codeDepth: stack.filter((t) => t.code).length,
    })
  }

  while ((match = tagRe.exec(html))) {
    emitText(html.slice(cursor, match.index))
    cursor = tagRe.lastIndex

    const [, closing, name, rawAttrs] = match
    const tag = name.toLowerCase()
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tag) {
          stack.length = i
          break
        }
      }
      continue
    }

    const style = /style\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(rawAttrs)?.slice(1).join('') ?? ''
    const hasLeaf = tag === 'span' && /(?:^|\s)leaf(?:\s|=|$)/.test(rawAttrs)
    const selfClosing = /\/\s*$/.test(rawAttrs) || VOID_TAGS.has(tag)
    if (hasLeaf) leafCount += 1
    onOpenTag(tag, style, hasLeaf)
    if (!selfClosing) {
      stack.push({ tag, leaf: hasLeaf, code: CODE_STYLE.test(style) })
    }
  }
  emitText(html.slice(cursor))
  return leafCount
}

/**
 * 渲染产物合规校验（Python validate() 的移植）。
 */
export function lintRenderedHtml(html: string, options: HtmlLintOptions = {}): LintReport {
  const leafMode: LeafMode = options.leaf ?? 'auto'
  const checkPunct = options.punctuation !== false
  const errors: string[] = []
  const warnings: string[] = []

  for (const rule of FORBIDDEN) {
    const hits = rule.re.global
      ? (html.match(rule.re)?.length ?? 0)
      : rule.re.test(html)
        ? 1
        : 0
    if (hits) {
      ;(rule.level === 'error' ? errors : warnings).push(`${rule.msg}（命中 ${hits} 处）`)
    }
  }

  const unwrapped: string[] = []
  const halfPunct: string[] = []
  const gradientHits: string[] = []

  const leafCount = (() => {
    try {
      return scanHtml(
        html,
        (text, ctx) => {
          if (!CJK.test(text)) return
          if (ctx.leafDepth === 0) {
            unwrapped.push(snippet(text))
          }
          if (checkPunct && ctx.codeDepth === 0 && (HALF_PUNCT.test(text) || ASCII_QUOTE.test(text))) {
            halfPunct.push(snippet(text))
          }
        },
        (tag, style) => {
          if (SKIP_TAGS.has(tag) || !style) return
          if (GRADIENT_BACKGROUND.test(style.replace(CSS_NON_FUNCTION, ''))) {
            gradientHits.push(`<${tag}>`)
          }
        },
      )
    } catch (error) {
      warnings.push(`HTML 解析中断：${error instanceof Error ? error.message : String(error)}`)
      return 0
    }
  })()

  if (gradientHits.length) {
    warnings.push(
      `[darkmode-no-gradient] ${gradientHits.length} 处渐变背景，` +
        `可能触发公众号内容结构检测；文字/卡片背景建议改为主题内纯色或 rgba 纯色` +
        `（例：${gradientHits.slice(0, 5).join('、')}）`,
    )
  }

  // Python 版同款前提：只有含中文的正文才谈 leaf 包裹（纯英文页不存在丢样式问题）
  const hasCjk = CJK.test(html)
  const leafApplicable =
    hasCjk && (leafMode === 'enforce' || (leafMode === 'auto' && leafCount > 0))
  if (leafApplicable) {
    if (leafCount === 0) {
      errors.push('全文没有任何 <span leaf=""> 包裹——粘贴到公众号后样式会大面积丢失')
    } else if (unwrapped.length) {
      warnings.push(
        `${unwrapped.length} 处中文文本未被 <span leaf> 包裹，样式可能丢失。例：` +
          unwrapped.slice(0, 5).map((s) => `「${s}」`).join('；'),
      )
    }
  }

  if (checkPunct && halfPunct.length) {
    warnings.push(
      `${halfPunct.length} 处正文疑似半角标点/英文引号，应改中文全角（代码块内不计）。例：` +
        halfPunct.slice(0, 5).map((s) => `「${s}」`).join('；'),
    )
  }

  return { errors, warnings, leafCount }
}

/** 问题样本截断展示，超过 24 字加省略号（与 Python 版一致） */
function snippet(text: string): string {
  return text.slice(0, 24) + (text.length > 24 ? '…' : '')
}

/**
 * AI 产出 Markdown 的静态检查。
 *
 * 与保真校验（verify.ts）分工：verify 管「有没有改动原文」，这里管
 * 「文风与结构约定」——半角标点只提示不阻断（C1 禁止 AI 改用户原文的标点，
 * 原文带半角时输出必然带，所以措辞上注明「原文已有的可忽略」）。
 */
export function lintMarkdownSource(markdown: string): LintReport {
  const errors: string[] = []
  const warnings: string[] = []

  // 去掉围栏代码块与行内代码：其中的标点与 ::: 都是字面量
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '')

  const h1Count = (stripped.match(/^#\s+\S/gm) ?? []).length
  if (h1Count > 1) {
    errors.push(`全文有 ${h1Count} 个一级标题，只允许一个（C3）`)
  }

  // ::: 结构块配对：开标记 :::名称 独占一行，闭标记 ::: 独占一行
  let openLine = 0
  stripped.split('\n').forEach((line, index) => {
    const t = line.trim()
    if (!t.startsWith(':::')) return
    const name = t.slice(3).trim()
    if (name) {
      if (openLine) errors.push(`第 ${openLine} 行的组件块还没关闭，又开了新块「${name}」`)
      openLine = index + 1
    } else if (openLine) {
      openLine = 0
    } else {
      errors.push('出现孤立的 ::: 结束标记，没有对应的开标记')
    }
  })
  if (openLine) errors.push(`第 ${openLine} 行的组件块没有关闭的 :::`)

  const halfPunct: string[] = []
  for (const line of stripped.split('\n')) {
    if (!CJK.test(line)) continue
    if (HALF_PUNCT.test(line) || ASCII_QUOTE.test(line)) {
      halfPunct.push(snippet(line.trim()))
    }
    if (halfPunct.length >= 5) break
  }
  if (halfPunct.length) {
    warnings.push(
      `正文疑似半角标点/英文引号（代码块内不计；原文已有的按保真规则保留，可忽略）：` +
        halfPunct.map((s) => `「${s}…」`).join('；'),
    )
  }

  return { errors, warnings, leafCount: 0 }
}

/** 把报告压成一句话，塞进 toast；完全干净返回 null */
export function lintSummary(report: LintReport): string | null {
  const parts: string[] = []
  if (report.errors.length) parts.push(`${report.errors.length} 处合规错误`)
  if (report.warnings.length) parts.push(`${report.warnings.length} 处提醒`)
  return parts.length ? `校验：${parts.join('、')}` : null
}
