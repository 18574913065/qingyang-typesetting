import { useState } from 'react'
import {
  ChevronDown,
  Copy,
  Download,
  Eye,
  FileDown,
  FileText,
  HelpCircle,
  Loader2,
  PenLine,
  Settings2,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SkillId } from '@/lib/skills'
import { cn } from '@/lib/utils'

export type MobileTab = 'edit' | 'preview'

export interface SkillMenuItem {
  id: SkillId
  name: string
  description: string
}

interface NavbarProps {
  themeName: string
  themeAccent: string
  aiBusy: boolean
  copying: boolean
  hasContent: boolean
  themePanelActive?: boolean
  skills: readonly SkillMenuItem[]
  onOpenTheme: () => void
  onExportWord: () => void
  onExportMarkdown: () => void
  onOpenAiSettings: () => void
  onOpenHelp: () => void
  onRunSkill: (id: SkillId) => void
  onCopy: () => void
}

const TABS: { id: MobileTab; label: string; icon: typeof PenLine }[] = [
  { id: 'edit', label: '编辑', icon: PenLine },
  { id: 'preview', label: '预览', icon: Eye },
]

function ExportMenu({
  disabled,
  onExportWord,
  onExportMarkdown,
}: {
  disabled: boolean
  onExportWord: () => void
  onExportMarkdown: () => void
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen((prev) => !prev)}
        disabled={disabled}
        title="导出 Word (.docx) 或 Markdown 文件"
      >
        <Download size={15} />
        <span className="hidden sm:inline">导出</span>
        <ChevronDown
          size={13}
          className={cn('transition-transform', open && 'rotate-180')}
        />
      </Button>
      {open ? (
        <>
          <button
            type="button"
            aria-label="关闭导出菜单"
            className="fixed inset-0 z-40 cursor-default"
            onClick={close}
          />
          <div className="absolute top-full right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-[var(--app-border)] bg-white py-1.5 shadow-xl shadow-slate-200/70">
            <button
              type="button"
              onClick={() => {
                onExportWord()
                close()
              }}
              className="flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-50"
            >
              <FileDown size={16} className="mt-0.5 shrink-0 text-[var(--app-accent)]" />
              <span>
                <span className="block text-[13px] font-medium text-[var(--app-text)]">
                  导出 Word 文档 (.docx)
                </span>
                <span className="block text-[11px] leading-4 text-[var(--app-muted)]">
                  按当前主题保留排版样式
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onExportMarkdown()
                close()
              }}
              className="flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-50"
            >
              <FileText size={16} className="mt-0.5 shrink-0 text-[var(--app-accent)]" />
              <span>
                <span className="block text-[13px] font-medium text-[var(--app-text)]">
                  导出 Markdown 文件 (.md)
                </span>
                <span className="block text-[11px] leading-4 text-[var(--app-muted)]">
                  保留原始 Markdown 源文本
                </span>
              </span>
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}

/**
 * 技能菜单：产品方向是「粘贴看标准版 → 选技能做重排」，所以 AI 入口不再
 * 直接执行固定技能，而是先选：点开菜单挑「智能排版 / 结构重排」即执行。
 */
