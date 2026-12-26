import type { Theme } from './themes'

/**
 * 主题向组件提供的语义色。
 *
 * 主题层原本只有 accent / surface 两个语义值，其余中性色硬编码在 base() 里，
 * 组件无法直接复用。这里把「组件需要什么色」一次性派生出来：
 * 优先读取主题 styles 中已经存在的真实色值（这样 41 套主题不用逐套写 patch），
 * 缺失项再用 accent / surface / text 混合计算。
 */
export interface ThemeTokens {
  /** 强调色，用于编号块、数据数值、竖线、装饰点 */
  accent: string
  /** 强调色的浅底版本，用于引言卡、金句卡、左侧气泡 */
  accentSoft: string
  /** 强调色的描边版本，深浅主题下都能看见 */
  accentBorder: string
  /** 压在 accent 实底上的文字色 */
  onAccent: string
  /** 正文色 */
  text: string
  /** 次要文字色（图注、说明、署名） */
  textMuted: string
  /** 页面底色 */
  surface: string
  /** 比 surface 更「浮起」一档的底色 */
  surfaceRaised: string
  /** 比 surface 更「下沉」一档的底色（数据卡、代码底） */
  surfaceSunken: string
  /** 常规分隔线 / 边框色 */
  border: string
  /** 加重的边框色 */
  borderStrong: string
  /** 圆角，跟随主题图片圆角 */
  radius: string
  /** 是否为深色底主题 */
  dark: boolean
}

type RGB = { r: number; g: number; b: number }

const HEX3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i
const HEX6 = /^#([0-9a-f]{6})$/i
const RGB_FN = /^rgba?\(([^)]+)\)$/i
const COLOR_IN_TEXT = /(#[0-9a-f]{3,8}|rgba?\([^)]*\))/i

/** 这几个主题的底色是深色但分组不在「深色」里，需要显式标记 */
const DARK_IDS = new Set(['dark-night', 'obsidian-gold', 'terminal-green', 'neon-cyber'])

const clamp = (value: number) => Math.min(255, Math.max(0, value))

/** 解析 #fff / #ffffff / rgb() / rgba()；解析失败返回 null */
export function parseColor(value: unknown): RGB | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()

  const short = raw.match(HEX3)
  if (short) {
    return {
      r: Number.parseInt(short[1] + short[1], 16),
      g: Number.parseInt(short[2] + short[2], 16),
      b: Number.parseInt(short[3] + short[3], 16),
    }
  }

  const full = raw.match(HEX6)
  if (full) {
    const n = Number.parseInt(full[1], 16)
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
  }

  const fn = raw.match(RGB_FN)
  if (fn) {
    const parts = fn[1].split(',').map((part) => Number.parseFloat(part.trim()))
    const [r, g, b] = parts
    if ([r, g, b].every((n) => Number.isFinite(n))) return { r, g, b }
  }

  return null
}

export function toHex(rgb: RGB): string {
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((v) => clamp(Math.round(v)).toString(16).padStart(2, '0'))
    .join('')}`
}

/**
 * 线性混合两色，weight 是 b 的占比。
 * 微信不支持 color-mix()，必须在 JS 里算好再写内联样式。
 */
export function mix(a: string, b: string, weight: number): string {
  const from = parseColor(a)
  const to = parseColor(b)
  if (!from || !to) return from ? a : to ? b : a
  const w = Math.min(1, Math.max(0, weight))
  return toHex({
    r: from.r + (to.r - from.r) * w,
    g: from.g + (to.g - from.g) * w,
    b: from.b + (to.b - from.b) * w,
  })
}

function channel(value: number): number {
  const scaled = value / 255
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

/** WCAG 相对亮度，0（纯黑）~ 1（纯白） */
export function luminance(color: string): number {
  const rgb = parseColor(color)
  if (!rgb) return 1
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
}

/** WCAG 对比度，1 ~ 21 */
export function contrast(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** 从 "1px solid #e2e6ee" 这类复合值里取出颜色 */
function extractColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const found = value.match(COLOR_IN_TEXT)
  return found ? found[1] : null
}

/** 只接受能解析的颜色字符串，避免把 `transparent` 之类的值当底色 */
function pickColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return parseColor(value) ? value.trim() : null
}

function toRadius(value: unknown): string {
  if (typeof value === 'number') return `${value}px`
  if (typeof value === 'string') {
    if (/^\d+(\.\d+)?(px|rem|em)$/.test(value)) return value
    if (/^\d+(\.\d+)?$/.test(value)) return `${value}px`
  }
  return '8px'
}

/**
 * 派生 token。调用方应传入已 applyTweaks 过的主题，
 * 这样版式微调（字号 / 行高 / 段距）能一并传导到组件。
 */
export function deriveTokens(theme: Theme): ThemeTokens {
  const styles = theme.styles

  const surface = pickColor(theme.surface) ?? '#ffffff'
  const dark = DARK_IDS.has(theme.id) || luminance(surface) < 0.32

  // 正文色：容器色优先，对比度不足时按深浅兜底
  let text = pickColor(styles.container.color) ?? '#333333'
  if (contrast(text, surface) < 4.5) text = dark ? '#f2f3f7' : '#222222'

  const accent = pickColor(theme.accent) ?? (dark ? '#8ab4ff' : '#3b6cf0')

  // 边框：优先复用表格边框（41 套里绝大多数主题都改过），否则按底色算
  const border =
    extractColor(styles.td.border) ??
    extractColor(styles.th.border) ??
    mix(surface, text, dark ? 0.26 : 0.14)

  // 次要文字：优先复用引用块的文字色
  const mutedCandidate =
    pickColor(styles.blockquote.color) ?? pickColor(styles.th.color) ?? mix(text, surface, 0.38)
  // 图注 / 说明需要和正文拉开层次：候选色与正文过于接近时按底色重算
  const textMuted =
    mutedCandidate.toLowerCase() === text.toLowerCase() || contrast(mutedCandidate, text) < 1.15
      ? mix(text, surface, 0.3)
      : contrast(mutedCandidate, surface) < 3.2
        ? mix(text, surface, 0.42)
        : mutedCandidate

  // 浅底：优先复用引用块底色（这是主题里最接近「卡片底」的一档）
  const accentSoft =
    pickColor(styles.blockquote.backgroundColor) ??
    pickColor(styles.code.backgroundColor) ??
    mix(surface, accent, dark ? 0.24 : 0.1)

  // 下沉底：优先复用表头 / 代码块底色
  const surfaceSunken =
    pickColor(styles.th.backgroundColor) ??
    pickColor(styles.pre.backgroundColor) ??
    mix(surface, text, dark ? 0.22 : 0.06)

  return {
    accent,
    accentSoft,
    accentBorder: mix(accent, surface, 0.45),
    onAccent: contrast(accent, '#ffffff') >= 3 ? '#ffffff' : '#1a1a1a',
    text,
    textMuted,
    surface,
    surfaceRaised: dark ? mix(surface, '#ffffff', 0.07) : mix(surface, accent, 0.04),
    surfaceSunken,
    border,
    borderStrong: mix(border, text, 0.45),
    radius: toRadius(styles.img.borderRadius),
    dark,
  }
}

/**
 * 以 Theme 对象为键缓存 token。
 * applyTweaks 会返回新对象，因此微调后缓存自动失效，不会拿到脏值。
 */
const cache = new WeakMap<Theme, ThemeTokens>()

export function getTokens(theme: Theme): ThemeTokens {
  const cached = cache.get(theme)
  if (cached) return cached
  const tokens = deriveTokens(theme)
  cache.set(theme, tokens)
  return tokens
}
