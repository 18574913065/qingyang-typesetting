import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  MATERIALS,
  MATERIAL_CATEGORIES,
  renderSamplePreview,
  type Material,
} from '@/lib/blocks'
import type { Theme } from '@/lib/themes'
import { cn } from '@/lib/utils'

/**
 * 缩略图渲染宽度取 300px：接近手机正文的窄版比例，三列数据卡不会挤成一团；
 * 再按 THUMB_WIDTH 等比缩到面板里。
 */
const PREVIEW_WIDTH = 300
const THUMB_WIDTH = 120
const SCALE = THUMB_WIDTH / PREVIEW_WIDTH
const MIN_THUMB_HEIGHT = 46
const MAX_THUMB_HEIGHT = 88

interface ThumbProps {
  html: string
  background: string
  fontFamily: string
}

/**
 * 单个缩略图。
 *
 * 高度按真实内容自适应（不再固定裁剪），所以引言卡不会被切掉最后一行，
 * 分割线也不会留下大片空白。图片是内联 SVG，加载后高度变化由 ResizeObserver 兜住。
 */
function Thumb({ html, background, fontFamily }: ThumbProps) {
  const innerRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(MIN_THUMB_HEIGHT)

  useLayoutEffect(() => {
    const el = innerRef.current
    if (!el) return

    const measure = () => {
      const natural = el.scrollHeight * SCALE + 2
      const next = Math.min(Math.max(Math.round(natural), MIN_THUMB_HEIGHT), MAX_THUMB_HEIGHT)
      setHeight((prev) => (prev === next ? prev : next))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [html])

  return (
    <div
      className="relative w-full overflow-hidden rounded-lg border border-black/5"
      style={{ height, backgroundColor: background }}
    >
      <div
        ref={innerRef}
        style={{
          width: PREVIEW_WIDTH,
          transform: `scale(${SCALE})`,
          transformOrigin: 'top left',
          fontFamily,
        }}
        // 组件 HTML 由 renderBlock 生成，样式全部内联，不含脚本
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  )
}

interface MaterialPanelBodyProps {
  /** 当前主题（已含版式微调），缩略图与正文共用 */
  theme: Theme
  onInsert: (material: Material) => void
}

/**
 * 素材面板。
 *
 * 缩略图不是示意图，而是用 `renderBlock` 真实渲染出的组件 HTML，
 * 所以换主题、调字号后，这里会跟着变。
 */
export function MaterialPanelBody({ theme, onInsert }: MaterialPanelBodyProps) {
  const [query, setQuery] = useState('')

  const previews = useMemo(() => {
    const map = {} as Record<Material['id'], string>
    for (const material of MATERIALS) {
      map[material.id] = renderSamplePreview(material.sample, material.id, theme)
    }
    return map
  }, [theme])

  const fontFamily = String(theme.styles.container.fontFamily ?? 'inherit')

  const grouped = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const matched = MATERIALS.filter(
      (material) =>
        !keyword ||
        material.name.toLowerCase().includes(keyword) ||
        material.hint.toLowerCase().includes(keyword) ||
        material.category.includes(keyword) ||
        material.id.includes(keyword),
    )
    return MATERIAL_CATEGORIES.map((category) => ({
      category,
      items: matched.filter((material) => material.category === category),
    })).filter((section) => section.items.length > 0)
  }, [query])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-[var(--app-border)] px-4 pb-3 pt-3">
        <p className="text-[11px] text-[var(--app-muted)]">
          点卡片插入到光标处 · {MATERIALS.length} 个组件随主题变色
        </p>
        <div className="relative mt-2.5">
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索组件，如「数据」「目录」"
            className="h-8 pl-7 text-xs"
          />
        </div>
      </div>

      <div className="app-scroll flex-1 space-y-4 overflow-y-auto px-3 py-3">
        {grouped.map((section) => (
          <section key={section.category}>
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-[11px] font-semibold text-[var(--app-text)]">
                {section.category}
              </h3>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                {section.items.length}
              </span>
              <span className="h-px flex-1 bg-[var(--app-border)]" />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {section.items.map((material) => (
                <button
                  key={material.id}
                  type="button"
                  onClick={() => onInsert(material)}
                  title={`${material.name}：${material.hint}`}
                  className={cn(
                    'group flex cursor-pointer flex-col rounded-xl border border-[var(--app-border)] p-1.5 text-left transition',
                    'hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/40',
                  )}
                >
                  <div className="relative">
                    <Thumb
                      html={previews[material.id] ?? ''}
                      background={theme.surface}
                      fontFamily={fontFamily}
                    />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-slate-900/30 opacity-0 transition group-hover:opacity-100">
                      <span className="flex items-center gap-0.5 rounded-full bg-white px-2 py-1 text-[10px] font-medium text-slate-700 shadow-sm">
                        <Plus size={10} strokeWidth={3} />
                        插入
                      </span>
                    </span>
                  </div>

                  <span className="mt-1.5 block text-[12px] font-medium text-[var(--app-text)]">
                    {material.name}
                  </span>
                  <p className="mt-0.5 line-clamp-2 text-[10px] leading-[14px] text-slate-500">
                    {material.hint}
                  </p>
                </button>
              ))}
            </div>
          </section>
        ))}

        {grouped.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">没有匹配的组件</p>
        ) : null}

        <p className="pt-1 pb-1 text-[10px] leading-[16px] text-slate-400">
          组件之间的空行不用自己补，插入时会自动隔开。
        </p>
      </div>
    </div>
  )
}