function AiSkillMenu({
  disabled,
  aiBusy,
  skills,
  onRun,
}: {
  disabled: boolean
  aiBusy: boolean
  skills: readonly SkillMenuItem[]
  onRun: (id: SkillId) => void
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="sm"
        data-tour="tour-ai"
        onClick={() => setOpen((prev) => !prev)}
        disabled={aiBusy || disabled}
        title="选择技能执行 AI 排版"
      >
        {aiBusy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
        <span className="hidden sm:inline">{aiBusy ? 'AI 排版中' : 'AI 排版'}</span>
        {!aiBusy ? (
          <ChevronDown
            size={13}
            className={cn('transition-transform', open && 'rotate-180')}
          />
        ) : null}
      </Button>
      {open ? (
        <>
          <button
            type="button"
            aria-label="关闭技能菜单"
            className="fixed inset-0 z-40 cursor-default"
            onClick={close}
          />
          <div className="absolute top-full right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-[var(--app-border)] bg-white py-1.5 shadow-xl shadow-slate-200/70">
            {skills.map((skill) => (
              <button
                key={skill.id}
                type="button"
                onClick={() => {
                  onRun(skill.id)
                  close()
                }}
                className="flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-50"
              >
                <Sparkles size={16} className="mt-0.5 shrink-0 text-[var(--app-accent)]" />
                <span>
                  <span className="block text-[13px] font-medium text-[var(--app-text)]">
                    {skill.name}
                  </span>
                  <span className="block text-[11px] leading-4 text-[var(--app-muted)]">
                    {skill.description}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}

export function Navbar({
  themeName,
  themeAccent,
  aiBusy,
  copying,
  hasContent,
  themePanelActive,
  onOpenTheme,
  onExportWord,
  onExportMarkdown,
  onOpenAiSettings,
  onOpenHelp,
  onRunSkill,
  skills,
  onCopy,
}: NavbarProps) {
  return (
    <header className="z-40 flex h-14 shrink-0 items-center gap-2 border-b border-[var(--app-border)] bg-white/90 px-3 backdrop-blur sm:gap-3 sm:px-5">
      <button
        type="button"
        onClick={() => {
          window.location.hash = ''
        }}
        className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
        title="返回首页"
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
          style={{ backgroundColor: themeAccent }}
        >
          清
        </span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-semibold text-[var(--app-text)]">
            清样
          </div>
          <div className="hidden text-[11px] text-[var(--app-muted)] sm:block">
            微信公众号排版工具
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenTheme}
        className={cn(
          'hidden cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition lg:inline-flex',
          themePanelActive
            ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent)]'
            : 'border-[var(--app-border)] text-[var(--app-muted)] hover:border-slate-300 hover:text-[var(--app-text)]',
        )}
        title="点击更换主题风格"
      >
        <i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: themeAccent }} />
        {themeName}
      </button>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <ExportMenu
          disabled={!hasContent}
          onExportWord={onExportWord}
          onExportMarkdown={onExportMarkdown}
        />

        <AiSkillMenu
          disabled={!hasContent}
          aiBusy={aiBusy}
          skills={skills}
          onRun={onRunSkill}
        />

        <Button
          variant="outline"
          size="sm"
          onClick={onOpenHelp}
          title="查看使用教程与排版速查"
          aria-label="使用教程"
        >
          <HelpCircle size={15} />
          <span className="hidden sm:inline">教程</span>
        </Button>

        <Button
          variant="outline"
          size="icon"
          onClick={onOpenAiSettings}
          title="配置 OpenAI 兼容模型"
          aria-label="AI 模型设置"
        >
          <Settings2 size={16} />
        </Button>

        <Button
          size="sm"
          data-tour="tour-copy"
          onClick={onCopy}
          disabled={!hasContent}
          className="px-3 sm:px-4"
          title="复制带样式的文章到公众号编辑器"
        >
          {copying ? <Loader2 size={15} className="animate-spin" /> : <Copy size={15} />}
          <span className="hidden sm:inline">复制到公众号</span>
          <span className="sm:hidden">复制</span>
        </Button>
      </div>
    </header>
  )
}

export function MobileTabBar({
  active,
  onChange,
}: {
  active: MobileTab
  onChange: (tab: MobileTab) => void
}) {
  return (
    <div className="flex shrink-0 gap-1 border-b border-[var(--app-border)] bg-white p-2 lg:hidden">
      {TABS.map((tab) => {
        const Icon = tab.icon
        const isActive = active === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition',
              isActive
                ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent)]'
                : 'text-[var(--app-muted)] hover:bg-slate-100',
            )}
          >
            <Icon size={15} />
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
