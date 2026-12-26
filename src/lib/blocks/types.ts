import type { Theme } from '../themes'
import type { ThemeTokens } from '../theme-tokens'

/**
 * 支持的 15 类结构组件（cover 是整篇模板的门面，素材面板里也可以用）。
 *
 * 前 9 个是基础组件；steps / timeline / cards / tags / note / list 是从
 * gzh-design-skill 主题库移植的增量组件（布局类 + 提示类），给「结构重排」
 * 技能扩表达力用——教程有步骤条和踩坑提示卡、复盘有时间线，不再只能拿
 * heading 硬凑。note / quote 带形态变体（warn / tip、oneliner / center），
 * 变体在 kit 层映射成各主题库的对应组件长相。
 */
export type BlockName =
  | 'cover'
  | 'intro'
  | 'heading'
  | 'toc'
  | 'quote'
  | 'stats'
  | 'gallery'
  | 'dialogue'
  | 'divider'
  | 'steps'
  | 'timeline'
  | 'cards'
  | 'tags'
  | 'note'
  | 'list'
  | 'center'

export const BLOCK_NAMES: readonly BlockName[] = [
  'cover',
  'intro',
  'heading',
  'toc',
  'quote',
  'stats',
  'gallery',
  'dialogue',
  'divider',
  'steps',
  'timeline',
  'cards',
  'tags',
  'note',
  'list',
  'center',
]

export function isBlockName(value: string): value is BlockName {
  return (BLOCK_NAMES as readonly string[]).includes(value)
}

/**
 * 组件块写得有问题时的提示项。
 * `line` 是相对编辑器原文的 1-based 行号。
 */
export interface BlockIssue {
  line: number
  code: 'unknown' | 'unclosed' | 'malformed' | 'insufficient'
  message: string
}

/** 目录用的章节信息，按文档出现顺序排列 */
export interface HeadingEntry {
  title: string
  number: string
}

/** 普通 Markdown 片段 */
export interface MdSegment {
  type: 'md'
  text: string
  line: number
}

/** 组件片段 */
export interface BlockSegment {
  type: 'block'
  name: BlockName
  /** 开标记行 `:::` 之后的参数，例如 heading 的编号、divider 的样式名 */
  arg: string
  /** 去掉首尾空行后的块内原文 */
  body: string
  line: number
  bodyLine: number
  /**
   * 闭标记 `:::` 所在行。
   * 单行写法（`:::toc` 后面直接空行）时等于 `line`，据此区分要不要补结束行。
   */
  endLine: number
  /** 章节标题的最终编号（仅在 name === 'heading' 时存在） */
  number?: string
}

export type Segment = MdSegment | BlockSegment

export interface ParseResult {
  segments: Segment[]
  issues: BlockIssue[]
  headings: HeadingEntry[]
}

/**
 * 组件渲染器拿到的上下文。
 *
 * 组件只能从这里取 token（颜色 / 圆角）与主题（字体），不读任何全局状态，
 * 这样预览、复制、导出 Word、面板缩略图走的是同一份数据。
 */
export interface BlockContext {
  doc: Document
  theme: Theme
  tokens: ThemeTokens
  headings: HeadingEntry[]
}

/** 从素材面板插入到编辑器时传给编辑器的一组数据 */
export interface InsertBlockPayload {
  /** 完整块语法，含 `:::` 包裹与示例文字 */
  text: string
  /**
   * 插入后需要全选的示例文字。
   * 必须能在 `text` 中唯一命中，否则退化为把光标放到块末尾。
   */
  select?: string
}

export type BlockInsertApi = (payload: InsertBlockPayload) => void

/** 预览里可以点选回写的最小单元 */
export interface Anchor {
  /** 渲染期临时 id，对应 DOM 上的 `data-wx-seg` */
  id: string
  kind: 'md' | 'block'
  /** 组件名，仅 kind === 'block' 时有值 */
  name?: BlockName
  /** 浮层顶部的中文类型说明 */
  label: string
  /** 源文行区间，1-based 闭区间 */
  startLine: number
  endLine: number
  /** 组件参数（`:::` 后面那一截），仅 kind === 'block' */
  arg?: string
  /** 组件正文，仅 kind === 'block' */
  body?: string
  /** Markdown 原文，仅 kind === 'md' */
  text?: string
  /** 该组件的参数是否有实际含义（决定浮层要不要显示参数输入框） */
  argEditable?: boolean
}
