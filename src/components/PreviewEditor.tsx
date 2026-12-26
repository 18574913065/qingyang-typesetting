import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownLeft, LocateFixed, Trash2, X } from 'lucide-react'
import { bodyOf, hintOfBlock, type Anchor } from '@/lib/blocks'

/** 浮层宽度，定位时要用 */
const WIDTH = 336
const GAP = 12
const MARGIN = 12

export interface AnchorBox {
  top: number
  left: number
  right: number
  bottom: number
}

interface PreviewEditorProps {
  anchor: Anchor
  /** 被点中块的视口坐标，滚动时由上层持续刷新 */
  box: AnchorBox
  /** 编辑区内容在浮层打开后被改过，行号可能已经飘了 */
  stale: boolean
  onClose: () => void
  onSave: (arg: string, body: string) => void
  onReveal: () => void
  /** 删除整块（含该块的源码行区间） */
  onDelete: () => void
}

/**
 * 预览点选后弹出来的字段编辑器。
 *
 * 只做两件事：改参数（`:::` 后面那一截）和改正文（块内那几行）。
 * 不提供「加粗 / 换色」这类富文本按钮 —— 正文本身就是 Markdown，
 * 想加粗直接敲 `**`，这样写回去的还是干净的源码，不会多出一堆内联样式。
 */
export function PreviewEditor({
  anchor,
  box,
  stale,
  onClose,
  onSave,
  onReveal,
  onDelete,
}: PreviewEditorProps) {
  const [arg, setArg] = useState(anchor.arg ?? '')
  const [body, setBody] = useState(() => bodyOf(anchor))
  /** 实测高度：决定浮层放上面还是放下面，估出来的值总有一次会跳 */
  const [cardHeight, setCardHeight] = useState(0)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  const hint = hintOfBlock(anchor.name)
  const lineRange =
    anchor.startLine === anchor.endLine
      ? `第 ${anchor.startLine} 行`
      : `第 ${anchor.startLine}–${anchor.endLine} 行`

  // 换块靠上层用 key 重挂载：新组件直接按新锚点初始化，不需要在 effect 里重置草稿

  // 打开即聚焦，并滚到底部；多行正文从末尾接着写比从开头改更常见
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    area.focus()
    area.selectionStart = area.value.length
    area.selectionEnd = area.value.length
  }, [anchor.id])

  // 高度跟着内容走，超过上限就内部滚动。+2 是给上下各 1px 边框留量，
  // 否则边框会让内容多出 2px、凭空冒出一条滚动条
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    area.style.height = 'auto'
    area.style.height = `${Math.min(area.scrollHeight + 2, 240)}px`
  }, [body])

  // 量真实高度，摆放时才知道放不放得下
  useEffect(() => {
    const el = cardRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setCardHeight(el.offsetHeight))
    observer.observe(el)
    setCardHeight(el.offsetHeight)
    return () => observer.disconnect()
  }, [])

  const pos = useMemo(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const limit = Math.min(vh * 0.62, 430)
    // 还没量到高度时先按中等篇幅估，量到之后立刻纠正
    const need = cardHeight || Math.min(limit, 260)
    const roomRight = vw - MARGIN - (box.right + GAP)
    const roomLeft = box.left - GAP - MARGIN

    let left: number
    let top = box.top

    if (roomRight >= WIDTH) {
      left = box.right + GAP
    } else if (roomLeft >= WIDTH) {
      left = box.left - GAP - WIDTH
    } else {
      // 两侧都塞不下（手机预览就是这种情况）：改到块的上下方，别盖住正在改的内容
      left = Math.min(Math.max(MARGIN, box.left), vw - WIDTH - MARGIN)
      const below = box.bottom + GAP
      top = below + need <= vh - MARGIN ? below : Math.max(MARGIN, box.top - GAP - need)
    }

    // 按实测高度收回视口内，再按剩余空间收紧最小高度，保证不会溢出屏幕
    if (top + need > vh - MARGIN) top = Math.max(MARGIN, vh - MARGIN - need)
    const maxHeight = Math.min(limit, Math.max(200, vh - MARGIN - top))

    return { top, left, maxHeight }
  }, [box.top, box.left, box.right, box.bottom, cardHeight])

  const commit = () => {
    if (stale) return
    onSave(arg, body)
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      commit()
    }
  }

  return (
    <div
      ref={cardRef}
      data-preview-editor=""
      className="fixed z-40 flex flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-white shadow-[0_12px_40px_rgba(15,23,42,0.18)]"
      style={{ top: pos.top, left: pos.left, width: WIDTH, maxHeight: pos.maxHeight }}
      onKeyDown={handleKeyDown}
      // 点浮层内部不应触发预览的「点外面关闭」
      onClick={(event) => event.stopPropagation()}
      role="dialog"
      aria-label={`编辑 ${anchor.label}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--app-border)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 rounded bg-[var(--app-accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--app-accent)]">
            {anchor.label}
          </span>
          <span className="truncate text-[11px] text-[var(--app-muted)]">{lineRange}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="关闭（Esc）"
          aria-label="关闭"
          className="shrink-0 cursor-pointer rounded p-1 text-[var(--app-muted)] transition hover:bg-[var(--app-bg)] hover:text-[var(--app-text)]"
        >
          <X size={14} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5">
        {anchor.argEditable ? (
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-[var(--app-muted)]">
              参数
            </span>
            <input
              value={arg}
              onChange={(event) => setArg(event.target.value)}
              placeholder="留空则用默认值"
              className="w-full rounded-md border border-[var(--app-border)] bg-white px-2 py-1.5 font-mono text-[12px] text-[var(--app-text)] outline-none transition focus:border-[var(--app-accent)]"
            />
          </label>
        ) : null}

        <label className="block">
          <span className="mb-1 block text-[11px] font-medium text-[var(--app-muted)]">
            {anchor.kind === 'block' ? '正文' : '原文'}
          </span>
          <textarea
            ref={areaRef}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            spellCheck={false}
            className="w-full resize-none rounded-md border border-[var(--app-border)] bg-white px-2 py-1.5 text-[12.5px] leading-relaxed text-[var(--app-text)] outline-none transition focus:border-[var(--app-accent)]"
            style={{ minHeight: 64 }}
          />
        </label>

        <p className="text-[11px] leading-relaxed text-[var(--app-muted)]">
          {hint ?? '支持 Markdown，直接敲 **加粗** 之类的标记即可'}
        </p>

        {stale ? (
          <p className="rounded-md bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-700">
            编辑区内容已经变了，这里的行号可能对不上。请关掉后重新点选这一块。
          </p>
        ) : null}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--app-border)] px-3 py-2">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onReveal}
            className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-[11.5px] text-[var(--app-muted)] transition hover:bg-[var(--app-bg)] hover:text-[var(--app-text)]"
          >
            <LocateFixed size={13} />
            定位到源码
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={stale}
            title="删除整块（可用 Ctrl+Z / ⌘Z 撤销）"
            aria-label="删除整块"
            className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-[11.5px] text-rose-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 size={13} />
            删除
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md px-2.5 py-1 text-[12px] text-[var(--app-muted)] transition hover:bg-[var(--app-bg)]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={commit}
            disabled={stale}
            title="保存（⌘/Ctrl + Enter）"
            className="flex cursor-pointer items-center gap-1 rounded-md bg-[var(--app-accent)] px-2.5 py-1 text-[12px] font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CornerDownLeft size={12} />
            保存
          </button>
        </div>
      </footer>
    </div>
  )
}
