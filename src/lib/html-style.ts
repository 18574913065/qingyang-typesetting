import type { CSSProperties } from 'react'

/**
 * React CSSProperties 的驼峰属性名转 kebab-case。
 * 以 `--` 开头的自定义属性原样返回。
 */
export function camelToKebab(prop: string): string {
  if (prop.startsWith('--')) return prop
  return prop
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/^ms-/, '-ms-')
    .toLowerCase()
}

/**
 * 把 CSSProperties 序列化为可写进 style 属性的内联样式字符串。
 * 微信编辑器只认内联样式，全站渲染都以这里为唯一出口。
 */
export function toInlineStyle(styles?: CSSProperties): string {
  if (!styles) return ''
  return Object.entries(styles)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${camelToKebab(key)}:${String(value)}`)
    .join(';')
}
