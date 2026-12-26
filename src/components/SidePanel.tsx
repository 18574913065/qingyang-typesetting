import type { ReactNode } from 'react'
import { Blocks, FileStack, Palette, PanelLeftClose, Settings2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/** 一级 tab：按用户任务归类，样式（高频）/ 素材 / 内容 */
export type SidePanelTab = 'theme' | 'material' | 'content'
/** 内容 tab 内的子 tab：模板 与 找稿是"给文章弄内容"的两条路 */
export type ContentTab = 'template' | 'search'

const TABS: { id: SidePanelTab; label: string; icon: typeof Palette; title: string }[] = [
  { id: 'theme', label: '样式', icon: Palette, title: '主题配色、版式与微调' },
  { id: 'material', label: '素材', icon: Blocks, title: '插入引言、数据卡、画廊等结构组件' },
  { id: 'content', label: '内容', icon: FileStack, title: '套用模板，或让 AI 找选题、生成初稿' },
]

const SUB_TABS: { id: ContentTab; label: string }[] = [
  { id: 'template', label: '模板' },
  { id: 'search', label: '找稿' },
]

interface SidePanelProps {
  tab: SidePanelTab
  onTabChange: (tab: SidePanelTab) => void
  contentTab: ContentTab
  onContentTabChange: (tab: ContentTab) => void
  onCollapse: () => void
  themeSlot: ReactNode
  materialSlot: ReactNode
  templateSlot: ReactNode
  searchSlot: ReactNode
}

export function SidePanel({
  tab,
  onTabChange,
  contentTab,
  onContentTabChange,
  onCollapse,
  themeSlot,
  materialSlot,
  templateSlot,
  searchSlot,
}: SidePanelProps) {
  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--app-border)] px-3 py-2">
        <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
          {TABS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                title={item.title}
                className={cn(
                  'flex cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-xs transition',
                  active
                    ? 'bg-white font-medium text-[var(--app-accent)] shadow-sm'
                    : 'text-[var(--app-muted)] hover:text-[var(--app-text)]',
                )}
              >
                <Icon size={13} />
                {item.label}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={onCollapse}
          aria-label="收起面板"
          title="收起面板"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
        >
          <PanelLeftClose size={16} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className={cn('flex min-h-0 flex-1 flex-col', tab !== 'theme' && 'hidden')}>{themeSlot}</div>
        <div className={cn('flex min-h-0 flex-1 flex-col', tab !== 'material' && 'hidden')}>
          {materialSlot}
        </div>

        {/* 内容 tab：模板 / 找稿 两个子 tab，共享一组头部入口 */}
        <div className={cn('flex min-h-0 flex-1 flex-col', tab !== 'content' && 'hidden')}>
          <div className="flex shrink-0 gap-1 border-b border-[var(--app-border)] px-3 py-2">
            {SUB_TABS.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => onContentTabChange(sub.id)}
                className={cn(
                  'flex-1 cursor-pointer rounded-md px-2 py-1.5 text-xs transition',
                  contentTab === sub.id
                    ? 'bg-[var(--app-accent-soft)] font-medium text-[var(--app-accent)]'
                    : 'text-[var(--app-muted)] hover:bg-slate-50 hover:text-[var(--app-text)]',
                )}
              >
                {sub.label}
              </button>
            ))}
          </div>
          <div className={cn('flex min-h-0 flex-1 flex-col', contentTab !== 'template' && 'hidden')}>
            {templateSlot}
          </div>
          <div className={cn('flex min-h-0 flex-1 flex-col', contentTab !== 'search' && 'hidden')}>
            {searchSlot}
          </div>
        </div>
      </div>

      {/* 底部固定提示：样式 tab 时给一句任务导向说明，替代原来顶部的冗余文案 */}
      {tab === 'theme' ? (
        <div className="flex shrink-0 items-center gap-1.5 border-t border-[var(--app-border)] px-3 py-2 text-[10px] text-slate-400">
          <Settings2 size={11} />
          换样式不改文字，随时可切回
        </div>
      ) : null}
    </aside>
  )
}
