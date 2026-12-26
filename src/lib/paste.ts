/**
 * 粘贴归一化 —— gzh-design-skill `references/format-normalize.md` 的本地移植。
 *
 * 产品流程是「粘贴文案 → 立即得到标准版」，所以归一化必须纯本地、零成本、
 * 即时完成，不等 AI。移植时只取确定性规则，语义类工作（自拟标题、结构确认）
 * 留给「结构重排」技能：
 * - 富文本：标题/加粗/列表/引用/代码/表格 → 等价 Markdown，样式与 span 剥掉
 * - 纯文本：标题启发式（编号前缀「一、/第X章/01/Part N」→ ##）、硬断行合并、
 *   列表识别、剪存元信息剔除
 * - 标点：正文半角 → 全角（与 lib/validate.ts 的检查口径一致，代码/URL/
 *   图片引用保护区不动）——粘贴时归一化完，保真约束 C1「一个标点都不改」
 *   管的才是干净的原文
 *
 * 保守原则：宁可少动。所有变换都可预测，输出与输入一致时不拦截粘贴，
 * 让编辑器原生处理（代码、URL、纯 ASCII 原样进出）。
 */

const CJK = /[一-鿿㐀-䶿]/
const SENTENCE_END = /[。！？；：…!?;:]$/

/** 保护区：围栏代码、行内代码、URL、Markdown 链接/图片整体（含 wx-img 引用） */
const PROTECT_RE =
  /(```[\s\S]*?```)|(`[^`\n]*`)|(https?:\/\/[^\s)>"']*)|(!?\[[^\]]*\]\([^)]*\))/g

/** 对保护区之间的普通文本做全角化 */
function punctSegment(segment: string): string {
  return segment
    .replace(/(?<=[一-鿿㐀-䶿])[,]/g, '，')
    .replace(/(?<=[一-鿿㐀-䶿])[;]/g, '；')
    .replace(/(?<=[一-鿿㐀-䶿])[!]/g, '！')
    .replace(/(?<=[一-鿿㐀-䶿])[?]/g, '？')
    // 冒号只在中文后转：时间 3:30、http://、emoji 说明里的 ":)" 不动
    .replace(/(?<=[一-鿿㐀-䶿]):(?![/\\\d])/g, '：')
    // 句点只在「中文.中文」之间转：3.14、1.2 版本、缩写不动
    .replace(/(?<=[一-鿿㐀-䶿])\.(?=[一-鿿㐀-䶿])/g, '。')
    .replace(/(?<=[一-鿿㐀-䶿])\.{3}(?=[一-鿿\s]|$)/g, '…')
    // 直引号包着中文内容 → 弯引号（与 validate 的 ASCII_QUOTE 口径一致）
    .replace(/"([^"\n]*[一-鿿㐀-䶿][^"\n]*)"/g, '“$1”')
    .replace(/'([^'\n]*[一-鿿㐀-䶿][^'\n]*)'/g, '‘$1’')
    // 中文之间的连字符当破折号
    .replace(/(?<=[一-鿿㐀-䶿])\s?--?\s?(?=[一-鿿㐀-䶿])/g, '——')
}

/**
 * 正文半角标点 → 全角。代码块、行内代码、URL、链接/图片引用原样保留。
 *
 * 只处理「中文在前」的场景（与校验器同一口径），中英混排的
 * 「用 Python, 然后」这类逗号在英文后，不动，避免误伤。
 */
export function normalizePunctuation(text: string): string {
  let out = ''
  let cursor = 0
  PROTECT_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = PROTECT_RE.exec(text))) {
    out += punctSegment(text.slice(cursor, match.index)) + match[0]
    cursor = match.index + match[0].length
  }
  out += punctSegment(text.slice(cursor))
  return out
}

/** 纯文本标题启发式：带中文/章节式编号前缀的短行，视为 ## 小节标题 */
const NUMBERED_HEADING =
  /^(?:[一二三四五六七八九十]{1,3}[、．.]|第[一二三四五六七八九十0-9]{1,3}[章节回部分]|Part\s*[0-9]{1,3}|PART\s*[0-9]{1,3}|[0-9]{2}(?=\s))/

/** 剪存工具的元信息行（剔除用）：只认这几个不会出现在正文里的字段 */
const CLIP_META = /^(?:原文链接|本文链接|剪存时间|剪存工具|阅读原文)\s*[:：]/

/**
 * 纯文本 → Markdown 草稿。
 *
 * 标题判级采取保守策略：只有「编号前缀 + 短行 + 无句末标点」才升级为标题——
 * 「1.」形态按有序列表处理而不是标题（公众号正文里它几乎总是列表），
 * 「一、/第X章/01/Part N」才按中文排版惯例视为章节标题；（1）括号编号
 * 太像列表步骤，不动。全文没有编号标题时，文首孤立短行升 # 文章标题。
 */
export function normalizePlainText(raw: string): string {
  const text = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '')
  if (!text.trim()) return ''

  // 先标「结构保护区」：代码围栏内、::: 组件块内一行都不许动（标题判定、
  // 断行合并、列表规整、元信息剔除全跳过）——组件块的正文是「标题 | 说明」
  // 这类行级数据，合并行会直接毁掉结构（步骤条挤成一行只剩一步）。
  // 组件块单行写法（`:::toc` 后直接空行，toc/divider 无正文）自成一块。
  const all = text.split('\n')
  const protectedLine: boolean[] = all.map(() => false)
  {
    let fenceOpen = false
    let fenceMark = ''
    let blockOpen = false
    all.forEach((line, i) => {
      const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)
      if (fence && !fenceOpen && !blockOpen) {
        fenceOpen = true
        fenceMark = fence[1]
        protectedLine[i] = true
        return
      }
      if (fenceOpen) {
        protectedLine[i] = true
        if (line.trimStart().startsWith(fenceMark)) fenceOpen = false
        return
      }
      const open = /^ {0,3}:{3}[ \t]*([A-Za-z][\w-]*)/.exec(line)
      if (open && !blockOpen) {
        protectedLine[i] = true
        const selfClosed =
          /^(?:toc|divider)$/.test(open[1]) && (i + 1 >= all.length || !all[i + 1].trim())
        if (!selfClosed) blockOpen = true
        return
      }
      if (blockOpen) {
        protectedLine[i] = true
        if (/^ {0,3}:{3}[ \t]*$/.test(line)) blockOpen = false
      }
    })
  }

  // 剔除剪存元信息行（保护区外），lines 与 protected 此后严格同索引
  const lines: string[] = []
  const protectedFlags: boolean[] = []
  all.forEach((line, i) => {
    if (!protectedLine[i] && CLIP_META.test(line.trim())) return
    lines.push(line)
    protectedFlags.push(protectedLine[i])
  })

  // 1) 标题启发式：编号前缀短行 → ##
  const hasHeading = lines.some((l) => /^#{1,6}\s/.test(l))
  const isListItem = (line: string): boolean => /^\s*([-*·•>]|[0-9]+[、.)])/.test(line)
  const isHeadingCandidate = (i: number, line: string): boolean => {
    if (protectedFlags[i]) return false
    const t = line.trim()
    if (!t || t.length > 30 || SENTENCE_END.test(t)) return false
    if (isListItem(line)) return false
    return NUMBERED_HEADING.test(t)
  }
  const headingLevel = new Map<number, number>()
  lines.forEach((line, i) => {
    if (isHeadingCandidate(i, line)) headingLevel.set(i, 2)
  })
  // 文首孤立短行 → 文章标题（全文尚无 # 时）
  const firstIdx = lines.findIndex((l) => l.trim())
  if (!hasHeading && firstIdx >= 0 && !headingLevel.has(firstIdx)) {
    const t = lines[firstIdx].trim()
    const surrounded =
      (firstIdx === 0 || !lines[firstIdx - 1].trim()) &&
      firstIdx + 1 < lines.length &&
      !lines[firstIdx + 1].trim()
    if (t.length <= 30 && !SENTENCE_END.test(t) && !isListItem(lines[firstIdx]) && surrounded) {
      headingLevel.set(firstIdx, 1)
    }
  }

  // 2) 组装：标题加前缀、列表规整、硬断行合并
  const out: string[] = []
  const mergeable = (i: number): boolean => {
    const line = lines[i]
    if (protectedFlags[i] || headingLevel.has(i)) return false
    const t = line.trim()
    if (!t || /^\s{2,}/.test(line) || isListItem(line) || t.startsWith(':::')) return false
    return true
  }
  lines.forEach((line, i) => {
    const trimmed = line.trim()
    const level = headingLevel.get(i)
    if (level) {
      out.push(`${'#'.repeat(level)} ${trimmed}`)
      return
    }
    if (!trimmed) {
      out.push('')
      return
    }
    if (protectedFlags[i]) {
      out.push(line)
      return
    }
    // 列表规整：·/• 起头 → Markdown 列表；数字顿号「1、」→「1.」
    const bullet = /^\s*[-·•*]\s+(.*)$/.exec(line)
    if (bullet) {
      out.push(`- ${bullet[1].trim()}`)
      return
    }
    const ordered = /^\s*([0-9]+)[、.]\s+(.*)$/.exec(line)
    if (ordered) {
      out.push(`${ordered[1]}. ${ordered[2].trim()}`)
      return
    }
    // 硬断行合并：行尾无句末标点、下一行不带结构标记、且至少一侧是中文 → 同一段。
    // 只合并中文场景：英文断行常是诗/代码/表格，合并反而毁内容
    const prevIdx = i - 1
    const prevOut = out.length ? out[out.length - 1] : ''
    const canMerge =
      prevIdx >= 0 &&
      prevOut &&
      !prevOut.startsWith('#') &&
      !prevOut.startsWith('- ') &&
      !/^\d+\.\s/.test(prevOut) &&
      !prevOut.startsWith('>') &&
      !prevOut.startsWith('```') &&
      !SENTENCE_END.test(prevOut.trim()) &&
      mergeable(prevIdx) &&
      mergeable(i) &&
      (CJK.test(prevOut) || CJK.test(line))
    if (canMerge) {
      const joiner =
        CJK.test(prevOut.slice(-1)) && CJK.test(line.trim().charAt(0)) ? '' : ' '
      out[out.length - 1] = prevOut.trimEnd() + joiner + line.trim()
      return
    }
    out.push(line)
  })

  // 3) 块间统一空一行
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '')
}

