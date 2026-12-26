import type { BlockContext, BlockName, BlockSegment } from './types'

/** 组件渲染器：输入片段，输出可直接挂到预览根节点下的 DOM */
export type BlockRenderer = (segment: BlockSegment, ctx: BlockContext) => HTMLElement

/**
 * 注册表独立成模块，避免 `components.ts` 与 `index.ts` 互相 import 形成循环。
 */
const registry = new Map<BlockName, BlockRenderer>()

export function registerBlock(name: BlockName, renderer: BlockRenderer): void {
  registry.set(name, renderer)
}

/** 返回 null 表示该组件还没有渲染器，调用方按原文降级 */
export function renderBlock(segment: BlockSegment, ctx: BlockContext): HTMLElement | null {
  const renderer = registry.get(segment.name)
  return renderer ? renderer(segment, ctx) : null
}

/** 仅测试与排障用 */
export function registeredBlocks(): BlockName[] {
  return Array.from(registry.keys())
}
