import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type UIEvent,
} from 'react'
import CodeMirror, { EditorView } from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands'
import { AlignCenter, Bold, Heading1, Heading2, ImagePlus, Italic, List, ListOrdered, Quote, Type } from 'lucide-react'
import { FONT_PRESETS } from '@/lib/themes'
import type { BlockInsertApi, InsertBlockPayload } from '@/lib/blocks'
import { resolveInsertPoint } from '@/lib/blocks'
import { clampLine, replaceLineRange } from '@/lib/blocks/anchor'
import { getImageFiles, normalizePastedText } from '@/lib/paste'

/** 组件块开/闭标记：工具栏居中要识别，避免把组件块包进 :::center 破坏解析 */
const BLOCK_OPEN_RE = /^\s*:::\s*([A-Za-z][\w-]*)(?:\s+(.*))?\s*$/
const BLOCK_CLOSE_RE = /^\s*:::\s*$/

/** 编辑器向上层暴露的命令面，供工作条与素材面板调用 */
export interface EditorCommands {
  insertBlock: BlockInsertApi
  /**
   * 整篇替换（套用模板、写入 AI 结果用）。
   *
   * 必须走 `dispatch` 事务而不是 `setContent`：后者会让 CodeMirror 的撤销历史清零，
   * 「撤销」按钮就废了。
   *
   * 返回 `true` 表示确实走了编辑器事务（撤销链有效）；`false` 表示编辑器已卸载，
   * 只是把值交给了上层，调用方要自己准备另一种回退方式。
   */
  replaceAll: (text: string) => boolean
  /**
   * 按行区间替换（预览点选用）。
   *
   * 行号是 1-based 闭区间。同样走 `dispatch` 事务，所以改完能直接 Ctrl+Z 回去，
   * 而且这次改动和手动打字在撤销栈里是平等的一条记录。
   */
  replaceLines: (startLine: number, endLine: number, text: string) => void
  /** 只选中行区间、不修改内容，用于「在编辑器中定位」 */
  revealLines: (startLine: number, endLine: number) => void
  undo: () => void
  redo: () => void
  pickImages: () => void
}

export interface EditorHistoryState {
  undo: boolean
  redo: boolean
}

interface EditorPaneProps {
  value: string
  onChange: (value: string) => void
  onAddImages: (files: File[]) => Promise<string[]>
  /** 撤销/重做可用状态，交给工作条渲染 */
  onHistoryChange?: (state: EditorHistoryState) => void
  /** 把编辑器的命令面交给上层 */
  onCommandsReady?: (commands: EditorCommands) => void
  // 生图功能暂时下线，恢复时用于「把生成的图插到选区之后」
  onAiInsertReady?: (insert: (text: string) => void) => void
  onScroll?: (event: UIEvent<HTMLElement>) => void
  /** 当前选中的全局字体预设 id；空串表示跟随主题 */
  fontId?: string
  onFontChange?: (fontId: string) => void
}

const GUIDE_PLACEHOLDER = (() => {
  const el = document.createElement('div')
  el.className = 'cm-placeholder'
  el.style.whiteSpace = 'pre-line'
  el.textContent =
    '在此粘贴或输入文章内容，支持 Markdown 语法：\n\n# 一级标题\n## 二级标题\n> 引用\n- 列表项\n**加粗**\n\n也可以直接粘贴或拖入图片，图片会按设定列数排版。'
  return el
})()

const editorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '15px', backgroundColor: 'transparent' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.9' },
  // 单栏「编辑」模式下行宽会拉到 1500px 以上，限一栏阅读宽度更舒服
  '.cm-content': { padding: '16px 18px 40px', color: 'var(--app-text)', maxWidth: '880px', margin: '0 auto' },
  '&.cm-focused': { outline: 'none' },
  '.cm-placeholder': { color: '#94a3b8' },
  '.cm-cursor': { borderLeftColor: 'var(--app-accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'var(--app-accent-soft)',
  },
})

const editorExtensions = [markdown(), EditorView.lineWrapping, editorTheme]

const editorBasicSetup = {
  lineNumbers: false,
  foldGutter: false,
  highlightActiveLine: false,
  highlightActiveLineGutter: false,
  highlightSelectionMatches: false,
  autocompletion: false,
  closeBrackets: false,
  bracketMatching: false,
}

