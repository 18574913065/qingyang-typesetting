import { dataUrlToBlob } from './images'

export type UploadProvider = 'none' | 'imgbb' | 'smms' | 'custom'

export interface UploadConfig {
  provider: UploadProvider
  apiKey: string
  endpoint: string
  field: string
  jsonPath: string
}

const STORAGE_KEY = 'wx-typeset.upload-config'

export const EMPTY_UPLOAD_CONFIG: UploadConfig = {
  provider: 'none',
  apiKey: '',
  endpoint: '',
  field: 'file',
  jsonPath: 'data.url',
}

export const UPLOAD_PROVIDER_LABELS: Record<UploadProvider, string> = {
  none: '不启用',
  imgbb: 'ImgBB',
  smms: 'SM.MS',
  custom: '自定义接口',
}

export function loadUploadConfig(): UploadConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY_UPLOAD_CONFIG
    const parsed = JSON.parse(raw) as Partial<UploadConfig>
    return {
      provider: (parsed.provider as UploadProvider) ?? 'none',
      apiKey: parsed.apiKey ?? '',
      endpoint: parsed.endpoint ?? '',
      field: parsed.field || 'file',
      jsonPath: parsed.jsonPath || 'data.url',
    }
  } catch {
    return EMPTY_UPLOAD_CONFIG
  }
}

export function saveUploadConfig(config: UploadConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
}

export function isUploadReady(config: UploadConfig): boolean {
  if (config.provider === 'none') return false
  if (config.provider === 'imgbb') return Boolean(config.apiKey.trim())
  if (config.provider === 'smms') return Boolean(config.apiKey.trim())
  return Boolean(config.endpoint.trim() && config.field.trim() && config.jsonPath.trim())
}

function getByPath(input: unknown, path: string): unknown {
  return path
    .split('.')
    .filter(Boolean)
    .reduce<unknown>((acc, key) => {
      if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[key]
      return undefined
    }, input)
}

interface UploadRequest {
  url: string
  headers: Record<string, string>
  field: string
  jsonPath: string
}

function buildRequest(config: UploadConfig): UploadRequest {
  if (config.provider === 'imgbb') {
    return {
      url: `https://api.imgbb.com/1/upload?key=${encodeURIComponent(config.apiKey.trim())}`,
      headers: {},
      field: 'image',
      jsonPath: 'data.url',
    }
  }
  if (config.provider === 'smms') {
    return {
      url: 'https://sm.ms/api/v2/upload',
      headers: { Authorization: config.apiKey.trim() },
      field: 'smfile',
      jsonPath: 'data.url',
    }
  }
  return {
    url: config.endpoint.trim(),
    headers: config.apiKey.trim()
      ? { Authorization: `Bearer ${config.apiKey.trim()}` }
      : {},
    field: config.field.trim() || 'file',
    jsonPath: config.jsonPath.trim() || 'data.url',
  }
}

/**
 * 上传本地图片到图床，返回公网可访问的 URL。
 * 用作 base64 直传的替代方案，可减小正文体积、提升粘贴稳定性。
 */
export async function uploadImage(
  dataUrl: string,
  fileName: string,
  config: UploadConfig,
  signal?: AbortSignal,
): Promise<string> {
  if (!isUploadReady(config)) throw new Error('尚未配置图片上传服务')

  const request = buildRequest(config)
  const blob = dataUrlToBlob(dataUrl)
  const file = new File([blob], `${fileName || 'image'}.${blob.type.split('/')[1] || 'png'}`, {
    type: blob.type,
  })
  const form = new FormData()
  form.append(request.field, file)

  const response = await fetch(request.url, {
    method: 'POST',
    headers: request.headers,
    body: form,
    signal,
  })

  const text = await response.text()
  let parsed: unknown = null
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = null
  }

  if (!response.ok) {
    const detail =
      parsed && typeof parsed === 'object'
        ? ((parsed as { error?: { message?: string } }).error?.message ??
          (parsed as { message?: string }).message ??
          '')
        : text.slice(0, 200)
    throw new Error(`图片上传失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`)
  }

  const url = getByPath(parsed, request.jsonPath)
  if (typeof url === 'string' && /^https?:\/\//.test(url)) return url

  if (typeof parsed === 'object' && parsed) {
    const record = parsed as Record<string, unknown>
    if (record.success === false) {
      throw new Error(`图片上传失败：${String(record.message ?? '请检查图床配置')}`)
    }
  }
  throw new Error('图片上传成功，但响应中没有找到图片地址，请检查 JSON 路径配置')
}
