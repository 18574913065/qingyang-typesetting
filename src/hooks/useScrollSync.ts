import { useCallback, useRef, type UIEvent } from 'react'

type ScrollRole = 'editor' | 'preview'

function isScrollRole(value: string | undefined): value is ScrollRole {
  return value === 'editor' || value === 'preview'
}

/**
 * 按滚动比例同步编辑区与预览区，形成左右联动。
 * 通过记录目标滚动位置，忽略由同步本身触发的滚动事件，避免来回抖动。
 */
export function useScrollSync(enabled: boolean) {
  const expectedTop = useRef(new WeakMap<HTMLElement, number>())

  return useCallback(
    (event: UIEvent<HTMLElement>) => {
      if (!enabled) return

      const from = event.currentTarget
      const role = from.dataset.scrollRole
      if (!isScrollRole(role)) return

      const expected = expectedTop.current.get(from)
      if (expected !== undefined) {
        expectedTop.current.delete(from)
        if (Math.abs(from.scrollTop - expected) <= 2) return
      }

      const fromMax = from.scrollHeight - from.clientHeight
      if (fromMax <= 0) return
      const ratio = Math.min(1, Math.max(0, from.scrollTop / fromMax))

      const targetRole: ScrollRole = role === 'editor' ? 'preview' : 'editor'
      const targets = document.querySelectorAll<HTMLElement>(
        `[data-scroll-role="${targetRole}"]`,
      )

      targets.forEach((target) => {
        const targetMax = target.scrollHeight - target.clientHeight
        if (targetMax <= 0) return
        const top = Math.round(ratio * targetMax)
        if (Math.abs(target.scrollTop - top) <= 1) return
        expectedTop.current.set(target, top)
        target.scrollTop = top
      })
    },
    [enabled],
  )
}
