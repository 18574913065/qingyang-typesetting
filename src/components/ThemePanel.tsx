import { useEffect, useMemo, useState } from 'react'
import { Check, LayoutTemplate, RotateCcw, Search, SlidersHorizontal, Star, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useLocalStorage } from '@/hooks/useLocalStorage'
import { defaultTweaks, themeGroups, themes, type Theme, type TypographyTweaks } from '@/lib/themes'
import { KIT_IDS, KIT_NAMES, KIT_PREVIEWS, isKitId, type KitPreview } from '@/lib/kit'
import { cn } from '@/lib/utils'

/** 「版式微调」面板先不上线：整块走这个开关，改回 true 即可恢复原样 */
const SHOW_TWEAK_PANEL = false

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: number
  options: { label: string; value: number }[]
  onChange: (value: number) => void
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-[11px] text-[var(--app-muted)]">{label}</span>
      <div className="flex justify-end gap-1">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              'min-w-[34px] cursor-pointer rounded-md px-1.5 py-1 text-[11px] transition',
              value === opt.value
                ? 'bg-[var(--app-accent)] text-white'
                : 'bg-slate-100 text-[var(--app-muted)] hover:bg-slate-200',
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** 版式结构缩略图：用各主题代表色画一张迷你\"文章结构\"，让版式差异一眼可见 */
function KitThumb({ preview }: { preview: KitPreview }) {
  const { accent, surface, variant } = preview
  const line = 'opacity-45'
  return (
    <div
      className="relative flex h-12 w-full flex-col justify-center gap-[3px] overflow-hidden rounded-md border border-black/5 px-2"
      style={{ backgroundColor: surface }}
    >
      {/* 封面/标题区：不同版式用不同形态 */}
      {variant === 'magazine' ? (
        <div className="flex items-center gap-1">
          <span className="h-4 w-1 rounded-sm" style={{ backgroundColor: accent }} />
          <span className="h-1.5 flex-1 rounded-sm" style={{ backgroundColor: accent, opacity: 0.85 }} />
        </div>
      ) : variant === 'press' ? (
        <div className="h-3 w-full rounded-sm" style={{ backgroundColor: accent }} />
      ) : variant === 'ticket' ? (
        <div
          className="h-3.5 w-full rounded-sm border border-dashed"
          style={{ borderColor: accent, backgroundColor: '#ffffff' }}
        />
      ) : variant === 'zen' ? (
        <div className="flex justify-center">
          <span className="h-px w-8" style={{ backgroundColor: accent }} />
        </div>
      ) : variant === 'minimal' ? (
        <div className="flex items-center gap-1">
          <span className="h-1 w-1 rounded-full" style={{ backgroundColor: '#F97316' }} />
          <span className="h-1.5 w-3/4 rounded-sm" style={{ backgroundColor: accent }} />
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accent }} />
          <span className="h-1.5 w-2/3 rounded-sm" style={{ backgroundColor: accent, opacity: 0.7 }} />
        </div>
      )}
      {/* 正文行 */}
      <span className={cn('h-[2px] w-full rounded-full', line)} style={{ backgroundColor: variant === 'zen' ? '#525252' : '#9CA3AF' }} />
      <span className={cn('h-[2px] w-3/5 rounded-full', line)} style={{ backgroundColor: variant === 'zen' ? '#525252' : '#9CA3AF' }} />
    </div>
  )
}

