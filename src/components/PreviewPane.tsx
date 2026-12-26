import { useCallback, useEffect, useRef, useState, type MouseEvent, type UIEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUp,
  BatteryFull,
  Heart,
  MessageSquare,
  Share2,
  Signal,
  Square,
  ThumbsUp,
  Wifi,
} from 'lucide-react'
import type { Theme } from '@/lib/themes'
import type { StoredImage } from '@/lib/images'
import type { Anchor } from '@/lib/blocks'
import { EMPTY_HINT } from '@/lib/samples'
import { ImageSlotPicker } from './ImageSlotPicker'
import { PreviewEditor, type AnchorBox } from './PreviewEditor'

interface PreviewPaneProps {
  html: string
  theme: Theme
  /** 手机 / 宽屏预览，由工作条的溢出菜单控制 */
  wide: boolean
  onScroll?: (event: UIEvent<HTMLDivElement>) => void
  /** 点选回写用的锚点表，为空时预览退化成纯展示 */
  anchors: Anchor[]
  /** 浮层点保存：把改动写成行级替换 */
  onWriteBack: (anchor: Anchor, arg: string, body: string) => void
  /** 浮层点「定位到源码」：在编辑器里选中这几行 */
  onReveal: (anchor: Anchor) => void
  /** 图片库，图片占位块的选图浮层用 */
  images: StoredImage[]
  /** 选中已有图片：把占位换成这张 */
  onPickSlotImage: (anchor: Anchor, slotId: string, imageId: string) => void
  /** 上传新图后同样替换进去 */
  onUploadSlotImage: (anchor: Anchor, slotId: string, file: File) => void
  /** 上传处理中 */
  imageBusy: boolean
  /** 点到版式自动生成的封面/目录等装饰块：给出说明，而不是假装可编辑 */
  onDecorClick?: (message: string) => void
  /** 删除整块（块编辑浮层里的「删除」按钮） */
  onDeleteBlock: (anchor: Anchor) => void
}

const SEG_ATTR = 'data-wx-seg'
const SLOT_ATTR = 'data-wx-slot'

/** 两个锚点除 id 外是否完全一致，用来判断浮层打开期间源文有没有动过 */
function sameAnchor(a: Anchor, b: Anchor): boolean {
  return (
    a.startLine === b.startLine &&
    a.endLine === b.endLine &&
    a.arg === b.arg &&
    a.body === b.body &&
    a.text === b.text
  )
}

function toBox(rect: DOMRect): AnchorBox {
  return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom }
}

/**
 * 预览区。
 *
 * 没有标题栏：视图切换与预览宽度都在上方 `WorkspaceBar`，
 * 这里整块高度都留给文章本身。
 *
 * 开启点选后，每个顶层块在渲染时都带了 `data-wx-seg`，点一下就弹出
 * 字段浮层；浮层里保存走的是「按行替换源码」，不改 Markdown 单一数据源。
 */
