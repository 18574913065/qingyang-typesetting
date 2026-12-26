import { registerComponents } from './components'

/**
 * 组件渲染能力的统一出口。
 *
 * 加载本模块即完成 8 个渲染器注册；`render.ts` 只依赖这里的 `renderBlock` 与
 * `parseBlocks`，不直接认识任何具体组件。
 */
registerComponents()

export { renderBlock, registeredBlocks, registerBlock } from './registry'
export type { BlockRenderer } from './registry'

export { parseBlocks, hasBlockSyntax, normalizeWithLines, blockSource, plainInline } from './parse'
export { resolveInsertPoint } from './insert'
export { parseStats, parseGallery, parseDialogue, parseSteps, parseTimeline, parseCards, parseTags } from './components'
export type { StatGroup, Shot, Turn, StepItem, TimelineItem, CompareItem } from './components'
export { MATERIALS, MATERIAL_CATEGORIES } from './materials'
export type { Material, MaterialCategory } from './materials'
export { renderSamplePreview } from './preview'

export { ARTICLE_RECIPES, BLOCK_CATALOG, NO_STRUCTURE_SECTION, buildStructureSection } from './catalog'
export type { ArticleRecipe, CatalogEntry } from './catalog'
export { verifyFidelity, verifySummary, verifyChanges, rewriteSummary } from './verify'
export type { VerifyResult, VerifyChange, RewritePair } from './verify'

export {
  ARG_EDITABLE,
  anchorMatches,
  blockTextAt,
  bodyOf,
  clampLine,
  composeSegment,
  hintOfBlock,
  labelOfBlock,
  labelOfNode,
  lineOffsetAt,
  markdownBlockRanges,
  replaceImageRef,
  replaceLineRange,
} from './anchor'

export type {
  Anchor,
  BlockContext,
  BlockIssue,
  BlockName,
  BlockSegment,
  BlockInsertApi,
  HeadingEntry,
  InsertBlockPayload,
  MdSegment,
  ParseResult,
  Segment,
} from './types'
export { BLOCK_NAMES, isBlockName } from './types'