/**
 * 编辑区。
 *
 * 没有任何自己的标题栏和工具条 —— 撤销、重做、插图、清空都在上方
 * `WorkspaceBar` 里，这里只负责「文本 + 粘贴/拖拽/插入」。
 */
export function EditorPane({
  value,
  onChange,
  onAddImages,
  onHistoryChange,
  onCommandsReady,
  onAiInsertReady,
  onScroll,
  fontId = '',
  onFontChange,
}: EditorPaneProps) {
  const viewRef = useRef<EditorView | null>(null)
  const onScrollRef = useRef(onScroll)
  const onHistoryRef = useRef(onHistoryChange)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    onScrollRef.current = onScroll
  }, [onScroll])

  useEffect(() => {
    onHistoryRef.current = onHistoryChange
  }, [onHistoryChange])

  const historyRef = useRef<EditorHistoryState>({ undo: false, redo: false })

  const syncHistory = (view: EditorView) => {
    const next: EditorHistoryState = {
      undo: undoDepth(view.state) > 0,
      redo: redoDepth(view.state) > 0,
    }
    const prev = historyRef.current
    if (prev.undo === next.undo && prev.redo === next.redo) return
    historyRef.current = next
    onHistoryRef.current?.(next)
  }

  const handleCreateEditor = (view: EditorView) => {
    viewRef.current = view
    view.scrollDOM.dataset.scrollRole = 'editor'
    view.scrollDOM.addEventListener('scroll', (event) => {
      onScrollRef.current?.(event as unknown as UIEvent<HTMLElement>)
    })
    syncHistory(view)
  }

  const insertText = (text: string) => {
    const view = viewRef.current
    if (!view) {
      onChange(`${value}\n\n${text}`)
      return
    }
    const range = view.state.selection.main
    const doc = view.state.doc.toString()
    const before = doc.slice(0, range.from)
    const after = doc.slice(range.to)
    const lead = before.length === 0 || before.endsWith('\n\n') ? '' : '\n\n'
    const trail = after.length === 0 || after.startsWith('\n\n') ? '' : '\n\n'
    view.dispatch({
      changes: { from: range.from, to: range.to, insert: `${lead}${text}${trail}` },
      selection: { anchor: range.from + lead.length + text.length },
      scrollIntoView: true,
    })
    view.focus()
  }

  const insertImages = async (files: File[]) => {
    if (!files.length) return
    const tokens = await onAddImages(files)
    if (tokens.length) insertText(tokens.join('\n\n'))
  }

  const insertAfterSelection = (text: string) => {
    const view = viewRef.current
    if (!view) return
    const doc = view.state.doc
    const at = Math.min(view.state.selection.main.to, doc.length)
    const before = doc.sliceString(0, at)
    const after = doc.sliceString(at)
    const lead = before.length === 0 || before.endsWith('\n\n') ? '' : '\n\n'
    const trail = after.length === 0 || after.startsWith('\n\n') ? '' : '\n\n'
    view.dispatch({
      changes: { from: at, insert: `${lead}${text}${trail}` },
      selection: { anchor: at + lead.length + text.length },
      scrollIntoView: true,
    })
    view.focus()
  }

  /**
   * 插入一个结构组件。
   *
   * 与 `insertAfterSelection` 的区别：这里会尽量把「示例文字」选中，
   * 用户点完素材卡片后可以直接敲字覆盖，不用先手动划选。
   *
   * 插入点先过一遍 `resolveInsertPoint` 吸附到块外：插入后选区停在示例文字上，
   * 紧接着点下一张卡片时，选区终点落在上一个块内部，不吸附就会把新块塞进旧块里。
   */
  const insertBlock = ({ text, select }: InsertBlockPayload) => {
    const view = viewRef.current
    if (!view) {
      onChange(value.trim() ? `${value.trimEnd()}\n\n${text}` : text)
      return
    }

    const doc = view.state.doc.toString()
    const at = resolveInsertPoint(doc, view.state.selection.main.to)
    const before = doc.slice(0, at)
    const after = doc.slice(at)
    const lead =
      before.length === 0 || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const trail =
      after.length === 0 || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'

    const start = at + lead.length
    const end = start + text.length
    const offset = select ? text.indexOf(select) : -1

    view.dispatch({
      changes: { from: at, insert: `${lead}${text}${trail}` },
      selection:
        offset >= 0 && select
          ? { anchor: start + offset, head: start + offset + select.length }
          : { anchor: end },
      scrollIntoView: true,
    })
    view.focus()
  }

  /**
   * 整篇替换。
   *
   * 套用模板时用。必须走 `dispatch` 事务而不是 `setContent`：
   * 后者会让 CodeMirror 的撤销历史清零，「撤销」按钮就废了。
   */
  const replaceAll = (text: string) => {
    const view = viewRef.current
    if (!view) {
      onChange(text)
      return false
    }
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      selection: { anchor: 0 },
      scrollIntoView: true,
    })
    return true
  }

  /**
   * 按行区间替换（预览点选回写）。
   *
   * 行号来自渲染期锚点，理论上是准的；这里仍然做一次夹取，
   * 万一行号越界也只会在文末落笔，不会抛异常把编辑区搞挂。
   */
  const replaceLines = (startLine: number, endLine: number, text: string) => {
    const view = viewRef.current
    if (!view) {
      // 移动端切到预览时编辑器已卸载，退化成对字符串本身做同样的替换
      onChange(replaceLineRange(value, startLine, endLine, text))
      return
    }

    const doc = view.state.doc
    const from = doc.line(clampLine(doc.lines, startLine)).from
    const to = doc.line(clampLine(doc.lines, endLine)).to
    view.dispatch({
      changes: { from, to, insert: text },
      // 改完把整段留下选中，用户能一眼看到刚写了哪几行
      selection: { anchor: from, head: from + text.length },
      scrollIntoView: true,
    })
    // 焦点交还编辑器：浮层关掉后按 Ctrl+Z 应该直接能撤，不用先点一下编辑区。
    // 放到下一帧是因为浮层会在同一次提交里卸载，卸载时浏览器会把焦点挪到 body，
    // 同步 focus() 抢不过它。
    window.requestAnimationFrame(() => viewRef.current?.focus())
  }

  /** 只选中、不修改，用于浮层上的「在编辑器中定位」 */
  const revealLines = (startLine: number, endLine: number) => {
    const view = viewRef.current
    if (!view) return
    const doc = view.state.doc
    const from = doc.line(clampLine(doc.lines, startLine)).from
    const to = doc.line(clampLine(doc.lines, endLine)).to
    view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
    view.focus()
  }

  useEffect(() => {
    onAiInsertReady?.(insertAfterSelection)
  })

  useEffect(() => {
    onCommandsReady?.({
      insertBlock,
      replaceAll,
      replaceLines,
      revealLines,
      undo: () => {
        const view = viewRef.current
        if (view) undo(view)
      },
      redo: () => {
        const view = viewRef.current
        if (view) redo(view)
      },
      pickImages: () => fileInputRef.current?.click(),
    })
  })

  // 卸载后 ref 里留着的是已被销毁的 view，读它的 state 会炸；这里主动清掉
  useEffect(
    () => () => {
      viewRef.current = null
    },
    [],
  )

  const handlePasteCapture = (event: ClipboardEvent<HTMLDivElement>) => {
    const files = getImageFiles(event.clipboardData)
    if (files.length) {
      event.preventDefault()
      event.stopPropagation()
      void insertImages(files)
      return
    }
    // 粘贴归一化（format-normalize 的本地移植）：富文本转 Markdown、纯文本
    // 整理断行与标题、统一全角标点——「粘贴即标准版」的本地路径，零成本即时。
    // 归一化结果与原生粘贴（text/plain）一致时不拦截，代码、URL 等原样进出。
    const html = event.clipboardData?.getData('text/html') ?? ''
    const text = event.clipboardData?.getData('text/plain') ?? ''
    const source = html.trim() ? html : text
    if (!source.trim()) return
    const normalized = normalizePastedText(source)
    if (normalized && normalized !== text) {
      event.preventDefault()
      event.stopPropagation()
      insertText(normalized)
    }
  }

  const handleDragOverCapture = (event: DragEvent<HTMLDivElement>) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault()
      event.stopPropagation()
      setDragging(true)
    }
  }

  const handleDropCapture = (event: DragEvent<HTMLDivElement>) => {
    const files = getImageFiles(event.dataTransfer)
    setDragging(false)
    if (files.length) {
      event.preventDefault()
      event.stopPropagation()
      void insertImages(files)
    }
  }

  /**
   * 快捷格式操作：用选中文字包裹语法（如加粗、斜体），或切换行首前缀（如标题、引用、列表）。
   * 全走 CodeMirror dispatch 事务，天然支持 Ctrl+Z 撤销。
   */
  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const view = viewRef.current
    if (!view) return
    const { from, to } = view.state.selection.main
    const selected = view.state.doc.sliceString(from, to)
    const text = selected || placeholder
    const insert = `${before}${text}${after}`
    view.dispatch({
      changes: { from, to, insert },
      selection: {
        anchor: from + before.length,
        head: from + before.length + text.length,
      },
      scrollIntoView: true,
    })
    view.focus()
  }

  const toggleLinePrefix = (prefix: string) => {
    const view = viewRef.current
    if (!view) return
    const { from, to } = view.state.selection.main
    const startLine = view.state.doc.lineAt(from)
    const endLine = view.state.doc.lineAt(to)
    const changes: { from: number; to: number; insert: string }[] = []
    for (let n = startLine.number; n <= endLine.number; n += 1) {
      const line = view.state.doc.line(n)
      if (line.text.startsWith(prefix)) {
        changes.push({ from: line.from, to: line.from + prefix.length, insert: '' })
      } else {
        // 替换已有标题前缀，避免出现 "## # 标题"
        const cleaned = /^#{1,6}\s+/.test(line.text) && /^#{1,6}\s+$/.test(prefix)
          ? line.text.replace(/^#{1,6}\s+/, '')
          : line.text
        changes.push({ from: line.from, to: line.to, insert: `${prefix}${cleaned}` })
      }
    }
    view.dispatch({ changes, scrollIntoView: true })
    view.focus()
  }

  /**
   * 居中按钮：普通内容包一层 :::center；已经在居中块里就拆掉外层。
   * 章节块不能嵌套，改为切换开标记上的 center 参数（:::heading badge center）。
   */
  const toggleCenter = () => {
    const view = viewRef.current
    if (!view) return
    const doc = view.state.doc
    const { from, to } = view.state.selection.main
    const startLine = doc.lineAt(from)
    const endLine = doc.lineAt(to)

    /** 从某行往上找当前所在的组件块；先遇到闭标记说明不在块内 */
    const enclosingBlock = (lineNumber: number) => {
      for (let n = lineNumber; n >= 1; n -= 1) {
        const line = doc.line(n)
        if (n !== lineNumber && BLOCK_CLOSE_RE.test(line.text)) return null
        const open = BLOCK_OPEN_RE.exec(line.text)
        if (open) return { name: open[1].toLowerCase(), line }
      }
      return null
    }

    const enclosing = enclosingBlock(startLine.number)

    // 1) 已在居中块里：删掉开/闭两行
    if (enclosing?.name === 'center') {
      const open = enclosing.line
      let closeLine: ReturnType<typeof doc.line> | null = null
      for (let n = open.number + 1; n <= doc.lines; n += 1) {
        if (BLOCK_CLOSE_RE.test(doc.line(n).text)) {
          closeLine = doc.line(n)
          break
        }
      }
      if (closeLine) {
        view.dispatch({
          changes: [
            { from: open.from, to: Math.min(doc.length, open.to + 1), insert: '' },
            { from: closeLine.from, to: Math.min(doc.length, closeLine.to + 1), insert: '' },
          ],
          scrollIntoView: true,
        })
        view.focus()
        return
      }
    }

    // 2) 章节块：切换 center 参数，不包外层
    if (enclosing?.name === 'heading') {
      const line = enclosing.line
      const open = BLOCK_OPEN_RE.exec(line.text)
      if (open) {
        const indent = /^\s*/.exec(line.text)?.[0] ?? ''
        const args = (open[2] ?? '').split(/\s+/).filter(Boolean)
        const index = args.findIndex((arg) => arg.toLowerCase() === 'center')
        if (index >= 0) args.splice(index, 1)
        else args.push('center')
        const next = `${indent}:::${open[1]}${args.length ? ` ${args.join(' ')}` : ''}`
        view.dispatch({ changes: { from: line.from, to: line.to, insert: next } })
        view.focus()
        return
      }
    }

    // 3) 选区/光标落在其他组件块里：不包，避免嵌套破坏解析
    for (let n = startLine.number; n <= endLine.number; n += 1) {
      if (BLOCK_OPEN_RE.test(doc.line(n).text)) return
    }
    if (enclosing) return

    // 4) 普通 Markdown：前后各留一个空行，保证 ::: 处在块起始位置
    if (!startLine.text.trim() && !endLine.text.trim()) return
    view.dispatch({
      changes: [
        { from: startLine.from, insert: '\n:::center\n' },
        { from: endLine.to, insert: '\n:::\n' },
      ],
      scrollIntoView: true,
    })
    view.focus()
  }

  const FORMAT_BTN =
    'flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[var(--app-muted)] transition hover:bg-slate-100 hover:text-[var(--app-text)] cursor-pointer'

  return (
    <section className="flex h-full min-h-0 flex-col bg-white">
      <div
        className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-[var(--app-border)] bg-slate-50/70 px-2.5 py-1.5"
        role="toolbar"
        aria-label="常用格式快捷栏"
      >
        <button type="button" className={FORMAT_BTN} title="一级标题 (# )" onClick={() => toggleLinePrefix('# ')}>
          <Heading1 size={13} />
          <span className="hidden sm:inline">大标题</span>
        </button>
        <button type="button" className={FORMAT_BTN} title="二级标题 (## )" onClick={() => toggleLinePrefix('## ')}>
          <Heading2 size={13} />
          <span className="hidden sm:inline">小标题</span>
        </button>
        <button
          type="button"
          className={FORMAT_BTN}
          title="居中（普通内容包 :::center；章节块切换 center 参数）"
          onClick={toggleCenter}
        >
          <AlignCenter size={13} />
        </button>
        <span className="mx-1 h-3.5 w-px bg-[var(--app-border)]" />
        <button type="button" className={FORMAT_BTN} title="加粗 (**文字**)" onClick={() => wrapSelection('**', '**', '加粗文字')}>
          <Bold size={13} />
        </button>
        <button type="button" className={FORMAT_BTN} title="斜体 (*文字*)" onClick={() => wrapSelection('*', '*', '斜体文字')}>
          <Italic size={13} />
        </button>
        <button type="button" className={FORMAT_BTN} title="引用 (> )" onClick={() => toggleLinePrefix('> ')}>
          <Quote size={13} />
        </button>
        <span className="mx-1 h-3.5 w-px bg-[var(--app-border)]" />
        <button type="button" className={FORMAT_BTN} title="无序列表 (- )" onClick={() => toggleLinePrefix('- ')}>
          <List size={13} />
        </button>
        <button type="button" className={FORMAT_BTN} title="有序列表 (1. )" onClick={() => toggleLinePrefix('1. ')}>
          <ListOrdered size={13} />
        </button>

        {onFontChange ? (
          <div className="ml-auto flex items-center gap-1 pl-2">
            <Type size={13} className="shrink-0 text-[var(--app-muted)]" />
            <select
              value={fontId}
              onChange={(event) => onFontChange(event.target.value)}
              aria-label="选择正文字体"
              title="默认跟随主题，选择后覆盖文章字体"
              className="h-7 cursor-pointer rounded-md border border-[var(--app-border)] bg-white px-2 text-[11px] font-medium text-[var(--app-text)] outline-none transition hover:border-slate-300 focus:border-[var(--app-accent)]"
            >
              {FONT_PRESETS.map((preset) => (
                <option key={preset.id || 'default'} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <div
        className="relative min-h-0 flex-1 text-[var(--app-text)]"
        onPasteCapture={handlePasteCapture}
        onDragOverCapture={handleDragOverCapture}
        onDropCapture={handleDropCapture}
        onDragLeave={() => setDragging(false)}
      >
        <CodeMirror
          value={value}
          onChange={onChange}
          onCreateEditor={handleCreateEditor}
          onUpdate={(update) => syncHistory(update.view)}
          extensions={editorExtensions}
          basicSetup={editorBasicSetup}
          placeholder={GUIDE_PLACEHOLDER}
          height="100%"
          style={{ height: '100%' }}
          className="h-full"
        />
        {dragging ? (
          <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--app-accent)] bg-[var(--app-accent-soft)]/80 text-sm font-medium text-[var(--app-accent)]">
            <ImagePlus size={26} />
            松开即可插入图片
          </div>
        ) : null}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          void insertImages(files)
        }}
      />
    </section>
  )
}
