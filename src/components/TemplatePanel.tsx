import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
  TEMPLATES,
  TEMPLATE_FILTERS,
  renderTemplatePreview,
  type TemplateFilter,
  type TemplateMeta,
} from '@/lib/templates'
import { loadSkin, type TemplateSkin } from '@/lib/skins'
import { applyTweaks, getTheme } from '@/lib/themes'
import { cn } from '@/lib/utils'

/**
 * 缩略图按 340px 宽渲染（接近手机正文的阅读宽度），再等比缩到卡片里。
 * 整篇模板很长，这里固定高度只露开头，底部用渐变收边，暗示「下面还有」。
 */
const PREVIEW_WIDTH = 340
const THUMB_WIDTH = 260
const SCALE = THUMB_WIDTH / PREVIEW_WIDTH
const THUMB_HEIGHT = 208

interface TemplateThumbProps {
  html: string
  background: string
  fontFamily: string
}

function TemplateThumb({ html, background, fontFamily }: TemplateThumbProps) {
  return (
    <div
      className="relative w-full overflow-hidden rounded-lg border border-black/5"
      style={{ height: THUMB_HEIGHT, backgroundColor: background }}
    >
      <div
        style={{
          width: PREVIEW_WIDTH,
          transform: `scale(${SCALE})`,
          transformOrigin: 'top left',
          fontFamily,
        }}
        // 模板 HTML 由 renderArticle 生成，样式全内联，不含脚本
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-12"
        style={{ background: `linear-gradient(to bottom, transparent, ${background})` }}
      />
    </div>
  )
}

interface TemplatePanelBodyProps {
  onApply: (template: TemplateMeta) => void
}

/** 每套模板按自己的主题渲染出来的一份「定妆照」 */
interface TemplateLook {
  html: string
  background: string
  fontFamily: string
  themeName: string
  skinName?: string
}

/**
 * 模板面板。
 *
 * 缩略图不是截图，是把模板正文真实渲染一遍再缩小。关键差别：这里用的是
 * **模板自己的主题**，不是当前主题 —— 三套模板对应三套配色与版式，
 * 点开之后看到的就是卡片上这个样子。
 */
export function TemplatePanelBody({ onApply }: TemplatePanelBodyProps) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TemplateFilter>('全部')
  const [skins, setSkins] = useState<Record<string, TemplateSkin>>({})

  // 皮肤是 JSON，按需懒加载；只有用到皮肤的模板才发请求
  useEffect(() => {
    const ids = Array.from(
      new Set(TEMPLATES.map((template) => template.skinId).filter(Boolean) as string[]),
    )
    if (!ids.length) return
    let cancelled = false
    Promise.all(
      ids.map((id) =>
        loadSkin(id)
          .then((skin) => [id, skin] as const)
          .catch(() => null),
      ),
    ).then((list) => {
      if (cancelled) return
      const next: Record<string, TemplateSkin> = {}
      for (const item of list) if (item) next[item[0]] = item[1]
      setSkins(next)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const looks = useMemo(() => {
    const map: Record<string, TemplateLook> = {}
    for (const template of TEMPLATES) {
      const theme = applyTweaks(getTheme(template.themeId), template.tweaks)
      const skin = template.skinId ? skins[template.skinId] : undefined
      map[template.id] = {
        html: renderTemplatePreview(template.content, theme, skin),
        background: skin?.surface ?? String(theme.surface),
        fontFamily: String(theme.styles.container.fontFamily ?? 'inherit'),
        themeName: theme.name,
        skinName: skin?.styleName,
      }
    }
    return map
  }, [skins])

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return TEMPLATES.filter((template) => {
      if (filter !== '全部' && template.category !== filter) return false
      if (!keyword) return true
      return (
        template.name.toLowerCase().includes(keyword) ||
        template.summary.toLowerCase().includes(keyword) ||
        template.category.includes(keyword) ||
        template.goal.toLowerCase().includes(keyword) ||
        template.tags.some((tag) => tag.toLowerCase().includes(keyword))
      )
    })
  }, [filter, query])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-[var(--app-border)] px-4 pb-3 pt-3">
        <p className="text-[11px] leading-[17px] text-[var(--app-muted)]">
          点卡片套用整篇模板，会替换正文并切换配套主题（可撤销）
        </p>
        <div className="relative mt-2.5">
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索模板，如「活动」「发布」"
            className="h-8 pl-7 text-xs"
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {TEMPLATE_FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={cn(
                'cursor-pointer rounded-full px-2 py-0.5 text-[11px] transition',
                filter === item
                  ? 'bg-[var(--app-accent-soft)] font-medium text-[var(--app-accent)]'
                  : 'text-slate-500 hover:bg-slate-100',
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="app-scroll flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {visible.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => onApply(template)}
            title={template.summary}
            className={cn(
              'group flex w-full cursor-pointer flex-col rounded-xl border border-[var(--app-border)] p-2 text-left transition',
              'hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/30',
            )}
          >
            <div className="relative">
              <TemplateThumb
                html={looks[template.id]?.html ?? ''}
                background={looks[template.id]?.background ?? '#ffffff'}
                fontFamily={looks[template.id]?.fontFamily ?? 'inherit'}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg bg-slate-900/30 opacity-0 transition group-hover:opacity-100">
                <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm">
                  套用这篇
                </span>
              </span>
            </div>

            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--app-text)]">
                {template.name}
              </span>
              <span className="shrink-0 text-[10px] text-slate-400">{template.goal}</span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-[10px] leading-[15px] text-slate-500">
              {template.summary}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                {template.category}
              </span>
              {looks[template.id]?.themeName ? (
                <span
                  className="rounded bg-[var(--app-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--app-accent)]"
                  title="套用时会切换到这套主题"
                >
                  {looks[template.id].themeName}
                </span>
              ) : null}
              {looks[template.id]?.skinName ? (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                  {looks[template.id].skinName}
                </span>
              ) : null}
              {template.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400"
                >
                  {tag}
                </span>
              ))}
            </div>
          </button>
        ))}

        {visible.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">没有匹配的模板</p>
        ) : null}

        <p className="pt-1 pb-1 text-[10px] leading-[16px] text-slate-400">
          模板里的图片是占位框，套用后在预览里换成你自己的图即可。
        </p>
      </div>
    </div>
  )
}
