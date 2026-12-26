import type { KitTheme } from './types'

export type { KitComponent, KitMap, KitRenderOptions, KitSlot, KitTheme } from './types'
export { renderKitArticle } from './render'

/** vite 的 glob 懒加载：标准版式不加载任何 kit JSON */
const loaders = import.meta.glob<KitTheme>('./themes/*.json', { import: 'default' })

export const KIT_IDS = [
  'wechat-clean',
  'github-docs',
  'moyu-green',
  'red-white',
  'graphite-minimal',
  'zen-whitespace',
  'moyu-ticket',
  'olive-journal',
] as const

export type KitId = (typeof KIT_IDS)[number]

export const KIT_NAMES: Record<KitId, string> = {
  'wechat-clean': '微信极简',
  'github-docs': '技术文档',
  'moyu-green': '摸鱼绿',
  'red-white': '红白',
  'graphite-minimal': '石墨极简',
  'zen-whitespace': '留白禅意',
  'moyu-ticket': '摸鱼票据',
  'olive-journal': '橄榄手记',
}

/** 版式选择卡的预览元数据（取自各主题库代表色，纯展示、不参与渲染） */
export interface KitPreview {
  accent: string
  surface: string
  label: string
  variant: 'magazine' | 'press' | 'minimal' | 'zen' | 'ticket' | 'journal'
}

export const KIT_PREVIEWS: Record<KitId, KitPreview> = {
  'wechat-clean': { accent: '#07C160', surface: '#FFFFFF', label: '开源极简', variant: 'minimal' },
  'github-docs': { accent: '#0969DA', surface: '#F6F8FA', label: '文档规范', variant: 'minimal' },
  'moyu-green': { accent: '#059669', surface: '#ECFDF5', label: '杂志封面', variant: 'magazine' },
  'red-white': { accent: '#DC2626', surface: '#FEF2F2', label: '报刊红白', variant: 'press' },
  'graphite-minimal': { accent: '#52525B', surface: '#FAFAFA', label: '极简灰阶', variant: 'minimal' },
  'zen-whitespace': { accent: '#4A5D52', surface: '#FFFFFF', label: '大留白', variant: 'zen' },
  'moyu-ticket': { accent: '#059669', surface: '#fffef8', label: '票根撕线', variant: 'ticket' },
  'olive-journal': { accent: '#1e1f23', surface: '#fdfdf8', label: '手记质感', variant: 'journal' },
}

/**
 * 版式适用场景（给 AI 选版式用）。
 *
 * 与 gzh-design-skill theme-index 的「适用场景」列同源——kit 本就是从那六套
 * 主题组件库转出来的，气质定位照搬，模型选起来与技能原版一致。
 */
const KIT_HINTS: Record<KitId, string> = {
  'wechat-clean': '开源极简骨架，干净通用，任何题材都稳',
  'github-docs': '技术文档骨架，步骤与代码感强，适合教程、说明文',
  'moyu-green': '杂志封面骨架，卡片丰富、信息密度高，适合教程、测评、清单、工具盘点',
  'red-white': '报刊红白骨架，编辑部气质，适合深度分析、观点、力量感话题',
  'graphite-minimal': '极简灰阶骨架，克制理性，适合设计、科技评论、专业观点',
  'zen-whitespace': '大留白骨架，呼吸感强，适合随笔、禅意、深度散文',
  'moyu-ticket': '票根撕线骨架，票据视觉隐喻，适合测评、工具对比、创意盘点',
  'olive-journal': '手记质感骨架，内刊风格，适合案例复盘、深度评测、系统性说明',
}

/** 版式目录文本，供 AI 输出协议使用（id（版式名）：适用场景） */
export function buildKitCatalog(): string {
  return KIT_IDS.map((id) => `${id}（${KIT_NAMES[id]}）：${KIT_HINTS[id]}`).join('\n')
}

const cache = new Map<string, KitTheme>()
const pending = new Map<string, Promise<KitTheme>>()

export function isKitId(value: string | undefined): value is KitId {
  return Boolean(value && (KIT_IDS as readonly string[]).includes(value))
}

/** 同步取已加载的 kit；未加载返回 undefined（渲染层据此退回骨架屏） */
export function getKit(id: string | undefined): KitTheme | undefined {
  return id ? cache.get(id) : undefined
}

/** 异步加载并缓存 kit；并发请求共用同一个 Promise */
export function loadKit(id: string): Promise<KitTheme> {
  const hit = cache.get(id)
  if (hit) return Promise.resolve(hit)
  const running = pending.get(id)
  if (running) return running

  const loader = loaders[`./themes/${id}.json`]
  if (!loader) return Promise.reject(new Error(`未知版式：${id}`))

  const task = loader().then((kit) => {
    cache.set(id, kit)
    pending.delete(id)
    return kit
  }).catch((error) => {
    pending.delete(id)
    throw error
  })
  pending.set(id, task)
  return task
}

/** 首帧同步加载标准之外的第一套，避免预览区空一拍（仅在工作台挂载时调一次） */
export function preloadKits(ids: string[]): Promise<unknown> {
  return Promise.all(ids.filter((id) => !cache.has(id)).map((id) => loadKit(id).catch(() => undefined)))
}
