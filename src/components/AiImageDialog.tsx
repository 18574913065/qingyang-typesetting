import { useEffect, useRef, useState } from 'react'
import { ImageDown, Loader2, RefreshCw, Wand2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  aiGenerateImage,
  AI_IMAGE_SIZES,
  type AiConfig,
  type AiImageResult,
  type AiImageSize,
} from '@/lib/ai'
import { cn } from '@/lib/utils'

async function resultToFile(result: AiImageResult): Promise<File> {
  let dataUrl: string
  if (result.kind === 'dataUrl') {
    dataUrl = result.value
  } else {
    const response = await fetch(result.value)
    if (!response.ok) throw new Error('图片下载失败，请重试')
    const blob = await response.blob()
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('图片读取失败，请重试'))
      reader.readAsDataURL(blob)
    })
  }
  const blob = await (await fetch(dataUrl)).blob()
  return new File([blob], `ai-image-${Date.now()}.png`, { type: blob.type || 'image/png' })
}

interface AiImageBodyProps {
  aiConfig: AiConfig
  sourceText: string
  notify: (kind: 'success' | 'error' | 'info', text: string) => void
  onInsert: (file: File) => void
  onDone?: () => void
}

export function AiImageBody({ aiConfig, sourceText, notify, onInsert, onDone }: AiImageBodyProps) {
  const [prompt, setPrompt] = useState(() => sourceText.trim().slice(0, 500))
  const [size, setSize] = useState<AiImageSize>('1:1')
  const [generating, setGenerating] = useState(false)
  const [preview, setPreview] = useState<AiImageResult | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const promptRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    const el = promptRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 300)}px`
  }, [prompt])

  const handleGenerate = async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setGenerating(true)
    setPreview(null)
    try {
      const result = await aiGenerateImage(prompt, size, aiConfig, controller.signal)
      setPreview(result)
    } catch (error) {
      if (controller.signal.aborted) return
      notify('error', error instanceof Error ? error.message : '图片生成失败，请重试')
    } finally {
      setGenerating(false)
    }
  }

  const handleInsert = async () => {
    if (!preview) return
    try {
      const file = await resultToFile(preview)
      onInsert(file)
      setPreview(null)
      onDone?.()
    } catch (error) {
      notify('error', error instanceof Error ? error.message : '图片处理失败，请重试')
    }
  }

  const busy = generating

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="app-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {sourceText.trim() ? (
          <p className="line-clamp-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] leading-4 text-slate-500">
            来自选区：{sourceText.trim()}
          </p>
        ) : (
          <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] leading-4 text-slate-500">
            提示：先在编辑器中选中一段文字再点「生图」，选区文字会自动填入提示词；也可以直接手写。
          </p>
        )}

        <div>
          <Label hint="描述画面内容、风格、光影">生图提示词</Label>
          <textarea
            ref={promptRef}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            disabled={generating}
            rows={3}
            placeholder="描述想要的画面"
            className="mt-1.5 w-full resize-none overflow-y-auto rounded-xl border border-[var(--app-border)] bg-white px-3 py-2 text-[13px] leading-5 text-[var(--app-text)] outline-none transition placeholder:text-slate-300 focus:border-[var(--app-accent)] disabled:opacity-60"
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
            {AI_IMAGE_SIZES.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => setSize(item.id)}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 transition disabled:cursor-not-allowed disabled:opacity-50',
                  size === item.id
                    ? 'bg-white font-medium text-[var(--app-accent)] shadow-sm'
                    : 'text-[var(--app-muted)]',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <Button size="sm" onClick={() => void handleGenerate()} disabled={busy || !prompt.trim()}>
            {generating ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Wand2 size={14} />
            )}
            {generating ? '生成中…' : '生成图片'}
          </Button>
        </div>

        {generating ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <Loader2 size={20} className="animate-spin text-[var(--app-accent)]" />
            <p className="text-xs text-[var(--app-muted)]">
              正在生成，通常需要 15-60 秒，期间可继续编辑正文
            </p>
          </div>
        ) : null}

        {preview && !generating ? (
          <div className="flex flex-col items-center gap-1.5">
            <img
              src={preview.kind === 'dataUrl' ? preview.value : preview.value}
              alt="AI 生成预览"
              className="max-h-64 rounded-xl border border-[var(--app-border)] object-contain"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={busy}
            >
              <RefreshCw size={13} />
              不满意，重新生成
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-end border-t border-[var(--app-border)] px-4 py-2.5">
        <Button size="sm" onClick={() => void handleInsert()} disabled={!preview || busy}>
          <ImageDown size={14} />
          插入到文章
        </Button>
      </div>
    </div>
  )
}

interface AiImageDialogProps {
  open: boolean
  onClose: () => void
  aiConfig: AiConfig
  sourceText: string
  notify: (kind: 'success' | 'error' | 'info', text: string) => void
  onInsert: (file: File) => void
}

export function AiImageDialog({
  open,
  onClose,
  aiConfig,
  sourceText,
  notify,
  onInsert,
}: AiImageDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="AI 生图"
      description="把选中的文字变成文章配图。"
      className="sm:max-w-lg"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      }
    >
      <div className="-mx-5 -my-4 flex h-[min(520px,64vh)] min-h-0 flex-col">
        <AiImageBody
          aiConfig={aiConfig}
          sourceText={sourceText}
          notify={notify}
          onInsert={onInsert}
          onDone={onClose}
        />
      </div>
    </Dialog>
  )
}