export function PreviewPane({
  html,
  theme,
  wide,
  onScroll,
  anchors,
  onWriteBack,
  onReveal,
  images,
  onPickSlotImage,
  onUploadSlotImage,
  imageBusy,
  onDecorClick,
  onDeleteBlock,
}: PreviewPaneProps) {
  const [showTop, setShowTop] = useState(false)
  /**
   * 当前点中的块。
   *
   * box 和锚点存在同一份状态里：位置永远跟着被点中的块走，
   * 不用再单独维护一个「浮动框坐标」，也就不会出现上一块的坐标闪一下的情况。
   */
  const [picked, setPicked] = useState<{
    id: string
    snapshot: Anchor
    box: AnchorBox
  } | null>(null)
  /**
   * 当前点中的图片占位。
   *
   * 和块点选是互斥的：点占位块只弹选图浮层，不会再叠一个字段编辑器。
   */
  const [slot, setSlot] = useState<{
    slotId: string
    snapshot: Anchor
    box: AnchorBox
  } | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const pickedId = picked?.id ?? null
  const slotKey = slot ? `${slot.slotId}@${slot.snapshot.id}` : null

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    setShowTop(event.currentTarget.scrollTop > 240)
    onScroll?.(event)
  }

  const current = picked ? anchors.find((anchor) => anchor.id === picked.id) : undefined
  const stale = Boolean(picked && (!current || !sameAnchor(current, picked.snapshot)))

  const slotCurrent = slot ? anchors.find((anchor) => anchor.id === slot.snapshot.id) : undefined
  const slotStale = Boolean(slot && (!slotCurrent || !sameAnchor(slotCurrent, slot.snapshot)))

  /** 重新量被点中块的视口位置；节点不见了就把浮层收掉 */
  const measure = useCallback(() => {
    const canvas = canvasRef.current
    setPicked((prev) => {
      if (!prev) return prev
      const host = canvas?.querySelector<HTMLElement>(`[${SEG_ATTR}="${prev.id}"]`)
      if (!host) return null
      const box = toBox(host.getBoundingClientRect())
      if (
        box.top === prev.box.top &&
        box.left === prev.box.left &&
        box.right === prev.box.right &&
        box.bottom === prev.box.bottom
      ) {
        return prev
      }
      return { ...prev, box }
    })
  }, [])

  /** 占位块会被替换成图片（节点变了），所以定位时按「块 + 占位 id」两级查找 */
  const measureSlot = useCallback(() => {
    const canvas = canvasRef.current
    setSlot((prev) => {
      if (!prev) return prev
      const host = canvas?.querySelector<HTMLElement>(`[${SEG_ATTR}="${prev.snapshot.id}"]`)
      const el =
        host?.querySelector<HTMLElement>(`[${SLOT_ATTR}="${prev.slotId}"]`) ??
        canvas?.querySelector<HTMLElement>(`[${SLOT_ATTR}="${prev.slotId}"]`)
      if (!el) return null
      const box = toBox(el.getBoundingClientRect())
      if (
        box.top === prev.box.top &&
        box.left === prev.box.left &&
        box.right === prev.box.right &&
        box.bottom === prev.box.bottom
      ) {
        return prev
      }
      return { ...prev, box }
    })
  }, [])

  // 打开浮层：加高亮，并跟随预览滚动 / 窗口缩放重新定位
  useEffect(() => {
    if (!pickedId) return
    const canvas = canvasRef.current
    const host = canvas?.querySelector<HTMLElement>(`[${SEG_ATTR}="${pickedId}"]`)
    host?.classList.add('is-picked')

    const scroller = canvas?.closest('[data-scroll-role="preview"]')
    scroller?.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      host?.classList.remove('is-picked')
      scroller?.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [pickedId, html, measure])

  // 选图浮层同理：跟随滚动重定位，块消失（比如图片已经换好）就自动收起
  useEffect(() => {
    if (!slotKey) return
    const canvas = canvasRef.current
    const scroller = canvas?.closest('[data-scroll-role="preview"]')
    scroller?.addEventListener('scroll', measureSlot, { passive: true })
    window.addEventListener('resize', measureSlot)
    return () => {
      scroller?.removeEventListener('scroll', measureSlot)
      window.removeEventListener('resize', measureSlot)
    }
  }, [slotKey, html, measureSlot])

  // 源文在浮层打开期间被改过，行号可能飘了：不再渲染浮层，也不许再拿旧行号去替换
  const activeSlot = slot && !slotStale ? slot : null

  const handleKeyDown = useCallback((event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape') return
    setSlot(null)
    setPicked(null)
  }, [])

  useEffect(() => {
    if (!slot) return
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [slot, handleKeyDown])

  /** 点空白处收起；点其他块直接换成那一块；点占位块弹选图浮层 */
  const handleCanvasClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!anchors.length) return
    const target = event.target as HTMLElement | null
    if (!target) return
    // 链接保持原行为，别被点选吃掉
    if (target.closest('a')) return
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed && (selection.toString() ?? '').trim()) return

    // 版式自动生成的封面/目录：没有源码行，明确告诉用户去哪改，而不是点了没反应
    const decorEl = target.closest<HTMLElement>('[data-wx-decor]')
    if (decorEl && onDecorClick) {
      event.stopPropagation()
      setPicked(null)
      onDecorClick(decorEl.getAttribute('data-wx-decor') ?? '这是版式自动生成的装饰内容，请在源码区修改。')
      return
    }

    // 占位块优先：它在某个块内部，先拦下来，否则会连带弹出块编辑器
    const slotEl = target.closest<HTMLElement>(`[${SLOT_ATTR}]`)
    if (slotEl) {
      const slotId = slotEl.getAttribute(SLOT_ATTR)
      const anchorId = slotEl.closest<HTMLElement>(`[${SEG_ATTR}]`)?.getAttribute(SEG_ATTR)
      const anchor = anchors.find((item) => item.id === anchorId)
      if (slotId && anchor) {
        event.stopPropagation()
        setPicked(null)
        setSlot({ slotId, snapshot: anchor, box: toBox(slotEl.getBoundingClientRect()) })
        return
      }
    }

    // kit 版式的组件块：拼装后的 HTML 与源码行号对不上，
    // 点一下只做「跳转定位」，不弹就地编辑浮层（否则会把改写写到错误的行）
    const jumpEl = target.closest<HTMLElement>('[data-wx-jump]')
    if (jumpEl) {
      const line = Number(jumpEl.getAttribute('data-wx-jump'))
      const jumpAnchor: Anchor = {
        id: `jump-${line}`,
        kind: 'block',
        label: '组件',
        startLine: line,
        endLine: line,
      }
      event.stopPropagation()
      setPicked(null)
      onReveal(jumpAnchor)
      return
    }

    const host = target.closest<HTMLElement>(`[${SEG_ATTR}]`)
    if (!host) {
      setPicked(null)
      return
    }
    const id = host.getAttribute(SEG_ATTR)
    const anchor = anchors.find((item) => item.id === id)
    if (!anchor) return

    event.stopPropagation()
    setSlot(null)
    setPicked({
      id: anchor.id,
      snapshot: anchor,
      // 点下去就带着坐标进来，浮层第一帧就落在正确位置
      box: toBox(host.getBoundingClientRect()),
    })
  }

  // 点到浮层和预览以外的地方（工具栏、编辑区）也收起，避免浮层挂着不走
  useEffect(() => {
    if (!picked && !slot) return
    const handleDown = (event: globalThis.MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (target.closest('[data-preview-editor]')) return
      if (canvasRef.current?.contains(target)) return
      setPicked(null)
      setSlot(null)
    }
    document.addEventListener('mousedown', handleDown)
    return () => document.removeEventListener('mousedown', handleDown)
  }, [picked, slot])

  const canvas = (extra: string) => (
    <div
      ref={canvasRef}
      className={`preview-canvas ${anchors.length ? 'is-pickable' : ''} ${extra}`}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={handleCanvasClick}
    />
  )

  const floating =
    picked && current
      ? createPortal(
          <PreviewEditor
            key={picked.id}
            anchor={current}
            box={picked.box}
            stale={stale}
            onClose={() => setPicked(null)}
            onSave={(arg, body) => {
              onWriteBack(current, arg, body)
              setPicked(null)
            }}
            onReveal={() => {
              onReveal(current)
              setPicked(null)
            }}
            onDelete={() => {
              onDeleteBlock(current)
              setPicked(null)
            }}
          />,
          document.body,
        )
      : null

  const slotPicker =
    activeSlot && slotCurrent
      ? createPortal(
          <ImageSlotPicker
            key={slotKey ?? ''}
            box={activeSlot.box}
            images={images}
            busy={imageBusy}
            onClose={() => setSlot(null)}
            onPick={(imageId) => {
              onPickSlotImage(slotCurrent, activeSlot.slotId, imageId)
              setSlot(null)
            }}
            onUpload={(file) => {
              // 先不收起：上传 + 落盘要几百毫秒，浮层留着能看到「处理中」
              onUploadSlotImage(slotCurrent, activeSlot.slotId, file)
            }}
          />,
          document.body,
        )
      : null

  return (
    <>
      <section className="flex h-full min-h-0 flex-col bg-[#eef1f7]">
        <div className="relative min-h-0 flex-1">
          {wide ? (
            <div className="relative h-full">
              <div
                className="app-scroll h-full overflow-y-auto px-3 py-4 sm:px-6 sm:py-6"
                data-scroll-role="preview"
                onScroll={handleScroll}
              >
                {html ? (
                  <div
                    className="mx-auto w-full max-w-[760px] rounded-2xl shadow-[0_6px_28px_rgba(15,23,42,0.10)] transition-all"
                    style={{ backgroundColor: theme.surface }}
                  >
                    <div className="px-4 py-5 sm:px-5 sm:py-6">{canvas('')}</div>
                  </div>
                ) : (
                  <EmptyHint />
                )}
              </div>
              {showTop ? <BackToTop className="right-6 bottom-6" /> : null}
            </div>
          ) : (
            <div className="flex h-full min-h-0 justify-center px-3 py-4 sm:px-6 sm:py-5">
              <div
                className="phone-frame relative flex min-h-0 w-full max-w-[400px] flex-col overflow-hidden bg-white md:w-[392px] md:max-w-none"
                style={{ backgroundColor: theme.surface }}
              >
                <div className="phone-island hidden md:block" />
                <div className="hidden h-11 shrink-0 items-center justify-between bg-white px-7 pt-1 text-slate-900 md:flex">
                  <span className="text-[13px] font-semibold">9:41</span>
                  <span className="flex items-center gap-1.5">
                    <Signal size={13} />
                    <Wifi size={13} />
                    <BatteryFull size={16} />
                  </span>
                </div>
                <div className="relative hidden h-11 shrink-0 items-center justify-center border-b border-black/5 bg-white text-slate-900 md:flex">
                  <span className="text-[15px] font-medium">清样</span>
                  <span className="absolute right-4 flex items-center gap-[3.5px] text-[#1f1f1f]">
                    <span className="h-[4px] w-[4px] rounded-full bg-current" />
                    <span className="h-[4px] w-[4px] rounded-full bg-current" />
                    <span className="h-[4px] w-[4px] rounded-full bg-current" />
                  </span>
                </div>
                <div
                  className="app-scroll min-h-0 flex-1 overflow-y-auto"
                  data-scroll-role="preview"
                  onScroll={handleScroll}
                >
                  {html ? (
                    <div className="px-4 py-5 sm:px-5 sm:py-6">{canvas('')}</div>
                  ) : (
                    <EmptyHint />
                  )}
                </div>
                <div className="hidden h-14 shrink-0 items-center justify-around border-t border-black/5 bg-white px-2 text-slate-600 md:flex">
                  {[
                    { icon: ThumbsUp, label: '赞' },
                    { icon: Heart, label: '在看' },
                    { icon: Share2, label: '分享' },
                    { icon: MessageSquare, label: '留言' },
                  ].map(({ icon: Icon, label }) => (
                    <span key={label} className="flex flex-col items-center gap-0.5">
                      <Icon size={17} />
                      <span className="text-[10px] leading-none">{label}</span>
                    </span>
                  ))}
                </div>
                {showTop ? <BackToTop className="right-3 bottom-16" /> : null}
              </div>
            </div>
          )}
        </div>
      </section>
      {floating}
      {slotPicker}
    </>
  )
}

function BackToTop({ className }: { className: string }) {
  return (
    <button
      type="button"
      title="一键回到顶部"
      aria-label="回到顶部"
      onClick={(event) => {
        const container = event.currentTarget.parentElement?.querySelector(
          '[data-scroll-role="preview"]',
        ) as HTMLDivElement | null
        container?.scrollTo({ top: 0 })
        document.querySelectorAll<HTMLElement>('[data-scroll-role="editor"]').forEach((el) => {
          el.scrollTo({ top: 0 })
        })
      }}
      className={`absolute z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white text-[var(--app-accent)] shadow-md ring-1 ring-black/5 transition hover:bg-[var(--app-accent-soft)] ${className}`}
    >
      <ArrowUp size={16} />
    </button>
  )
}

function EmptyHint() {
  return (
    <div className="mx-auto mt-16 max-w-xs px-4 text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-300 shadow-sm">
        <Square size={20} />
      </div>
      <p className="text-sm text-[var(--app-muted)]">{EMPTY_HINT}</p>
    </div>
  )
}
