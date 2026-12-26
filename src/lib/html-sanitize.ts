/**
 * 微信编辑器能安全接受的属性白名单。
 * 其余属性（class / id / data-* / 事件）都会被剥掉，避免污染粘贴结果。
 */
export const ALLOWED_ATTRS = new Set([
  'src',
  'href',
  'alt',
  'title',
  'colspan',
  'rowspan',
  'loading',
  'decoding',
])

/** 微信不支持且可能污染预览的标签，整段移除 */
export const DROP_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'button',
  'textarea',
  'select',
  'link',
  'meta',
  'base',
])

/**
 * 删除节点上微信不支持的属性，只保留 style 与白名单项。
 * 注意：`data-*` 会被一并删除，所以组件标记不能依赖属性传递。
 */
export function cleanUnsupported(el: HTMLElement): void {
  const tag = el.tagName.toLowerCase()
  for (const attr of Array.from(el.attributes)) {
    if (attr.name === 'style') continue
    if (!ALLOWED_ATTRS.has(attr.name)) el.removeAttribute(attr.name)
  }
  if (tag === 'input') {
    const span = el.ownerDocument.createElement('span')
    span.textContent = el.hasAttribute('checked') ? '☑ ' : '☐ '
    el.replaceWith(span)
  }
}
