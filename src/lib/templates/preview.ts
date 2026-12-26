import { renderArticle } from '../render'
import type { TemplateSkin } from '../skins'
import type { Theme } from '../themes'

/**
 * 模板缩略图的渲染入口。
 *
 * 直接把整段模板正文喂给 `renderArticle`，所以面板里看到的就是套用后的真实效果：
 * 组件位置、编号、主题色、版式微调全部一致。传入皮肤时走 kit 渲染路径，
 * 缩略图与套用后完全同源，不会出现「卡片上好看、点开变样」。
 */
export function renderTemplatePreview(
  content: string,
  theme: Theme,
  skin?: TemplateSkin,
): string {
  const { html } = renderArticle(content, theme, {
    imageMap: {},
    imagesPerRow: 1,
    kit: skin,
    kitOwnColors: Boolean(skin),
  })
  return html
}
