import type { Theme } from '../themes'
import { getTokens } from '../theme-tokens'
import { parseBlocks } from './parse'
import { renderBlock } from './registry'
import type { HeadingEntry } from './types'

/**
 * 素材面板缩略图的渲染入口。
 *
 * 和正文走完全相同的 `parseBlocks` + `renderBlock`，所以面板里看到的
 * 就是点下去之后文章里的样子（含当前主题与版式微调），不是另画一张示意图。
 * 唯一不同的是：图片不会经过 `resolveImage`，`wx-img:` 一律换成随主题变色的占位图。
 */

/** 目录缩略图需要章节列表，否则会渲染成空表（正文里空目录直接不出节点） */
const DEMO_HEADINGS: readonly HeadingEntry[] = [
  { title: '为什么先解决结构', number: '01' },
  { title: '三个可以直接照搬的结构', number: '02' },
]

/** 随主题变色的照片占位图（内联 SVG，不发请求、不会破图） */
function placeholderImage(theme: Theme): string {
  const t = getTokens(theme)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140">` +
    `<rect width="200" height="140" fill="${t.surfaceSunken}"/>` +
    `<path d="M38 104 L78 62 L110 94 L130 74 L164 106" fill="none" stroke="${t.borderStrong}" ` +
    `stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="140" cy="44" r="11" fill="${t.borderStrong}"/>` +
    `</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * 把一条素材示例渲染成可直接插入面板的内联样式 HTML。
 *
 * 返回空串表示这条示例没解析出组件（理论上不会发生，面板会退化成纯文字卡片）。
 */
export function renderSamplePreview(sample: string, id: string, theme: Theme): string {
  const parsed = parseBlocks(sample)
  const segment = parsed.segments.find((item) => item.type === 'block')
  if (!segment || segment.type !== 'block') return ''

  const doc = new DOMParser().parseFromString('<body></body>', 'text/html')
  const node = renderBlock(segment, {
    doc,
    theme,
    tokens: getTokens(theme),
    headings: id === 'toc' ? [...DEMO_HEADINGS] : parsed.headings,
  })
  if (!node) return ''

  for (const image of Array.from(node.querySelectorAll('img'))) {
    const src = image.getAttribute('src') ?? ''
    if (src.startsWith('wx-img:')) image.setAttribute('src', placeholderImage(theme))
  }

  return node.outerHTML
}
