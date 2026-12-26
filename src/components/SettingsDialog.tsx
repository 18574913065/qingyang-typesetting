import { useState } from 'react'
import { Check, ExternalLink, Loader2, PlugZap } from 'lucide-react'
// import { ImageUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { testAiConnection, DEFAULT_AI_CONFIG, type AiConfig } from '@/lib/ai'
import {
  // isUploadReady,
  // UPLOAD_PROVIDER_LABELS,
  type UploadConfig,
  // type UploadProvider,
} from '@/lib/upload'
import { cn } from '@/lib/utils'

type Tab = 'ai' // | 'images'

interface Preset {
  name: string
  baseUrl: string
  model: string
  apiKey?: string
  models?: Array<string | { value: string; label?: string }>
  imageModel?: string
}

const PRESETS: Preset[] = [
  {
    name: '通义千问',
    baseUrl: DEFAULT_AI_CONFIG.baseUrl,
    model: DEFAULT_AI_CONFIG.model,
    apiKey: DEFAULT_AI_CONFIG.apiKey,
    imageModel: DEFAULT_AI_CONFIG.imageModel,
    models: [
      { value: 'qwen3.8-flash', label: '识图+文字（默认）' },
      { value: 'qwen3-vl-plus', label: '识图+文字（备选）' },
      { value: 'qwen3.7-plus', label: '仅文字' },
      { value: 'qwen3.8-max', label: '仅文字' },
    ],
  },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    models: [
      { value: 'deepseek-chat', label: '通用' },
      { value: 'deepseek-reasoner', label: '深度思考' },
    ],
  },
  {
    name: 'Moonshot',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    models: [
      { value: 'moonshot-v1-8k', label: '长文本' },
      { value: 'kimi-k2-turbo-preview', label: 'Kimi K2' },
    ],
  },
  {
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3.2',
    models: [
      { value: 'deepseek-ai/DeepSeek-V3.2', label: 'DeepSeek 通用' },
      { value: 'deepseek-ai/DeepSeek-R1', label: '深度思考' },
      { value: 'Qwen/Qwen3.6-27B', label: 'Qwen' },
    ],
  },
]

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '').toLowerCase()
}

function findActivePreset(config: AiConfig): Preset | undefined {
  const base = normalizeBaseUrl(config.baseUrl)
  if (!base) return undefined
  return PRESETS.find((preset) => normalizeBaseUrl(preset.baseUrl) === base)
}

// const PROVIDERS: UploadProvider[] = ['imgbb', 'smms', 'custom', 'none']

export interface SettingsSavePayload {
  ai?: AiConfig
  upload?: UploadConfig
}

interface SettingsDialogProps {
  open: boolean
  initialTab?: Tab
  onClose: () => void
  aiConfig: AiConfig
  uploadConfig: UploadConfig
  onSave: (payload: SettingsSavePayload) => void
}

function normalizeAiConfig(config: AiConfig): AiConfig {
  return {
    baseUrl: config.baseUrl.trim(),
    apiKey: config.apiKey.trim(),
    model: config.model.trim(),
    imageModel: config.imageModel?.trim() ?? '',
  }
}

/*
function _normalizeUploadConfig(config: UploadConfig): UploadConfig {
  return {
    provider: config.provider,
    apiKey: config.apiKey.trim(),
    endpoint: config.endpoint.trim(),
    field: config.field.trim() || 'file',
    jsonPath: config.jsonPath.trim() || 'data.url',
  }
}
*/

function sameAiConfig(a: AiConfig, b: AiConfig): boolean {
  const left = normalizeAiConfig(a)
  const right = normalizeAiConfig(b)
  return (
    left.baseUrl === right.baseUrl &&
    left.apiKey === right.apiKey &&
    left.model === right.model &&
    left.imageModel === right.imageModel
  )
}

/*
function _sameUploadConfig(a: UploadConfig, b: UploadConfig): boolean {
  const left = _normalizeUploadConfig(a)
  const right = _normalizeUploadConfig(b)
  return (
    left.provider === right.provider &&
    left.apiKey === right.apiKey &&
    left.endpoint === right.endpoint &&
    left.field === right.field &&
    left.jsonPath === right.jsonPath
  )
}
*/

export function SettingsDialog({
  open,
  initialTab = 'ai',
  onClose,
  aiConfig,
  uploadConfig,
  onSave,
}: SettingsDialogProps) {
  if (!open) return null
  return (
    <SettingsForm
      initialTab={initialTab}
      onClose={onClose}
      aiConfig={aiConfig}
      uploadConfig={uploadConfig}
      onSave={onSave}
    />
  )
}

