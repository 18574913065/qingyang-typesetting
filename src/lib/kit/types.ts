import type { BlockName } from '../blocks'

/** 一个 kit 组件（已从库 md 解析、颜色 token 化） */
export interface KitComponent {
  /** 库里的组件编号，如 '4' / '9b' */
  key: string
  /** 库里的原始标题，仅调试用 */
  title: string
  /** 带 {{t.accent}} / {{占位符}} 的 HTML 片段 */
  html: string
  /** html 里出现的非颜色占位符名 */
  params: string[]
  /** 该组件有几个形态（取了第一个） */
  variants: number
}

export type KitMap = Record<BlockName, KitComponent | null>

export type KitSlotKind = 'cover' | 'toc' | 'intro' | 'body' | 'cta'

export interface KitSlot {
  n: number
  slot: KitSlotKind
  note: string
}

export interface KitTheme {
  id: string
  name: string
  /** 库自带主色，关闭「跟随配色」时用它 */
  accent: string
  /** 速查表原始色值（调试 / 回退） */
  colors: Record<string, string>
  /**
   * 角色 → token 的最终决议（构建时按 ROLE_TOKENS 分类固化）。
   * 「版式原色」模式下标准渲染的降级组件也取这里，保证一篇文章一套色系。
   */
  colorTokens?: Record<string, string>
  map: KitMap
  /**
   * 命名变体片段，键为「语义.变体」（如 `quote.oneliner`、`note.warn`）。
   * 组件带变体参数时优先取这里，缺省回落 map 里的默认形态——库没做这个
   * 形态时内容照常渲染，只是用默认长相，绝不丢字。
   */
  variants?: Record<string, KitComponent>
  skeleton: KitSlot[]
  recipes: Record<string, [string, string]>
  sourceHash: string
}

export interface KitRenderOptions {
  /** 配色主题派生出的语义色，注入 {{t.xxx}} */
  tokens: Record<string, string>
  /** 为 true 时用库自带色覆盖 tokens（「版式自带主色」开关） */
  useOwnColors: boolean
  imageMap: Record<string, string>
  wantAnchors: boolean
}