function ThemeSection({
  title,
  items,
  activeId,
  favoriteIds,
  onSelect,
  onToggleFavorite,
}: {
  title: string
  items: Theme[]
  activeId: string
  favoriteIds: string[]
  onSelect: (id: string) => void
  onToggleFavorite: (id: string) => void
}) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-[11px] font-semibold text-[var(--app-text)]">{title}</h3>
        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
          {items.length}
        </span>
        <span className="h-px flex-1 bg-[var(--app-border)]" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {items.map((theme) => {
          const active = theme.id === activeId
          const favored = favoriteIds.includes(theme.id)
          const textColor = String(theme.styles.container.color ?? '#333333')
          return (
            <div
              key={theme.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(theme.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelect(theme.id)
                }
              }}
              className={cn(
                'group relative flex cursor-pointer flex-col rounded-xl border p-2 text-left transition',
                active
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                  : 'border-[var(--app-border)] hover:border-slate-300 hover:bg-slate-50',
              )}
            >
              <div
                className="relative flex h-16 w-full flex-col justify-center gap-1 overflow-hidden rounded-lg border border-black/5 px-2.5"
                style={{ backgroundColor: theme.surface }}
              >
                <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: theme.accent }} />
                <span className="h-0.5 w-full rounded-full opacity-55" style={{ backgroundColor: textColor }} />
                <span className="h-0.5 w-2/3 rounded-full opacity-30" style={{ backgroundColor: textColor }} />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleFavorite(theme.id)
                  }}
                  title={favored ? '取消收藏' : '收藏配色'}
                  aria-label={favored ? '取消收藏' : '收藏配色'}
                  className={cn(
                    'absolute top-1 left-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-white/85 transition',
                    favored
                      ? 'text-amber-500 opacity-100 shadow-sm'
                      : 'text-slate-400 opacity-0 group-hover:opacity-100 hover:text-amber-500',
                  )}
                >
                  <Star size={11} className={favored ? 'fill-amber-400' : ''} />
                </button>
                {active ? (
                  <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--app-accent)] text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                ) : null}
              </div>
              <span
                className={cn(
                  'mt-1.5 block truncate text-[12px] font-medium',
                  active ? 'text-[var(--app-accent)]' : 'text-[var(--app-text)]',
                )}
              >
                {theme.name}
              </span>
              <p className="mt-0.5 line-clamp-2 text-[10px] leading-[14px] text-slate-500">
                {theme.description}
              </p>
            </div>
          )
        })}
      </div>
    </section>
  )
}

interface ThemePanelBodyProps {
  activeId: string
  onSelect: (id: string) => void
  tweaks: TypographyTweaks
  onTweaksChange: (tweaks: TypographyTweaks) => void
  /** 用户是否手动锁定了行距/段距：决定「跟随主题」是否出现 */
  spacingCustomized?: boolean
  onSpacingReset?: () => void
  kitId?: string
  onKitChange?: (id: string | undefined) => void
  kitOwnColors?: boolean
  onKitOwnColorsChange?: (value: boolean) => void
}

