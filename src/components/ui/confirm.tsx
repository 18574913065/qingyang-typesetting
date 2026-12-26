import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

/** 一处文字改写：原文 → 改后，差异段单独标出 */
export interface RewriteChange {
  prefix: string
  oldText: string
  newText: string
  suffix: string
}

/** 一条差异：改写对比、纯丢失/新增、或补充说明 */
export interface ConfirmChange {
  kind: 'rewrite' | 'missing' | 'added' | 'note'
  rewrite?: RewriteChange
  text?: string
}

/** 双栏对照的一边：标题、元信息（如字数）、完整正文（组件内截取摘录） */
export interface CompareSide {
  label: string
  meta?: string
  text: string
}

/** 「替换前 → 替换后」对照，用于套模板这类整篇覆盖的确认 */
export interface ConfirmCompare {
  before: CompareSide
  after: CompareSide
  hint?: string
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: string
  /** 逐条列出细节（例如 AI 改了哪几处），比塞进 description 更好读 */
  bullets?: string[]
  /** 替换前 / 替换后双栏对照，比单栏 preview 更直观地展示整篇替换 */
  compare?: ConfirmCompare
  /** 结构化差异列表：改写项渲染成「原文 → 改后」并高亮差异段 */
  changes?: ConfirmChange[]
  /** 差异较多时限制对比卡片高度（px），超出滚动 */
  changesMaxHeight?: number
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

/** 一处改写：相同前缀 + 改动段（红/绿）+ 相同后缀 */
function RewriteRow({ change }: { change: RewriteChange }) {
  const { prefix, oldText, newText, suffix } = change
  return (
    <div className="rounded-md border border-[var(--app-border)] bg-white px-2.5 py-2">
      <div className="flex gap-1.5 text-[11px] leading-[18px]">
        <span className="w-7 shrink-0 text-slate-400">原文</span>
        <span className="min-w-0 break-words text-[var(--app-text)]">
          {prefix}
          {oldText ? (
            <mark className="rounded-sm bg-rose-100 px-0.5 text-rose-700">{oldText}</mark>
          ) : null}
          {suffix}
        </span>
      </div>
      <div className="mt-1 flex gap-1.5 text-[11px] leading-[18px]">
        <span className="w-7 shrink-0 text-slate-400">改后</span>
        <span className="min-w-0 break-words text-[var(--app-text)]">
          {prefix}
          {newText ? (
            <mark className="rounded-sm bg-emerald-100 px-0.5 text-emerald-700">{newText}</mark>
          ) : null}
          {suffix}
        </span>
      </div>
    </div>
  )
}

/** 从整篇 Markdown 里取文字摘录：跳过占位组件行，拼前几行非空文本 */
function excerpt(markdown: string, maxChars = 92): string {
  const text = markdown
    .split('\n')
    .filter((line) => line.trim() && !/^:::/.test(line.trim()))
    .map((line) => line.replace(/^[#>\s*-]+/, '').trim())
    .filter(Boolean)
    .join(' · ')
  return text.slice(0, maxChars) || '（空）'
}

/** 双栏对照卡：左边将被替换，右边是套用后的内容 */
function CompareView({ compare }: { compare: ConfirmCompare }) {
  return (
    <div className="mt-3">
      <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
        <div className="min-w-0 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5">
          <div className="mb-1 flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-slate-400" />
            <span className="text-[10px] font-medium text-slate-500">{compare.before.label}</span>
          </div>
          {compare.before.meta ? (
            <div className="mb-1 text-[10px] text-slate-400">{compare.before.meta}</div>
          ) : null}
          <p className="line-clamp-4 whitespace-pre-wrap break-words text-[11px] leading-[17px] text-slate-500">
            {excerpt(compare.before.text)}
          </p>
        </div>
        <div className="flex items-center px-0.5 text-base text-slate-300" aria-hidden="true">
          →
        </div>
        <div className="min-w-0 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2.5">
          <div className="mb-1 flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-blue-500" />
            <span className="text-[10px] font-medium text-blue-700">{compare.after.label}</span>
          </div>
          {compare.after.meta ? (
            <div className="mb-1 text-[10px] text-blue-500">{compare.after.meta}</div>
          ) : null}
          <p className="line-clamp-4 whitespace-pre-wrap break-words text-[11px] leading-[17px] text-slate-700">
            {excerpt(compare.after.text)}
          </p>
        </div>
      </div>
      {compare.hint ? (
        <p className="mt-2 text-[10px] leading-[16px] text-slate-400">{compare.hint}</p>
      ) : null}
    </div>
  )
}

/**
 * 一个极简确认弹窗。
 *
 * 只用来拦住「一步就把正文覆盖掉」这类不可逆操作（套用模板），
 * 所以不做表单、不支持嵌套，确认按钮保持强调色而不是危险红 —— 它是常规动作，
 * 只是想让你先看一眼。
 */
export function ConfirmDialog({
  open,
  title,
  description,
  bullets,
  compare,
  changes,
  changesMaxHeight = 240,
  confirmLabel = '确定',
  cancelLabel = '取消',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel, open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/35 px-4 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full rounded-2xl border border-[var(--app-border)] bg-white p-5 shadow-xl ${
          changes?.length || compare ? 'max-w-[480px]' : 'max-w-[360px]'
        }`}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-sm font-semibold text-[var(--app-text)]">{title}</h2>
        {description ? (
          <p className="mt-2 text-xs leading-[19px] text-[var(--app-muted)]">{description}</p>
        ) : null}
        {compare ? <CompareView compare={compare} /> : null}
        {bullets?.length ? (
          <ul className="mt-2 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-[18px] text-amber-900">
            {bullets.map((item) => (
              <li key={item} className="flex gap-1.5">
                <span className="shrink-0">·</span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {changes?.length ? (
          <div
            className="app-scroll mt-3 space-y-2 overflow-y-auto pr-0.5"
            style={{ maxHeight: changesMaxHeight }}
          >
            {changes.map((change, index) => {
              if (change.kind === 'rewrite' && change.rewrite) {
                return <RewriteRow key={`rw-${index}`} change={change.rewrite} />
              }
              const label =
                change.kind === 'missing'
                  ? '原文丢失'
                  : change.kind === 'added'
                    ? '新增内容'
                    : '提示'
              return (
                <div
                  key={`${change.kind}-${index}`}
                  className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] leading-[18px] text-amber-900"
                >
                  <span className="mr-1.5 font-medium">{label}</span>
                  <span className="break-words">{change.text}</span>
                </div>
              )
            })}
          </div>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant="primary" size="sm" onClick={onConfirm} autoFocus>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
