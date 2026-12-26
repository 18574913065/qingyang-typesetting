import { useEffect } from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastKind = 'success' | 'error' | 'info' | 'loading'

/** 提示条上的一个动作，例如「撤销」 */
export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastMessage {
  id: number
  kind: ToastKind
  text: string
  action?: ToastAction
  /** 覆盖默认停留时长（毫秒），带动作的提示需要更久 */
  duration?: number
}

const ICONS = {
  success: CheckCircle2,
  error: AlertTriangle,
  info: Info,
  loading: Loader2,
}

const TONES: Record<ToastKind, string> = {
  success: 'text-emerald-600',
  error: 'text-rose-600',
  info: 'text-[var(--app-accent)]',
  loading: 'text-[var(--app-accent)]',
}

export function Toast({
  message,
  onDismiss,
  duration = 2600,
}: {
  message: ToastMessage
  onDismiss: () => void
  duration?: number
}) {
  const stay = message.duration ?? duration

  useEffect(() => {
    if (message.kind === 'loading') return
    const timer = window.setTimeout(onDismiss, stay)
    return () => window.clearTimeout(timer)
  }, [message, stay, onDismiss])

  const Icon = ICONS[message.kind]

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
      <div
        className={cn(
          'pointer-events-auto flex max-w-[92vw] items-center gap-2 rounded-xl border border-[var(--app-border)]',
          'bg-white/95 px-4 py-2.5 text-sm shadow-lg backdrop-blur',
        )}
      >
        <Icon
          size={16}
          className={cn(TONES[message.kind], message.kind === 'loading' && 'animate-spin')}
        />
        <span className="text-[var(--app-text)]">{message.text}</span>
        {message.action ? (
          <button
            type="button"
            // 按下时不让按钮抢焦点：抢焦会触发编辑器失焦重渲染，个别情况下会吃掉这次点击
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              // 动作自身出错也要把提示条收掉，否则用户会以为按钮坏了
              try {
                message.action?.onClick()
              } finally {
                onDismiss()
              }
            }}
            className="ml-1 cursor-pointer rounded-md px-2 py-0.5 text-xs font-medium text-[var(--app-accent)] transition hover:bg-[var(--app-accent-soft)]"
          >
            {message.action.label}
          </button>
        ) : null}
      </div>
    </div>
  )
}