export function ThemePanelBody({
  activeId,
  onSelect,
  tweaks,
  onTweaksChange,
  spacingCustomized,
  onSpacingReset,
  kitId,
  onKitChange,
  kitOwnColors,
  onKitOwnColorsChange,
}: ThemePanelBodyProps) {
  const [query, setQuery] = useState('')
  const [tuneOpen, setTuneOpen] = useState(false)
  /** 行距与段距默认折叠，避免主题列表上方常驻一块参数区 */
  const [spacingOpen, setSpacingOpen] = useState(false)
  /** 配色 / 版式 页签。版式原色优先后版式是视觉身份的主导，手动选择器回到页签 */
  const [styleTab, setStyleTab] = useState<'colors' | 'layout'>('colors')
  const [favoriteIds, setFavoriteIds] = useLocalStorage<string[]>('wx-typeset.theme-favorites', [])

  const toggleFavorite = (id: string) => {
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [id, ...prev],
    )
  }

  const favoriteThemes = useMemo(
    () =>
      favoriteIds
        .map((id) => themes.find((t) => t.id === id))
        .filter((t): t is Theme => Boolean(t)),
    [favoriteIds],
  )

  // 版式页签标题上直接显示当前版式名
  const currentKitName = kitId && isKitId(kitId) ? KIT_NAMES[kitId] : '标准'
  // 选版式只换版式，不动页签与配色
  const selectKit = (id: string | undefined) => {
    onKitChange?.(id)
  }

  const patchTweak = (field: keyof TypographyTweaks, value: number | boolean) => {
    const next: TypographyTweaks = { ...tweaks }
    // 行距/段距即使等于默认值也保留为显式设置：报刊风、黛紫书卷这类主题
    // 自带更大的行高，删掉 key 会让「选 1.85」看起来没反应。
    const keepDefault = field === 'lineHeight' || field === 'paraSpacing'
    if (!keepDefault && value === defaultTweaks[field]) {
      delete next[field]
    } else {
      ;(next as Record<string, unknown>)[field] = value
    }
    onTweaksChange(next)
  }

  // 主题自带的行高优先用于回显，避免面板显示「1.85」而正文实际是 1.95/2.0
  const activeTheme = themes.find((item) => item.id === activeId)
  const baseLineHeight = Number(
    activeTheme?.styles.p?.lineHeight ?? activeTheme?.styles.container?.lineHeight,
  )
  const lineHeightValue =
    tweaks.lineHeight ?? (Number.isFinite(baseLineHeight) ? baseLineHeight : defaultTweaks.lineHeight)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return themes.filter((theme) => {
      return (
        !keyword ||
        theme.name.toLowerCase().includes(keyword) ||
        theme.description.toLowerCase().includes(keyword) ||
        theme.group.includes(keyword) ||
        theme.id.includes(keyword)
      )
    })
  }, [query])

  const grouped = useMemo(
    () =>
      themeGroups
        .map((name) => ({ name, items: filtered.filter((theme) => theme.group === name) }))
        .filter((section) => section.items.length > 0),
    [filtered],
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {onKitChange ? (
        <div className="flex shrink-0 gap-1 border-b border-[var(--app-border)] px-3 py-2">
          <button
            type="button"
            onClick={() => setStyleTab('colors')}
            className={cn(
              'flex-1 cursor-pointer rounded-md px-2 py-1.5 text-xs transition',
              styleTab === 'colors'
                ? 'bg-[var(--app-accent-soft)] font-medium text-[var(--app-accent)]'
                : 'text-[var(--app-muted)] hover:bg-slate-50 hover:text-[var(--app-text)]',
            )}
          >
            配色 ({themes.length})
          </button>
          <button
            type="button"
            onClick={() => setStyleTab('layout')}
            className={cn(
              'flex-1 cursor-pointer truncate rounded-md px-2 py-1.5 text-xs transition',
              styleTab === 'layout'
                ? 'bg-[var(--app-accent-soft)] font-medium text-[var(--app-accent)]'
                : 'text-[var(--app-muted)] hover:bg-slate-50 hover:text-[var(--app-text)]',
            )}
            title={`当前版式：${currentKitName}`}
          >
            版式 · {currentKitName}
          </button>
        </div>
      ) : null}

      {/* 版式颜色优先级开关：版式原色 = 用版式自己的设计色系（默认），
          跟随配色 = 41 套配色染进版式组件。组合能力保留，默认尊重版式设计。 */}
      {onKitChange && kitId ? (
        <div className="shrink-0 border-b border-[var(--app-border)] px-4 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--app-text)]">版式颜色</span>
            <div className="flex rounded-lg bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => onKitOwnColorsChange?.(true)}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition',
                  kitOwnColors
                    ? 'bg-white text-[var(--app-accent)] shadow-sm'
                    : 'text-slate-500 hover:text-[var(--app-text)]',
                )}
              >
                版式原色
              </button>
              <button
                type="button"
                onClick={() => onKitOwnColorsChange?.(false)}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition',
                  !kitOwnColors
                    ? 'bg-white text-[var(--app-accent)] shadow-sm'
                    : 'text-slate-500 hover:text-[var(--app-text)]',
                )}
              >
                跟随配色
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-[10px] leading-4 text-[var(--app-muted)]">
            {kitOwnColors
              ? '版式组件用它自己的设计色系，下方配色只影响正文与行内样式。'
              : '版式组件跟着下方配色走，可自由混搭。'}
          </p>
        </div>
      ) : null}

      {/* 行距与段距：最常用的两个版式参数，放在主题列表上方随手可调。
          其余微调（字号/字距/页边距/对齐）仍在下面的隐藏面板里，后续按需放出。 */}
      <div className="shrink-0 border-b border-[var(--app-border)] px-4 py-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSpacingOpen((prev) => !prev)}
            className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--app-text)]"
          >
            <SlidersHorizontal size={13} className="text-[var(--app-accent)]" />
            行距与段距
            {spacingCustomized ? (
              <span className="rounded-full bg-[var(--app-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--app-accent)]">
                已调整
              </span>
            ) : null}
          </button>
          <div className="flex items-center gap-1">
            {spacingCustomized && onSpacingReset ? (
              <button
                type="button"
                onClick={onSpacingReset}
                className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-[var(--app-muted)] transition hover:bg-slate-100 hover:text-[var(--app-text)]"
              >
                <RotateCcw size={11} />
                跟随主题
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSpacingOpen((prev) => !prev)}
              aria-label="展开或收起"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100"
            >
              <span
                className={cn('text-[10px] transition-transform', spacingOpen && 'rotate-180')}
              >
                ▾
              </span>
            </button>
          </div>
        </div>
        {spacingOpen ? (
          <div className="mt-2 space-y-2">
            <Segmented
              label="行间距"
              value={lineHeightValue}
              onChange={(v) => patchTweak('lineHeight', v)}
              options={[
                { label: '1.6', value: 1.6 },
                { label: '1.75', value: 1.75 },
                { label: '1.85', value: 1.85 },
                { label: '2.0', value: 2 },
              ]}
            />
            <Segmented
              label="段间距"
              value={tweaks.paraSpacing ?? defaultTweaks.paraSpacing}
              onChange={(v) => patchTweak('paraSpacing', v)}
              options={[
                { label: '8', value: 8 },
                { label: '12', value: 12 },
                { label: '16', value: 16 },
                { label: '20', value: 20 },
                { label: '24', value: 24 },
              ]}
            />
          </div>
        ) : null}
      </div>

      {SHOW_TWEAK_PANEL ? (
      <div className="shrink-0 border-b border-[var(--app-border)] px-4 py-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setTuneOpen((prev) => !prev)}
            className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--app-text)]"
          >
            <SlidersHorizontal size={13} className="text-[var(--app-accent)]" />
            版式微调
            {Object.keys(tweaks).length > 0 ? (
              <span className="rounded-full bg-[var(--app-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--app-accent)]">
                已调整
              </span>
            ) : null}
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onTweaksChange({})}
              className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-[var(--app-muted)] transition hover:bg-slate-100 hover:text-[var(--app-text)]"
            >
              <RotateCcw size={11} />
              重置
            </button>
            <button
              type="button"
              onClick={() => setTuneOpen((prev) => !prev)}
              aria-label="展开或收起"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100"
            >
              <span className={cn('text-[10px] transition-transform', tuneOpen && 'rotate-180')}>
                ▾
              </span>
            </button>
          </div>
        </div>
        {tuneOpen ? (
          <div className="mt-2.5 space-y-2">
            <Segmented
              label="正文字号"
              value={tweaks.fontSize ?? defaultTweaks.fontSize}
              onChange={(v) => patchTweak('fontSize', v)}
              options={[
                { label: '14', value: 14 },
                { label: '15', value: 15 },
                { label: '16', value: 16 },
                { label: '17', value: 17 },
              ]}
            />
            <Segmented
              label="行间距"
              value={tweaks.lineHeight ?? defaultTweaks.lineHeight}
              onChange={(v) => patchTweak('lineHeight', v)}
              options={[
                { label: '1.6', value: 1.6 },
                { label: '1.75', value: 1.75 },
                { label: '1.85', value: 1.85 },
                { label: '2.0', value: 2 },
              ]}
            />
            <Segmented
              label="段间距"
              value={tweaks.paraSpacing ?? defaultTweaks.paraSpacing}
              onChange={(v) => patchTweak('paraSpacing', v)}
              options={[
                { label: '8', value: 8 },
                { label: '12', value: 12 },
                { label: '16', value: 16 },
                { label: '20', value: 20 },
                { label: '24', value: 24 },
              ]}
            />
            <Segmented
              label="字间距"
              value={tweaks.letterSpacing ?? defaultTweaks.letterSpacing}
              onChange={(v) => patchTweak('letterSpacing', v)}
              options={[
                { label: '0', value: 0 },
                { label: '0.5', value: 0.5 },
                { label: '1', value: 1 },
              ]}
            />
            <Segmented
              label="页边距"
              value={tweaks.paddingX ?? defaultTweaks.paddingX}
              onChange={(v) => patchTweak('paddingX', v)}
              options={[
                { label: '0', value: 0 },
                { label: '8', value: 8 },
                { label: '16', value: 16 },
              ]}
            />
            <Segmented
              label="两端对齐"
              value={tweaks.justify ? 1 : 0}
              onChange={(v) => patchTweak('justify', v === 1)}
              options={[
                { label: '关闭', value: 0 },
                { label: '开启', value: 1 },
              ]}
            />
          </div>
        ) : null}
      </div>
      ) : null}

      {!onKitChange || styleTab === 'colors' ? (
        <>
          <div className="shrink-0 border-b border-[var(--app-border)] px-4 py-2.5">
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索配色或场景，如「科技」「亲子」"
                className="h-8 pr-8 pl-7 text-xs"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清除搜索"
                  className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
          </div>

          <div className="app-scroll flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {!query.trim() && favoriteThemes.length > 0 ? (
              <ThemeSection
                title="已收藏"
                items={favoriteThemes}
                activeId={activeId}
                favoriteIds={favoriteIds}
                onSelect={onSelect}
                onToggleFavorite={toggleFavorite}
              />
            ) : null}
            {grouped.map((section) => (
              <ThemeSection
                key={section.name}
                title={section.name}
                items={section.items}
                activeId={activeId}
                favoriteIds={favoriteIds}
                onSelect={onSelect}
                onToggleFavorite={toggleFavorite}
              />
            ))}
            {grouped.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">没有匹配的主题</p>
            ) : null}
          </div>
        </>
      ) : null}
      {/* 版式页签：手动换版式。日常由「AI 排版」技能自动选骨架，这里是手动入口 */}
      {onKitChange && styleTab === 'layout' ? (
        <div className="app-scroll flex-1 overflow-y-auto px-3 py-3">
          <p className="mb-2 text-[10px] text-[var(--app-muted)]">
            换结构，不改文字，随时可切回标准
          </p>
              <button
                type="button"
                onClick={() => selectKit(undefined)}
                aria-pressed={!kitId}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-3 rounded-xl border p-2 text-left transition',
                  !kitId
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                    : 'border-[var(--app-border)] hover:border-slate-300 hover:bg-slate-50',
                )}
              >
                <span className="relative flex h-11 w-14 shrink-0 flex-col justify-center gap-[3px] overflow-hidden rounded-md border border-black/5 bg-white px-1.5">
                  <span className="h-1.5 w-4 rounded-sm bg-[var(--app-accent)]" />
                  <span className="h-[2px] w-full rounded-full bg-slate-400/50" />
                  <span className="h-[2px] w-3/4 rounded-full bg-slate-400/40" />
                  {!kitId ? (
                    <span className="absolute top-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--app-accent)] text-white">
                      <Check size={9} strokeWidth={3} />
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block text-[12px] font-medium',
                      !kitId ? 'text-[var(--app-accent)]' : 'text-[var(--app-text)]',
                    )}
                  >
                    标准
                  </span>
                  <span className="mt-0.5 block text-[10px] text-slate-500">纯净正文，由配色主题决定样式</span>
                </span>
              </button>

              <div className="mb-2 mt-3 flex items-center gap-2">
                <span className="text-[10px] font-medium text-slate-500">排版风格</span>
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">
                  {KIT_IDS.length}
                </span>
                <span className="h-px flex-1 bg-[var(--app-border)]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {KIT_IDS.map((id) => {
                  const selected = kitId === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectKit(id)}
                      aria-pressed={selected}
                      className={cn(
                        'flex cursor-pointer flex-col rounded-xl border p-2 text-left transition',
                        selected
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                          : 'border-[var(--app-border)] hover:border-slate-300 hover:bg-slate-50',
                      )}
                    >
                      <div className="relative">
                        <KitThumb preview={KIT_PREVIEWS[id]} />
                        {selected ? (
                          <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--app-accent)] text-white">
                            <Check size={10} strokeWidth={3} />
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={cn(
                          'mt-1.5 block truncate text-[11px] font-medium',
                          selected ? 'text-[var(--app-accent)]' : 'text-[var(--app-text)]',
                        )}
                      >
                        {KIT_NAMES[id]}
                      </span>
                      <span className="mt-0.5 block truncate text-[9px] text-slate-400">
                        {KIT_PREVIEWS[id].label}
                      </span>
                    </button>
                  )
                })}
              </div>
        </div>
      ) : null}
    </div>
  )
}

