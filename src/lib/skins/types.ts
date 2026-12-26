import type { KitTheme } from '../kit/types'

/**
 * 模板皮肤（Template Skin）。
 *
 * 与主题的关系：
 * - 主题负责「颜色」，皮肤负责「结构」；
 * - 一套模板 = 正文（Markdown）+ 配色主题 + 皮肤；
 * - 换主题只换皮肤里的 `{{t.accent}}` 等色 token，结构不动。
 *
 * 复用 kit 的组件结构（`map` 里每类块一段 HTML），因此渲染直接走
 * `renderKitArticle`，复制、导出、锚点回写全部沿用既有能力。
 */
export interface TemplateSkin extends KitTheme {
  /** 整篇背景色。只能用纯色：微信会过滤 background-image 与伪元素 */
  surface?: string
  /** 面板上展示的风格名，例如「横幅金红」 */
  styleName?: string
}
