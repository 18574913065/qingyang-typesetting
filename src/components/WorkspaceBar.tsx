import { useEffect, useState } from 'react'
import {
  ChevronDown,
  FileText,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Palette,
  Newspaper,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import type { Draft } from '@/lib/drafts'
import { cn } from '@/lib/utils'

export type ViewMode = 'edit' | 'split' | 'preview'

const VIEWS: { id: ViewMode; label: string; title: string }[] = [
  { id: 'edit', label: '编辑', title: '只看编辑区' },
  { id: 'split', label: '并排', title: '编辑与预览并排' },
  { id: 'preview', label: '预览', title: '只看预览' },
]

interface WorkspaceBarProps {
  /** 引导锚点标记（仅桌面端引导使用） */
  tourAnchor?: string
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void

  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void

  wordCount: number

  imageBusy: boolean
  onPickImages: () => void

  hasContent: boolean
  onClear: () => void
  drafts: Draft[]
  activeDraftId: string
  onSelectDraft: (id: string) => void
  onCreateDraft: () => void
  onDeleteDraft: (id: string) => void
  /** 移动端入口：桌面端走左侧面板，不需要 */
  onOpenTheme: () => void
  onOpenAiSearch: () => void
  /**
   * 当前结构版式名（kit / 模板皮肤），为空 = 标准版式。
   * 版式由「AI 排版」技能自动选，这里只显示状态 + 一键回标准的退路。
   */
  layoutName?: string
  /** 回到标准版式：只清呈现（版式与模板皮肤），不动一个字 */
  onResetLayout?: () => void
}

const ICON_BTN =
  'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--app-muted)] transition hover:bg-slate-100 hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent'

/**
 * 工作条：编辑区与预览区共用的一条常驻工具条。
 *
 * 之前两块面板各有一条自己的标题栏 + 一排按钮，两行高度还对不齐；
 * 这里合并成一条，只留当前文档最常用的几个动作，其余收进右侧溢出菜单。
 */
export function WorkspaceBar({
  tourAnchor,
  viewMode,
  onViewModeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  wordCount,
  imageBusy,
  onPickImages,
  hasContent,
  onClear,
  drafts,
  activeDraftId,
  onSelectDraft,
  onCreateDraft,
  onDeleteDraft,
  onOpenTheme,
  onOpenAiSearch,
  layoutName,
  onResetLayout,
}: WorkspaceBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [draftOpen, setDraftOpen] = useState(false)
  const close = () => setMenuOpen(false)
  const activeDraft = drafts.find((d) => d.id === activeDraftId) ?? drafts[0]

  useEffect(() => {
    if (!menuOpen && !draftOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setDraftOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen, draftOpen])

  return (
    <div
      data-tour={tourAnchor}
      className="relative z-30 flex h-11 shrink-0 items-center gap-2 border-b border-[var(--app-border)] bg-white px-3"
    >
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        title="撤销（Ctrl+Z）"
        aria-label="撤销"
        className={ICON_BTN}
      >
        <Undo2 size={15} />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        title="重做（Ctrl+Shift+Z）"
        aria-label="重做"
        className={ICON_BTN}
      >
        <Redo2 size={15} />
      </button>

      <span className="mx-0.5 h-4 w-px bg-[var(--app-border)]" />

      <span className="text-[11px] tabular-nums text-[var(--app-muted)]">
        {wordCount.toLocaleString('zh-CN')} 字
      </span>

      <span className="mx-0.5 h-4 w-px bg-[var(--app-border)]" />

      <div className="relative">
        <button
          type="button"
          onClick={() => setDraftOpen((prev) => !prev)}
          title="切换或新建本地草稿"
          className="flex h-7 max-w-[160px] cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[var(--app-text)] transition hover:bg-slate-100"
        >
          <FileText size={13} className="shrink-0 text-[var(--app-accent)]" />
          <span className="truncate">{activeDraft?.title || '未命名草稿'}</span>
          <ChevronDown size={12} className={cn('shrink-0 text-slate-400 transition-transform', draftOpen && 'rotate-180')} />
        </button>
        {draftOpen ? (
          <>
            <button
              type="button"
              aria-label="关闭草稿菜单"
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setDraftOpen(false)}
            />
            <div className="absolute top-full left-0 z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-[var(--app-border)] bg-white py-1.5 shadow-xl shadow-slate-200/70">
              <div className="flex items-center justify-between border-b border-[var(--app-border)] px-3 pb-1.5 pt-1">
                <span className="text-[11px] font-medium text-[var(--app-muted)]">
                  本地草稿（{drafts.length}）
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onCreateDraft()
                    setDraftOpen(false)
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded-md bg-[var(--app-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--app-accent)] transition hover:opacity-85"
                >
                  <Plus size={12} />
                  新建
                </button>
              </div>
              <div className="app-scroll max-h-60 overflow-y-auto py-1">
                {drafts.map((draft) => {
                  const isCurrent = draft.id === activeDraftId
                  return (
                    <div
                      key={draft.id}
                      className={cn(
                        'group flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition',
                        isCurrent ? 'bg-[var(--app-accent-soft)]/70 text-[var(--app-accent)]' : 'hover:bg-slate-50',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDraft(draft.id)
                          setDraftOpen(false)
                        }}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                      >
                        <span className="truncate font-medium">{draft.title}</span>
                      </button>
                      {drafts.length > 1 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onDeleteDraft(draft.id)
                          }}
                          title="删除草稿"
                          aria-label="删除草稿"
                          className="shrink-0 cursor-pointer rounded p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-500"
                        >
                          <Trash2 size={12} />
                        </button>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        ) : null}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {layoutName ? (
          <div className="flex items-center gap-1 rounded-lg bg-[var(--app-accent-soft)] py-0.5 pr-0.5 pl-2">
            <span
              className="max-w-[120px] truncate text-[11px] font-medium text-[var(--app-accent)]"
              title={`当前版式：${layoutName}（换结构，不改文字）`}
            >
              版式 · {layoutName}
            </span>
            <button
              type="button"
              onClick={onResetLayout}
              title="回到标准版式（只改呈现，不动文字）"
              aria-label="回到标准版式"
              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-[var(--app-accent)] transition hover:bg-white/70"
            >
              <X size={12} />
            </button>
          </div>
        ) : null}

        <div className="hidden items-center rounded-lg bg-slate-100 p-0.5 lg:flex">
          {VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              onClick={() => onViewModeChange(view.id)}
              title={view.title}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition',
                viewMode === view.id
                  ? 'bg-white text-[var(--app-accent)] shadow-sm'
                  : 'text-slate-500 hover:text-[var(--app-text)]',
              )}
            >
              {view.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onPickImages}
          disabled={imageBusy}
          title="插入图片，也可直接粘贴或拖入"
          aria-label="插入图片"
          className={ICON_BTN}
        >
          {imageBusy ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            title="更多设置"
            aria-label="更多设置"
            aria-expanded={menuOpen}
            className={cn(ICON_BTN, menuOpen && 'bg-slate-100 text-[var(--app-text)]')}
          >
            <MoreHorizontal size={16} />
          </button>

          {menuOpen ? (
            <>
              <button
                type="button"
                aria-label="关闭菜单"
                onClick={close}
                className="fixed inset-0 z-40 cursor-default"
              />
              <div className="absolute top-full right-0 z-50 mt-1.5 w-44 overflow-hidden rounded-xl border border-[var(--app-border)] bg-white py-1 shadow-xl shadow-slate-200/70">
                <MenuItem icon={Palette} onClick={onOpenTheme} className="lg:hidden">
                  主题风格
                </MenuItem>
                <MenuItem icon={Newspaper} onClick={onOpenAiSearch} className="lg:hidden">
                  AI 找稿
                </MenuItem>

                <MenuItem danger disabled={!hasContent} onClick={onClear}>
                  清空正文
                </MenuItem>

              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function MenuItem({
  children,
  icon: Icon,
  danger,
  disabled,
  onClick,
  className,
}: {
  children: string
  icon?: typeof Palette
  danger?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[12px] transition',
        'disabled:cursor-not-allowed disabled:opacity-40',
        danger
          ? 'text-rose-600 hover:bg-rose-50'
          : 'text-[var(--app-text)] hover:bg-slate-50',
        className,
      )}
    >
      {Icon ? <Icon size={13} className="shrink-0 text-slate-400" /> : null}
      <span className="flex-1 truncate">{children}</span>
    </button>
  )
}
