import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface TourStep {
  /** 要高亮的元素选择器（桌面端锚点） */
  target: string
  /** 气泡标题 */
  title: string
  /** 气泡说明 */
  body: string
  /** 气泡优先朝向，空间不足时自动翻转 */
  placement?: 'top' | 'bottom' | 'left' | 'right'
}

interface OnboardingTourProps {
  open: boolean
  steps: TourStep[]
  onFinish: () => void
  onSkip: () => void
}

interface Rect {
  top: number
  left: number
  width: number
  height: number
}

interface BubblePos {
  top: number
  left: number
  placement: 'top' | 'bottom' | 'left' | 'right'
}

const PAD = 8 // 高亮框在原元素外扩的像素
const GAP = 14 // 气泡与高亮框的间距
const EDGE = 12 // 气泡距视口边缘的最小距离
const BUBBLE_W = 300

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

/**
 * 自研分步引导：遮罩挖洞高亮 + 气泡定位 + 上一步/下一步 + 跳过/完成。
 * 零新增依赖，视觉全部走 --app-* 主题变量；仅由 App 在桌面端挂载。
 */
export function OnboardingTour({ open, steps, onFinish, onSkip }: OnboardingTourProps) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [bubbleHeight, setBubbleHeight] = useState(170)
  const bubbleRef = useRef<HTMLDivElement>(null)

  const step = steps[index]
  const isLast = index === steps.length - 1

  // 目标元素测量：step 变化、窗口 resize、面板滚动时重算
  const measure = useCallback(() => {
    if (!open || !step) return
    const el = document.querySelector<HTMLElement>(step.target)
    if (!el) {
      setRect(null)
      return
    }
    const r = el.getBoundingClientRect()
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height })
  }, [open, step])

  useLayoutEffect(() => {
    if (!open) return
    // 延后到下一帧测量，等布局稳定，也避免 effect 内同步 setState
    const raf = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, measure, index])

  // 气泡实际高度测量（文案长短不一），用于上下朝向时的定位
  useLayoutEffect(() => {
    if (!open || !bubbleRef.current) return
    const el = bubbleRef.current
    const raf = requestAnimationFrame(() => setBubbleHeight(el.offsetHeight))
    return () => cancelAnimationFrame(raf)
  }, [open, index])

  // 气泡定位：优先用 step 指定朝向，空间不够就按 下→上→右→左 自动翻转
  const bubble = useMemo<BubblePos | null>(() => {
    if (!open || !rect) return null
    const vw = window.innerWidth
    const vh = window.innerHeight
    const bx = rect.left + rect.width / 2 - BUBBLE_W / 2
    const by = rect.top + rect.height / 2 - bubbleHeight / 2
    const below = rect.top + rect.height + GAP
    const above = rect.top - bubbleHeight - GAP
    const right = rect.left + rect.width + GAP
    const left = rect.left - BUBBLE_W - GAP

    const fits = {
      bottom: below + bubbleHeight + EDGE <= vh,
      top: above >= EDGE,
      right: right + BUBBLE_W + EDGE <= vw,
      left: left >= EDGE,
    }
    const preferred = step?.placement ?? 'bottom'
    const order: Array<'bottom' | 'top' | 'right' | 'left'> =
      preferred === 'right' || preferred === 'left'
        ? [preferred, 'right', 'left', 'bottom', 'top']
        : [preferred === 'top' ? 'top' : 'bottom', 'top', 'right', 'left']
    const placement = (order.find((p) => fits[p]) ?? 'bottom') as BubblePos['placement']

    if (placement === 'bottom')
      return { placement, top: below, left: clamp(bx, EDGE, Math.max(EDGE, vw - BUBBLE_W - EDGE)) }
    if (placement === 'top')
      return { placement, top: Math.max(EDGE, above), left: clamp(bx, EDGE, Math.max(EDGE, vw - BUBBLE_W - EDGE)) }
    if (placement === 'right')
      return { placement, left: right, top: clamp(by, EDGE, Math.max(EDGE, vh - bubbleHeight - EDGE)) }
    return { placement, left: Math.max(EDGE, left), top: clamp(by, EDGE, Math.max(EDGE, vh - bubbleHeight - EDGE)) }
  }, [open, rect, bubbleHeight, step])

  const goNext = useCallback(() => {
    if (isLast) onFinish()
    else setIndex((i) => i + 1)
  }, [isLast, onFinish])

  const goPrev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  // 键盘：← → 翻页，Esc 跳过
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        goNext()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goPrev()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        onSkip()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, goNext, goPrev, onSkip])

  if (!open || !step) return null

  return (
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label="新手引导">
      {/* 找不到锚点时兜底：整屏压暗，气泡居中显示 */}
      {!rect ? <div className="absolute inset-0 bg-slate-950/50" aria-hidden /> : null}

      {/* 挖洞高亮：用巨大 box-shadow 把高亮框以外压暗，高亮框本身透明 */}
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-xl border-2 border-[var(--app-accent)] transition-all duration-200 ease-out"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.5), 0 0 0 4px rgba(255,255,255,0.65)',
          }}
          aria-hidden
        />
      ) : null}

      {/* 气泡卡片 */}
      <div
        ref={bubbleRef}
        className="absolute w-[300px] rounded-2xl border border-[var(--app-border)] bg-white p-4 text-left shadow-2xl shadow-slate-900/25"
        style={
          bubble
            ? { top: bubble.top, left: bubble.left }
            : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
        }
      >
        {/* 步骤指示 + 关闭 */}
        <div className="mb-2.5 flex items-center justify-between">
          <span className="rounded-full bg-[var(--app-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--app-accent)]">
            第 {index + 1} / {steps.length} 步
          </span>
          <button
            type="button"
            onClick={onSkip}
            aria-label="跳过引导"
            title="跳过引导"
            className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-[var(--app-text)]"
          >
            <X size={15} />
          </button>
        </div>

        <h3 className="text-[14px] font-semibold text-[var(--app-text)]">{step.title}</h3>
        <p className="mt-1.5 text-[12px] leading-5 text-[var(--app-muted)]">{step.body}</p>

        {/* 底部操作区 */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={goPrev}
            disabled={index === 0}
            aria-label="上一步"
          >
            <ArrowLeft size={14} />
            上一步
          </Button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onSkip}
              className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-slate-400 transition hover:bg-slate-100 hover:text-[var(--app-text)]"
            >
              跳过
            </button>
            <Button size="sm" onClick={goNext} aria-label={isLast ? '完成引导' : '下一步'}>
              {isLast ? (
                <>
                  <Check size={14} />
                  完成
                </>
              ) : (
                <>
                  下一步
                  <ArrowRight size={14} />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* 步骤圆点 */}
      <div className="pointer-events-none absolute bottom-5 left-1/2 flex -translate-x-1/2 gap-1.5">
        {steps.map((_, i) => (
          <span
            key={i}
            className={cn(
              'h-1.5 rounded-full transition-all',
              i === index ? 'w-5 bg-[var(--app-accent)]' : 'w-1.5 bg-slate-300',
            )}
          />
        ))}
      </div>
    </div>
  )
}
