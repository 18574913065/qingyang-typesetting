import { marked } from 'marked'
import { toInlineStyle } from '../html-style'
import { contrast } from '../theme-tokens'
import type { BlockContext } from './types'

/**
 * 组件内部允许出现的行内标签。
 *
 * 组件子树会整体跳过 `walk()`，所以主题的 `strong` / `a` 样式不会自动套上，
 * 也不能依赖 `cleanUnsupported()` 兜底 —— 这里自己做白名单清洗与配色。
 */
const INLINE_TAGS = new Set(['strong', 'b', 'em', 'i', 'a', 'code', 'del', 's', 'br'])

const LINK_SCHEME = /^(https?:|mailto:|tel:|#)/i

function monoFont(ctx: BlockContext): string {
  const family = ctx.theme.styles.code.fontFamily
  return typeof family === 'string' ? family : 'Menlo,Consolas,monospace'
}

/**
 * 加粗用主题强调色，但强调色压在浅色卡片底上可能对比不足，
 * 不足时退回正文色，保证「能看清」优先于「好看」。
 */
export function strongColor(ctx: BlockContext, background: string): string {
  const { accent, text } = ctx.tokens
  return contrast(accent, background) >= 3 ? accent : text
}

/** 清掉白名单之外的标签（保留其文字），并删掉除 href 以外的所有属性 */
function sanitize(node: Element): void {
  for (const child of Array.from(node.children)) {
    const tag = child.tagName.toLowerCase()

    if (!INLINE_TAGS.has(tag)) {
      sanitize(child)
      child.replaceWith(...Array.from(child.childNodes))
      continue
    }

    if (tag === 'br') continue

    if (tag === 'a') {
      const href = child.getAttribute('href') ?? ''
      for (const attr of Array.from(child.attributes)) child.removeAttribute(attr.name)
      if (LINK_SCHEME.test(href)) child.setAttribute('href', href)
      else {
        sanitize(child)
        child.replaceWith(...Array.from(child.childNodes))
        continue
      }
    } else {
      for (const attr of Array.from(child.attributes)) child.removeAttribute(attr.name)
    }

    sanitize(child)
  }
}

function paint(node: Element, ctx: BlockContext, strong: string): void {
  const { tokens } = ctx

  for (const el of Array.from(node.querySelectorAll('*')) as HTMLElement[]) {
    const tag = el.tagName.toLowerCase()

    if (tag === 'strong' || tag === 'b') {
      el.setAttribute('style', toInlineStyle({ fontWeight: 700, color: strong }))
      continue
    }
    if (tag === 'em' || tag === 'i') {
      el.setAttribute('style', toInlineStyle({ fontStyle: 'italic' }))
      continue
    }
    if (tag === 'del' || tag === 's') {
      el.setAttribute(
        'style',
        toInlineStyle({ textDecoration: 'line-through', color: tokens.textMuted }),
      )
      continue
    }
    if (tag === 'code') {
      el.setAttribute(
        'style',
        toInlineStyle({
          fontFamily: monoFont(ctx),
          fontSize: '0.92em',
          color: tokens.accent,
          backgroundColor: tokens.surfaceSunken,
          padding: '1px 5px',
          borderRadius: '3px',
        }),
      )
      continue
    }
    if (tag === 'a') {
      el.setAttribute(
        'style',
        toInlineStyle({
          color: tokens.accent,
          textDecoration: 'none',
          borderBottom: `1px solid ${tokens.accentBorder}`,
        }),
      )
    }
  }
}

/**
 * 把一段行内 Markdown 转成带内联样式的 HTML。
 *
 * 传入的应是「一个段落」（不含空行）；行与行之间直接转成 `<br>`，
 * 因为中文正文里手动换行通常是想要的排版，而不是软换行。
 */
export function inlineHtml(ctx: BlockContext, source: string, background: string): string {
  const strong = strongColor(ctx, background)
  const parts: string[] = []

  for (const line of source.split('\n')) {
    const text = line.trim()
    if (!text) continue
    const holder = ctx.doc.createElement('div')
    holder.innerHTML = marked.parseInline(text, { async: false }) as string
    sanitize(holder)
    paint(holder, ctx, strong)
    parts.push(holder.innerHTML)
  }

  return parts.join('<br>')
}

/** 组件里的行内文本一律是纯文本，这里顺手把残留标记去掉（给 aria / 日志用） */
export function textOf(source: string): string {
  return source.replace(/[*_~`]/g, '').trim()
}