function SettingsForm({
  initialTab,
  onClose,
  aiConfig,
  uploadConfig,
  onSave,
}: Omit<SettingsDialogProps, 'open'>) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'ai')
  const [ai, setAi] = useState<AiConfig>(aiConfig)
  // const [upload, setUpload] = useState<UploadConfig>(uploadConfig)
  void uploadConfig

  const handleSave = () => {
    const nextAi = normalizeAiConfig(ai)
    // const nextUpload = _normalizeUploadConfig(upload)
    const payload: SettingsSavePayload = {}

    if (!sameAiConfig(nextAi, aiConfig)) payload.ai = nextAi
    // if (!_sameUploadConfig(nextUpload, uploadConfig)) payload.upload = nextUpload

    onSave(payload)
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="设置"
      description="配置项只保存在本地浏览器，不会上传到任何服务器。"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            取消
          </Button>
          <Button size="sm" onClick={handleSave}>
            保存设置
          </Button>
        </>
      }
    >
      <div className="mb-4 flex gap-1 rounded-lg bg-slate-100 p-1">
        {(
          [
            { id: 'ai' as Tab, label: 'AI 模型' },
            // { id: 'images' as Tab, label: '图片上传' },
          ]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              'flex-1 cursor-pointer rounded-md py-1.5 text-xs font-medium transition',
              tab === item.id
                ? 'bg-white text-[var(--app-accent)] shadow-sm'
                : 'text-[var(--app-muted)]',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <AiSettings
        draft={ai}
        onChange={(patch) => setAi((prev) => ({ ...prev, ...patch }))}
      />
      {/* 图片上传暂不展示
      {tab === 'images' ? (
        <UploadSettings
          draft={upload}
          onChange={(patch) => setUpload((prev) => ({ ...prev, ...patch }))}
        />
      ) : null}
      */}
    </Dialog>
  )
}

function AiSettings({
  draft,
  onChange,
}: {
  draft: AiConfig
  onChange: (patch: Partial<AiConfig>) => void
}) {
  const [testing, setTesting] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const activePreset = findActivePreset(draft)

  const handleTest = async () => {
    setTesting(true)
    setFeedback(null)
    try {
      const reply = await testAiConnection(draft)
      setFeedback({ ok: true, text: `连接成功：${reply.slice(0, 40)}` })
    } catch (error) {
      setFeedback({
        ok: false,
        text: error instanceof Error ? error.message : '连接失败',
      })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <Label hint="点击快速填充，当前使用项会高亮">常用服务</Label>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => {
            const active = activePreset?.name === preset.name
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() =>
                  onChange({
                    baseUrl: preset.baseUrl,
                    model: preset.model,
                    apiKey: preset.apiKey ?? '',
                    imageModel: preset.imageModel ?? '',
                  })
                }
                aria-pressed={active}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition',
                  active
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] font-medium text-[var(--app-accent)]'
                    : 'border-[var(--app-border)] text-[var(--app-muted)] hover:border-[var(--app-accent)] hover:text-[var(--app-accent)]',
                )}
              >
                {active ? <Check size={11} /> : null}
                {preset.name}
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <Label htmlFor="ai-base-url" hint="含 /v1 等版本前缀">
          Base URL
        </Label>
        <Input
          id="ai-base-url"
          value={draft.baseUrl}
          onChange={(event) => onChange({ baseUrl: event.target.value })}
          placeholder="https://api.openai.com/v1"
          autoComplete="off"
          spellCheck={false}
        />
        <p className="mt-1 text-[11px] text-slate-400">
          会自动补全 <code>/chat/completions</code> 路径与 <code>https://</code> 前缀；上方预设服务商均已验证支持浏览器直连，智谱等禁止跨域的服务商无法直接使用。
        </p>
      </div>

      <div>
        <Label htmlFor="ai-model" hint="下拉选择或直接输入">
          模型名称
        </Label>
        <Combobox
          id="ai-model"
          value={draft.model}
          options={activePreset?.models ?? []}
          onChange={(model) => onChange({ model })}
          placeholder="qwen3.8-flash"
        />
        {activePreset?.models?.length ? (
          <p className="mt-1 text-[11px] text-slate-400">
            同一账号的 Key 通用。文章含图片时请选带「识图」的模型，推荐 qwen3.8-flash；排版请求会自动关闭它的深度思考以缩短等待。
          </p>
        ) : (
          <p className="mt-1 text-[11px] text-slate-400">可直接输入该服务的模型名称。</p>
        )}
      </div>

      <div>
        <Label htmlFor="ai-api-key" hint="请自行填写所用服务商的 API Key，仅保存在本地浏览器">
          API Key
        </Label>
        <Input
          id="ai-api-key"
          type="password"
          value={draft.apiKey}
          onChange={(event) => onChange({ apiKey: event.target.value })}
          placeholder="sk-..."
          autoComplete="off"
          spellCheck={false}
        />
        <p className="mt-1 text-[11px] text-slate-400">
          切换常用服务会清空上一家的 Key，避免误用；本地服务可留空。
        </p>
      </div>

      {/* 生图功能暂时下线，需要时恢复：
      <div>
        <Label htmlFor="ai-image-model" hint="AI 生图功能使用，可留空">
          生图模型
        </Label>
        <Input
          id="ai-image-model"
          value={draft.imageModel ?? ''}
          onChange={(event) => onChange({ imageModel: event.target.value })}
          placeholder="通义千问默认 qwen-image-3.0"
          autoComplete="off"
          spellCheck={false}
        />
        <p className="mt-1 text-[11px] text-slate-400">
          使用默认通义千问服务时留空即共用 API Key 与 <code>qwen-image-3.0</code>；其他服务填对应生图模型名。
        </p>
      </div>
      */}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={handleTest} disabled={testing}>
          {testing ? <Loader2 size={14} className="animate-spin" /> : <PlugZap size={14} />}
          测试连接
        </Button>
        <a
          href="https://platform.openai.com/docs/api-reference/chat"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[11px] text-[var(--app-muted)] hover:text-[var(--app-accent)]"
        >
          接口格式说明
          <ExternalLink size={11} />
        </a>
      </div>

      {feedback ? (
        <p
          className={cn(
            'flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs',
            feedback.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700',
          )}
        >
          {feedback.ok ? <Check size={13} className="mt-0.5 shrink-0" /> : null}
          <span className="break-all">{feedback.text}</span>
        </p>
      ) : null}
    </div>
  )
}

