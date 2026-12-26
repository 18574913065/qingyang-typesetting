import type { TemplateSkin } from './types'

export type { TemplateSkin } from './types'

/**
 * 模板皮肤注册表。
 *
 * 与 kit 分开存放：kit 是「版式」，会出现在主题面板；皮肤只服务整篇模板，
 * 不进入版式选择列表，避免两套概念在 UI 上打架。
 */
const loaders = import.meta.glob<TemplateSkin>('./skins/*.json', { import: 'default' })

export const SKIN_IDS = [
  'golden-bulletin',
  'reading-club',
  'orange-cards',
  'campus-sports',
  'ink-chinese',
  'blue-hire',
] as const

export type SkinId = (typeof SKIN_IDS)[number]

export const SKIN_NAMES: Record<SkinId, string> = {
  'golden-bulletin': '横幅金红',
  'reading-club': '极简书卷',
  'orange-cards': '暖橘便签',
  'campus-sports': '彩条蓝块',
  'ink-chinese': '纸墨朱印',
  'blue-hire': '深蓝块面',
}

const cache = new Map<string, TemplateSkin>()
const pending = new Map<string, Promise<TemplateSkin>>()

export function isSkinId(value: string | undefined): value is SkinId {
  return Boolean(value && (SKIN_IDS as readonly string[]).includes(value))
}

export function getSkin(id: string | undefined): TemplateSkin | undefined {
  return id ? cache.get(id) : undefined
}

export function loadSkin(id: string): Promise<TemplateSkin> {
  const hit = cache.get(id)
  if (hit) return Promise.resolve(hit)
  const running = pending.get(id)
  if (running) return running

  const loader = loaders[`./skins/${id}.json`]
  if (!loader) return Promise.reject(new Error(`未知皮肤：${id}`))

  const task = loader()
    .then((skin) => {
      cache.set(id, skin)
      pending.delete(id)
      return skin
    })
    .catch((error) => {
      pending.delete(id)
      throw error
    })
  pending.set(id, task)
  return task
}
