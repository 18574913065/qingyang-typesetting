const DB_NAME = 'wx-typeset'
const DB_VERSION = 1
const STORE = 'images'

export interface StoredImage {
  id: string
  name: string
  mime: string
  dataUrl: string
  remoteUrl?: string
  width: number
  height: number
  size: number
  createdAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开图片存储'))
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode)
    const request = run(transaction.objectStore(STORE))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('图片存储操作失败'))
    transaction.oncomplete = () => db.close()
  })
}

export async function listImages(): Promise<StoredImage[]> {
  try {
    const result = await withStore<StoredImage[]>('readonly', (store) => store.getAll())
    return result ?? []
  } catch {
    return []
  }
}

export async function putImage(image: StoredImage): Promise<void> {
  await withStore('readwrite', (store) => store.put(image))
}

export async function setImageRemoteUrl(id: string, remoteUrl: string): Promise<void> {
  const existing = await withStore<StoredImage | undefined>('readonly', (store) =>
    store.get(id),
  )
  if (!existing) return
  await putImage({ ...existing, remoteUrl })
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}

function loadSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve({ width: 0, height: 0 })
    img.src = dataUrl
  })
}

const MAX_EDGE = 1400

async function compress(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  const isGif = file.type === 'image/gif'
  const isSvg = file.type === 'image/svg+xml'

  if (isGif || isSvg || typeof createImageBitmap !== 'function') {
    const dataUrl = await readAsDataUrl(file)
    const size = await loadSize(dataUrl)
    return { dataUrl, ...size }
  }

  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法处理图片')
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()

    const keepPng = file.type === 'image/png' && width * height <= 640 * 640
    const mime = keepPng ? 'image/png' : 'image/jpeg'
    const dataUrl = canvas.toDataURL(mime, 0.88)
    return { dataUrl, width, height }
  } catch {
    const dataUrl = await readAsDataUrl(file)
    const size = await loadSize(dataUrl)
    return { dataUrl, ...size }
  }
}

export async function saveImageFile(file: File): Promise<StoredImage> {
  const { dataUrl, width, height } = await compress(file)
  const image: StoredImage = {
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: (file.name || '图片').replace(/\.[^.]+$/, '').slice(0, 40),
    mime: file.type || 'image/png',
    dataUrl,
    width,
    height,
    size: Math.round((dataUrl.length * 3) / 4),
    createdAt: Date.now(),
  }
  await putImage(image)
  return image
}

const VISION_EDGE = 512

export async function makeVisionThumb(dataUrl: string): Promise<string> {
  try {
    const blob = dataUrlToBlob(dataUrl)
    if (typeof createImageBitmap !== 'function') return dataUrl
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, VISION_EDGE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) {
      bitmap.close()
      return dataUrl
    }
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    return canvas.toDataURL('image/jpeg', 0.68)
  } catch {
    return dataUrl
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, body] = dataUrl.split(',')
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? 'image/png'
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}