/*
// 图片上传暂不展示，保留实现便于后续恢复
function _UploadSettings({
  draft,
  onChange,
}: {
  draft: UploadConfig
  onChange: (patch: Partial<UploadConfig>) => void
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
        <ImageUp size={14} className="mt-0.5 shrink-0" />
        <span>
          可选功能。公众号编辑器已能直接接收本地图片；开启图床后，复制时会先把图片换成公网直链，
          正文体积更小、粘贴更快，长文多图时更稳。图片直接上传到你选择的图床，不经过本站服务器。
        </span>
      </div>

      <div>
        <Label hint="决定图片是否可被公众号识别">上传方式</Label>
        <div className="flex flex-wrap gap-1.5">
          {PROVIDERS.map((provider) => (
            <button
              key={provider}
              type="button"
              onClick={() => onChange({ provider })}
              className={cn(
                'cursor-pointer rounded-full border px-2.5 py-1 text-[11px] transition',
                draft.provider === provider
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent)]'
                  : 'border-[var(--app-border)] text-[var(--app-muted)] hover:border-slate-300',
              )}
            >
              {UPLOAD_PROVIDER_LABELS[provider]}
            </button>
          ))}
        </div>
      </div>

      {draft.provider === 'none' ? (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
          未启用时，本地图片以 base64 直接复制到公众号，适合图片不多、体积不大的文章。
        </p>
      ) : null}

      {draft.provider === 'imgbb' ? (
        <div>
          <Label htmlFor="upload-key" hint="在 api.imgbb.com 免费获取">
            ImgBB API Key
          </Label>
          <Input
            id="upload-key"
            type="password"
            value={draft.apiKey}
            onChange={(event) => onChange({ apiKey: event.target.value })}
            placeholder="填入 ImgBB API Key"
            autoComplete="off"
            spellCheck={false}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            免费版不限流量，单张图片上限 32MB，自动返回公网直链。
          </p>
        </div>
      ) : null}

      {draft.provider === 'smms' ? (
        <div>
          <Label htmlFor="upload-key" hint="在 sm.ms 获取 API Token">
            SM.MS Token
          </Label>
          <Input
            id="upload-key"
            type="password"
            value={draft.apiKey}
            onChange={(event) => onChange({ apiKey: event.target.value })}
            placeholder="填入 SM.MS API Token"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      ) : null}

      {draft.provider === 'custom' ? (
        <div className="space-y-3">
          <div>
            <Label htmlFor="upload-endpoint">上传接口地址</Label>
            <Input
              id="upload-endpoint"
              value={draft.endpoint}
              onChange={(event) => onChange({ endpoint: event.target.value })}
              placeholder="https://your-host.com/api/upload"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="upload-field">文件字段名</Label>
              <Input
                id="upload-field"
                value={draft.field}
                onChange={(event) => onChange({ field: event.target.value })}
                placeholder="file"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div>
              <Label htmlFor="upload-path">返回地址路径</Label>
              <Input
                id="upload-path"
                value={draft.jsonPath}
                onChange={(event) => onChange({ jsonPath: event.target.value })}
                placeholder="data.url"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="upload-token" hint="可选">
              Bearer Token
            </Label>
            <Input
              id="upload-token"
              type="password"
              value={draft.apiKey}
              onChange={(event) => onChange({ apiKey: event.target.value })}
              placeholder="可选，作为 Authorization 请求头"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">
            接口需支持浏览器跨域（CORS），以 multipart/form-data 接收文件，返回 JSON。
          </p>
        </div>
      ) : null}

      {draft.provider !== 'none' && !isUploadReady(draft) ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
          配置不完整，请补充必填项后再保存。
        </p>
      ) : null}
    </div>
  )
}
*/

