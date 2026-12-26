export interface Draft {
  id: string
  title: string
  content: string
  updatedAt: number
}

const DRAFTS_KEY = 'wx-typeset.drafts'
const ACTIVE_DRAFT_KEY = 'wx-typeset.active-draft'

/**
 * 从 Markdown / :::cover 正文中自动提取草稿标题。
 * 优先取 `# 标题` 或 `:::cover` 的标题行，兜底取首个非空文本行。
 */
export function extractDraftTitle(content: string): string {
  const lines = content.split(/\r?\n/)
  let inCover = false
  let coverLines: string[] = []

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue

    if (line.startsWith(':::cover')) {
      inCover = true
      coverLines = []
      continue
    }
    if (inCover) {
      if (line === ':::') {
        inCover = false
        // cover 格式通常为：标签 / 主标题 / 副标题
        const candidate = coverLines[1] ?? coverLines[0]
        if (candidate) return candidate.slice(0, 28)
        continue
      }
      coverLines.push(line)
      continue
    }

    if (line.startsWith(':::')) continue
    if (line.startsWith('#')) {
      const heading = line.replace(/^#{1,6}\s+/, '').trim()
      if (heading) return heading.slice(0, 28)
    }
    if (/^!\[.*\]\(.*\)$/.test(line)) continue

    const plain = line.replace(/^[-*>]\s+/, '').replace(/[*_`~]/g, '').trim()
    if (plain) return plain.slice(0, 28)
  }

  return '未命名草稿'
}

export function createDraftId(): string {
  return `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * 读取本地多篇草稿；若老用户此前只有单篇 `wx-typeset.content`，自动无缝迁移为第一篇草稿。
 */
export function loadDraftState(fallbackContent: string): {
  drafts: Draft[]
  activeId: string
} {
  try {
    const rawDrafts = localStorage.getItem(DRAFTS_KEY)
    const rawActive = localStorage.getItem(ACTIVE_DRAFT_KEY)
    if (rawDrafts) {
      const parsed = JSON.parse(rawDrafts) as Draft[]
      if (Array.isArray(parsed) && parsed.length > 0) {
        const validActive = parsed.some((d) => d.id === rawActive) ? (rawActive as string) : parsed[0].id
        return { drafts: parsed, activeId: validActive }
      }
    }
  } catch {
    // 解析异常时回退到单篇迁移
  }

  const initial: Draft = {
    id: createDraftId(),
    title: extractDraftTitle(fallbackContent),
    content: fallbackContent,
    updatedAt: Date.now(),
  }
  return { drafts: [initial], activeId: initial.id }
}

export function saveDraftState(drafts: Draft[], activeId: string): void {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts))
    localStorage.setItem(ACTIVE_DRAFT_KEY, activeId)
  } catch {
    // 忽略存储配额等异常，避免打断编辑
  }
}
