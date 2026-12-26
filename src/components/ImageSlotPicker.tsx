import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import type { StoredImage } from '@/lib/images'
import type { AnchorBox } from './PreviewEditor'

const WIDTH = 312
const GAP = 10
const MARGIN = 12

interface ImageSlotPickerProps {
  /** 被点中的占位块视口坐标，滚动时由上层刷新 */
  box: AnchorBox
  /** 图片库里已有的图，按新到旧 */
  images: StoredImage[]
  /** 正在保存上传的图 */
  busy: boolean
  onClose: () => void
  onPick: (imageId: string) => void
  onUpload: (file: File) => void
}

/**
 * 图片占位块的选图浮层。
 *
 * 只做一件事：选一张已有图或上传一张新图，然后把源文里的
 * `wx-img:slot-xxx` 换成 `wx-img:<图片id>`。真图和占位块的区别只是 id 不同，
 * 所以「替换」在源码里就是一次普通的字符串替换，Markdown 依然是唯一真相。
 */
export function ImageSlotPicker({
  box,
  images,
  busy,
  onClose,
  onPick,
  onUpload,
}: ImageSlotPickerProps) {
  const [cardHeight, setCardHeight] = useState(0)
  const cardRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // 新图排前面：刚上传的那张下次还能一眼点到
  const sorted = useMemo(
    () => [...images].sort((a, b) => b.createdAt - a.createdAt),
    [images],
  )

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
    const limit = Math.min(vh * 0.6, 420)
    const need = cardHeight || Math.min(limit, 300)
    const roomRight = vw - MARGIN - (box.right + GAP)
    const roomLeft = box.left - GAP - MARGIN

    let left: number
    let top = box.top

    if (roomRight >= WIDTH) {
      left = box.right + GAP
    } else if (roomLeft >= WIDTH) {
      left = box.left - GAP - WIDTH
    } else {
      // 两侧都塞不下（手机预览就是这样）：改到占位块下方，别盖住刚点的那块
      left = Math.min(Math.max(MARGIN, box.left), vw - WIDTH - MARGIN)
      const below = box.bottom + GAP
      top = below + need <= vh - MARGIN ? below : Math.max(MARGIN, box.top - GAP - need)
    }

    if (top + need > vh - MARGIN) top = Math.max(MARGIN, vh - MARGIN - need)
    const maxHeight = Math.min(limit, Math.max(180, vh - MARGIN - top))

    return { top, left, maxHeight }
  }, [box.top, box.left, box.right, box.bottom, cardHeight])

  return (
    <div
      ref={cardRef}
      data-preview-editor=""
      className="fixed z-40 flex flex-col overflow-hidden rounded-xl border border-[var(--app-border)] bg-white shadow-[0_12px_40px_rgba(15,23,42,0.18)]"
      style={{ top: pos.top, left: pos.left, width: WIDTH, maxHeight: pos.maxHeight }}
      onClick={(event) => event.stopPropagation()}
      role="dialog"
      aria-label="替换图片"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--app-border)] px-3 py-2">
        <span className="text-[12px] font-medium text-[var(--app-text)]">替换这张图片</span>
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

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        {sorted.length ? (
          <div className="grid grid-cols-3 gap-2">
            {sorted.map((image) => (
              <button
                key={image.id}
                type="button"
                onClick={() => onPick(image.id)}
                disabled={busy}
                title={image.name}
                className="group relative cursor-pointer overflow-hidden rounded-md border border-[var(--app-border)] bg-[var(--app-bg)] transition hover:border-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <img
                  src={image.remoteUrl || image.dataUrl}
                  alt={image.name}
                  className="block aspect-[4/3] w-full object-cover"
                />
              </button>
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-[11.5px] leading-relaxed text-[var(--app-muted)]">
            图片库还是空的。
            <br />
            上传一张，就替换到这个位置。
          </p>
        )}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--app-border)] px-3 py-2">
        <span className="text-[11px] text-[var(--app-muted)]">
          {sorted.length ? `共 ${sorted.length} 张` : '支持拖入或选择本地图片'}
        </span>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="flex cursor-pointer items-center gap-1 rounded-md bg-[var(--app-accent)] px-2.5 py-1 text-[12px] font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <Loader2 size={12} className="animate-spin" /> : <ImagePlus size={12} />}
          {busy ? '处理中…' : '上传新图'}
        </button>
      </footer>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onUpload(file)
        }}
      />
    </div>
  )
}
