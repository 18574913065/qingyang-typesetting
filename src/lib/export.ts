import { buildDocx } from './docx'

function deriveTitle(content: string): string {
  const heading = content.match(/^\s*#\s+(.+)$/m)?.[1]
  const firstLine = heading ?? content.split('\n').find((line) => line.trim())
  const title = (firstLine ?? '未命名文档').trim().replace(/^#+\s*/, '')
  return title.replace(/[\\/:*?"<>|]/g, '').slice(0, 50) || '未命名文档'
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportMarkdown(content: string): string {
  const filename = `${deriveTitle(content)}.md`
  download(new Blob([content], { type: 'text/markdown;charset=utf-8' }), filename)
  return filename
}

/**
 * 导出真正的 Word 文档（.docx / OOXML）。
 *
 * 旧实现输出的是「HTML 伪装的 .doc」，Word 只能以网页模式打开；
 * 这里改为用 docx 库把排版后的 HTML 重建为标准 docx 文件。
 */
export async function exportWordDocx(html: string, content: string): Promise<string> {
  const title = deriveTitle(content)
  const blob = await buildDocx(html)
  const filename = `${title}.docx`
  download(blob, filename)
  return filename
}
