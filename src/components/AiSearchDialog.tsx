import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Loader2, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { aiDraftArticle, aiSearchTopics, type AiConfig, type AiTopic } from '@/lib/ai'
import { cn } from '@/lib/utils'

type SearchPhase = 'input' | 'topics' | 'drafting'

interface AiSearchBodyProps {
  aiConfig: AiConfig
  notify: (kind: 'success' | 'error' | 'info', text: string) => void
  onInsert: (markdown: string, mode: 'replace' | 'append') => void
  onDone?: () => void
}

export function AiSearchBody({ aiConfig, notify, onInsert, onDone }: AiSearchBodyProps) {
  const [phase, setPhase] = useState<SearchPhase>('input')
  const [keyword, setKeyword] = useState('')
  const [topics, setTopics] = useState<AiTopic[]>([])
  const [searching, setSearching] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [mode, setMode] = useState<'replace' | 'append'>('replace')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const handleSearch = async (text: string, avoid: string[] = []) => {
    const word = text.trim()
    if (!word) {
      notify('info', '请输入主题关键词')
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setPhase('topics')
    setSearching(true)
    try {
      const list = await aiSearchTopics(word, aiConfig, controller.signal, avoid)
      setTopics(list)
    } catch (error) {
      if (controller.signal.aborted) return
      if (topics.length === 0) setPhase('input')
      notify('error', error instanceof Error ? error.message : '选题生成失败，请重试')
    } finally {
      setSearching(false)
    }
  }

  const handlePick = async (topic: AiTopic) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setDraftTitle(topic.title)
    setPhase('drafting')
    try {
      const markdown = await aiDraftArticle(topic, aiConfig, controller.signal)
      onInsert(markdown, mode)
      setPhase('input')
      setTopics([])
      onDone?.()
    } catch (error) {
      if (controller.signal.aborted) return
      setPhase('topics')
      notify('error', error instanceof Error ? error.message : '文章生成失败，请重试')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="app-scroll min-h-0 flex-1 overflow-y-auto">
        {phase === 'input' ? (
          <form
            className="space-y-3 px-4 py-3"
            onSubmit={(event) => {
              event.preventDefault()
              void handleSearch(keyword)
            }}
          >
            <p className="text-xs leading-5 text-[var(--app-muted)]">
              例如「秋天的第一杯奶茶」「新手学理财」「本地探店」，越具体越好。
            </p>
            <div className="flex gap-2">
              <Input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="输入文章主题关键词"
                autoFocus
                className="h-9 flex-1 text-sm"
              />
              <Button type="submit" size="sm" className="h-9" disabled={searching}>
                <Search size={14} />
                找选题
              </Button>
            </div>
          </form>
        ) : null}

        {phase === 'topics' ? (
          <div className="space-y-2 px-4 py-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--app-muted)]">
                「{keyword}」的 5 个选题，选一篇开始
              </p>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={searching}
                  onClick={() => void handleSearch(keyword, topics.map((topic) => topic.title))}
                  title="避开当前选题，重新生成一批"
                >
                  {searching ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <RefreshCw size={13} />
                  )}
                  换一批
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setPhase('input')}>
                  <ArrowLeft size={13} />
                  换主题
                </Button>
              </div>
            </div>
            {topics.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--app-muted)]">
                <Loader2 size={16} className="animate-spin" />
                正在生成选题…
              </div>
            ) : (
              <div className={cn('space-y-2 transition-opacity', searching && 'pointer-events-none opacity-50')}>
                {topics.map((topic) => (
                <button
                  key={topic.title}
                  type="button"
                  onClick={() => void handlePick(topic)}
                  className="w-full cursor-pointer rounded-xl border border-[var(--app-border)] p-3 text-left transition hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/40"
                >
                  <span className="block text-[13px] font-medium leading-5 text-[var(--app-text)]">
                    {topic.title}
                  </span>
                  {topic.angle ? (
                    <span className="mt-1.5 inline-block rounded-md bg-[var(--app-accent-soft)] px-1.5 py-0.5 text-[10px] leading-4 text-[var(--app-accent)]">
                      {topic.angle}
                    </span>
                  ) : null}
                  {topic.summary ? (
                    <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-slate-500">
                      {topic.summary}
                    </p>
                  ) : null}
                </button>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {phase === 'drafting' ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <Loader2 size={22} className="animate-spin text-[var(--app-accent)]" />
            <div className="text-sm font-medium text-[var(--app-text)]">正在生成初稿</div>
            <p className="max-w-[280px] text-xs leading-5 text-[var(--app-muted)]">
              {draftTitle}
              <br />
              生成大约需要十几秒，请稍候
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--app-border)] px-4 py-2.5">
        <span className="text-[11px] text-[var(--app-muted)]">初稿填入</span>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
          {(
            [
              { id: 'replace' as const, label: '覆盖编辑器' },
              { id: 'append' as const, label: '追加文末' },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={phase === 'drafting'}
              onClick={() => setMode(item.id)}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 transition disabled:cursor-not-allowed disabled:opacity-50',
                mode === item.id
                  ? 'bg-white font-medium text-[var(--app-accent)] shadow-sm'
                  : 'text-[var(--app-muted)]',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

interface AiSearchDialogProps {
  open: boolean
  onClose: () => void
  aiConfig: AiConfig
  notify: (kind: 'success' | 'error' | 'info', text: string) => void
  onInsert: (markdown: string, mode: 'replace' | 'append') => void
}

export function AiSearchDialog({ open, onClose, aiConfig, notify, onInsert }: AiSearchDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="AI 找稿"
      description="输入主题，AI 给出 5 个选题角度，选一篇生成初稿后自由修改。"
      className="sm:max-w-lg"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <Button variant="ghost" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      }
    >
      <div className="-mx-5 -my-4 flex h-[min(480px,60vh)] min-h-0 flex-col">
        <AiSearchBody
          aiConfig={aiConfig}
          notify={notify}
          onInsert={onInsert}
          onDone={onClose}
        />
      </div>
    </Dialog>
  )
}
