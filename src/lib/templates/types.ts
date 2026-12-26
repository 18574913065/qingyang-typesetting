import type { TypographyTweaks } from '../themes'

/**
 * 整篇模板的类型定义。
 *
 * 模板不是图片，也不是另一套渲染管线：它是一整段合法的 Markdown + `:::` 组件，
 * 套用时直接替换编辑器正文。
 *
 * 视觉分成两层：
 * - 正文的配色与版式来自 `themeId` 指向的主题，套用时一并切换；
 * - 封面用 `:::cover <预设名>` 把颜色钉死在内容里，换主题时封面不动。
 *
 * 这样换主题能改正文的样子，却改不掉模板的封面签名，两者互不打架。
 */
export interface TemplateMeta {
  id: string
  name: string
  /** 场景分类，用于面板筛选 */
  category: string
  /** 内容目标，展示在卡片上（如「品牌曝光」） */
  goal: string
  /** 风格标签，1–3 个 */
  tags: string[]
  /** 一句话说明这套模板适合谁 */
  summary: string
  /** 套用时一并切换的主题 id */
  themeId: string
  /**
   * 模板专属结构皮肤 id（可选）。
   *
   * 主题只换颜色，皮肤换的是「每一类块长什么样」；有皮肤时套用会同时
   * 切到该皮肤，模板之间才有结构级差异，而不只是配色不同。
   */
  skinId?: string
  /** 该模板的版式微调：同主题的两套模板靠它拉开差距 */
  tweaks?: TypographyTweaks
  /** 完整的 Markdown 正文 */
  content: string
}

/** 面板顶部的分类筛选项 */
export const TEMPLATE_FILTERS = ['全部', '企业', '活动', '产品'] as const

export type TemplateFilter = (typeof TEMPLATE_FILTERS)[number]