interface ThemePanelProps {
  open: boolean
  activeId: string
  onSelect: (id: string) => void
  onClose: () => void
  tweaks: TypographyTweaks
  onTweaksChange: (tweaks: TypographyTweaks) => void
  spacingCustomized?: boolean
  onSpacingReset?: () => void
  kitId?: string
  onKitChange?: (id: string | undefined) => void
  kitOwnColors?: boolean
  onKitOwnColorsChange?: (value: boolean) => void
}

export function ThemePanel({
  open,
  activeId,
  onSelect,
  onClose,
  tweaks,
  onTweaksChange,
  spacingCustomized,
  onSpacingReset,
  kitId,
  onKitChange,
  kitOwnColors,
  onKitOwnColorsChange,
}: ThemePanelProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <div
      className={cn('fixed inset-0 z-50', !open && 'pointer-events-none')}
      aria-hidden={!open}
      inert={!open}
    >
      <button
        type="button"
        aria-label="关闭主题面板"
        onClick={onClose}
        tabIndex={open ? 0 : -1}
        className={cn(
          'absolute inset-0 cursor-pointer bg-slate-900/25 backdrop-blur-[2px] transition-opacity duration-200',
          open ? 'opacity-100' : 'opacity-0',
        )}
      />
      <aside
        className={cn(
          'app-scroll absolute inset-y-0 left-0 flex w-[88vw] max-w-[340px] flex-col bg-white shadow-2xl',
          'max-lg:left-auto max-lg:right-0',
          'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
          open ? 'translate-x-0' : 'max-lg:translate-x-full lg:-translate-x-full',
        )}
      >
        <div className="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
              <LayoutTemplate size={15} />
            </span>
            <h2 className="text-sm font-semibold text-[var(--app-text)]">选择主题风格</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={16} />
          </button>
        </div>
        <ThemePanelBody
          activeId={activeId}
          onSelect={onSelect}
          tweaks={tweaks}
          onTweaksChange={onTweaksChange}
          spacingCustomized={spacingCustomized}
          onSpacingReset={onSpacingReset}
          kitId={kitId}
          onKitChange={onKitChange}
          kitOwnColors={kitOwnColors}
          onKitOwnColorsChange={onKitOwnColorsChange}
        />
      </aside>
    </div>
  )
}