/** 富文本里的链接协议白名单（与渲染层口径一致） */
function safeHref(href: string): string | null {
  const h = href.trim()
  return /^(https?:|mailto:|tel:|#)/i.test(h) ? h : null
}

/**
 * 富文本 HTML → Markdown。
 *
 * 语义映射（format-normalize「网页 / 富文本」节）：h1-6→#、strong→**、
 * em→*、code→反引号、a→[]()、img→![]()、li→列表、blockquote→>、
 * hr→---、表格→Markdown 表格、pre→围栏代码；样式属性、span 嵌套、
 * &nbsp; 一律剥掉。本地图片（blob:/data:）忽略，交给文件通道处理。
 */
export function extractRichText(html: string): string {
  if (!html.trim()) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('style,script,meta,link,title').forEach((el) => el.remove())

  const cleanText = (raw: string): string => raw.replace(/ /g, ' ').replace(/[ \t\n]+/g, ' ')

  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return cleanText(node.nodeValue ?? '')
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const kids = () => Array.from(el.childNodes).map(inline).join('')
    switch (tag) {
      case 'strong':
      case 'b': {
        const inner = kids().trim()
        return inner ? `**${inner}**` : ''
      }
      case 'em':
      case 'i': {
        const inner = kids().trim()
        return inner ? `*${inner}*` : ''
      }
      case 'code':
        return `\`${cleanText(el.textContent ?? '')}\``
      case 'a': {
        const href = safeHref(el.getAttribute('href') ?? '')
        const label = kids().trim()
        if (!label) return ''
        return href ? `[${label}](${href})` : label
      }
      case 'img': {
        const src = el.getAttribute('src') ?? el.getAttribute('data-src') ?? ''
        return /^https?:\/\//.test(src) ? `![](${src})` : ''
      }
      case 'br':
        return '\n'
      default:
        return kids()
    }
  }

  const block = (el: HTMLElement): string => {
    const tag = el.tagName.toLowerCase()
    const heading = /^h([1-6])$/.exec(tag)
    if (heading) {
      const t = Array.from(el.childNodes).map(inline).join('').trim()
      return t ? `${'#'.repeat(Number(heading[1]))} ${t}` : ''
    }
    switch (tag) {
      case 'p': {
        const t = Array.from(el.childNodes).map(inline).join('').trim()
        return t
      }
      case 'pre': {
        const code = el.querySelector('code')
        const t = (code?.textContent ?? el.textContent ?? '').replace(/\n+$/, '')
        return t ? '```\n' + t + '\n```' : ''
      }
      case 'blockquote': {
        const inner = Array.from(el.childNodes).map(inline).join('').trim()
        return inner
          ? inner
              .split('\n')
              .map((l) => `> ${l.trim()}`.trimEnd())
              .join('\n')
          : ''
      }
      case 'hr':
        return '---'
      case 'ul':
      case 'ol': {
        const items = Array.from(el.children)
          .filter((child) => child.tagName.toLowerCase() === 'li')
          .map((li, index) => {
            const t = Array.from(li.childNodes)
              .map((n) => (n.nodeType === Node.ELEMENT_NODE && ['ul', 'ol'].includes((n as HTMLElement).tagName.toLowerCase()) ? '' : inline(n)))
              .join('')
              .trim()
            const nested = Array.from(li.children)
              .filter((c) => ['ul', 'ol'].includes(c.tagName.toLowerCase()))
              .map((c) => block(c as HTMLElement))
              .filter(Boolean)
              .join('\n')
            const marker = tag === 'ol' ? `${index + 1}.` : '-'
            return [t ? `${marker} ${t}` : '', nested].filter(Boolean).join('\n')
          })
          .filter(Boolean)
        return items.join('\n')
      }
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr')).map((tr) =>
          Array.from(tr.querySelectorAll('th,td')).map((cell) =>
            Array.from(cell.childNodes).map(inline).join('').trim().replace(/\|/g, '／'),
          ),
        )
        if (!rows.length) return ''
        const width = Math.max(...rows.map((r) => r.length))
        const pad = (r: string[]) => {
          const cells = [...r]
          while (cells.length < width) cells.push('')
          return cells
        }
        const head = pad(rows[0])
        const sep = head.map(() => '---')
        const bodyRows = rows.slice(1).map(pad)
        return ['| ' + head.join(' | ') + ' |', '| ' + sep.join(' | ') + ' |', ...bodyRows.map((r) => '| ' + r.join(' | ') + ' |')].join('\n')
      }
      case 'img': {
        const src = el.getAttribute('src') ?? ''
        return /^https?:\/\//.test(src) ? `![](${src})` : ''
      }
      default: {
        // 容器标签：内部有块级就按块级展开，否则当段落
        const hasBlockChild = Array.from(el.children).some((c) =>
          /^(p|div|section|article|h[1-6]|ul|ol|blockquote|pre|table|hr)$/i.test(c.tagName),
        )
        if (hasBlockChild) {
          return Array.from(el.childNodes)
            .map((n) => (n.nodeType === Node.ELEMENT_NODE ? block(n as HTMLElement) : inline(n)))
            .filter((s) => s.trim())
            .join('\n\n')
        }
        return Array.from(el.childNodes).map(inline).join('').trim()
      }
    }
  }

  const blocks: string[] = []
  const collect = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = cleanText(node.nodeValue ?? '')
      if (t.trim()) blocks.push(t.trim())
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (/^(p|div|section|article|h[1-6]|ul|ol|blockquote|pre|table|hr|figure)$/.test(tag)) {
      const rendered = block(el)
      if (rendered.trim()) blocks.push(rendered.trim())
      return
    }
    const rendered = inline(el)
    if (rendered.trim()) blocks.push(rendered.trim())
  }
  Array.from(doc.body.childNodes).forEach(collect)

  return blocks
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 粘贴内容长成什么样时按富文本处理 */
const RICH_BLOCK_RE = /<(p|div|section|article|h[1-6]|ul|ol|blockquote|pre|table|hr|figure)[\s>]/i

/**
 * 粘贴归一化主入口：HTML 走富文本转换，纯文本走标题/断行整理，
 * 最后统一全角标点。返回结果可直接写进编辑器。
 */
export function normalizePastedText(raw: string): string {
  const isRich = /<\/?[a-zA-Z]/.test(raw) && RICH_BLOCK_RE.test(raw)
  const draft = isRich ? extractRichText(raw) : normalizePlainText(raw)
  return normalizePunctuation(draft)
}

export function getImageFiles(data: DataTransfer | null): File[] {
  if (!data) return []
  const files: File[] = []
  if (data.items && data.items.length) {
    for (const item of Array.from(data.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
  }
  if (!files.length && data.files?.length) {
    for (const file of Array.from(data.files)) {
      if (file.type.startsWith('image/')) files.push(file)
    }
  }
  return files
}
