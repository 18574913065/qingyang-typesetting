import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { EditorPane, type EditorCommands, type EditorHistoryState } from '@/components/EditorPane'
import { AiSearchBody, AiSearchDialog } from '@/components/AiSearchDialog'
// 生图功能暂时下线（相关代码已注释，需要时恢复）
// import { AiImageBody, AiImageDialog } from '@/components/AiImageDialog'
import { MobileTabBar, Navbar, type MobileTab } from '@/components/Navbar'
import { OnboardingTour, type TourStep } from '@/components/OnboardingTour'
import { MaterialPanelBody } from '@/components/MaterialPanel'
import { PreviewPane } from '@/components/PreviewPane'
import { SettingsDialog, type SettingsSavePayload } from '@/components/SettingsDialog'
import { SidePanel, type ContentTab, type SidePanelTab } from '@/components/SidePanel'
import { TemplatePanelBody } from '@/components/TemplatePanel'
import { HelpDialog } from '@/components/HelpDialog'
import { ThemePanel, ThemePanelBody } from '@/components/ThemePanel'
import { ConfirmDialog } from '@/components/ui/confirm'
import { Toast, type ToastAction, type ToastKind, type ToastMessage } from '@/components/ui/toast'
import { WorkspaceBar, type ViewMode } from '@/components/WorkspaceBar'
import { useLocalStorage } from '@/hooks/useLocalStorage'
import { useScrollSync } from '@/hooks/useScrollSync'
import { getKit, isKitId, loadKit, KIT_NAMES, type KitTheme } from '@/lib/kit'
import { getSkin, loadSkin, type TemplateSkin } from '@/lib/skins'
import type { Anchor, Material } from '@/lib/blocks'
import {
  anchorMatches,
  composeSegment,
  parseBlocks,
  replaceImageRef,
  replaceLineRange,
  verifyChanges,
  verifyFidelity,
  type VerifyChange,
  type VerifyResult,
} from '@/lib/blocks'
import type { TemplateMeta } from '@/lib/templates'
import {
  aiFormat,
  isAiReady,
  loadAiConfig,
  saveAiConfig,
  type AiConfig,
  type AiFormatResult,
} from '@/lib/ai'
import { SKILLS, getSkill, type SkillId } from '@/lib/skills'
import { lintMarkdownSource, lintRenderedHtml, lintSummary } from '@/lib/validate'
import { copyHtml } from '@/lib/clipboard'
import {
  createDraftId,
  extractDraftTitle,
  loadDraftState,
  saveDraftState,
  type Draft,
} from '@/lib/drafts'
import { exportMarkdown, exportWordDocx } from '@/lib/export'
import {
  listImages,
  makeVisionThumb,
  putImage,
  saveImageFile,
  setImageRemoteUrl,
  type StoredImage,
} from '@/lib/images'
import { renderArticle } from '@/lib/render'
import { SAMPLE_ARTICLE } from '@/lib/samples'
import { applyTweaks, getTheme, type TypographyTweaks } from '@/lib/themes'
import { cn } from '@/lib/utils'
import {
  isUploadReady,
  loadUploadConfig,
  saveUploadConfig,
  uploadImage,
  type UploadConfig,
} from '@/lib/upload'

const CONTENT_KEY = 'wx-typeset.content'
const THEME_KEY = 'wx-typeset.theme'
const TWEAKS_KEY = 'wx-typeset.tweaks'
/**
 * 用户手动调过的行距/段距字段。套模板会整份替换微调，这里单独记一笔，
 * 让「我自己调过的行距」不被模板覆盖（见 mergeTemplateTweaks）。
 */
const PINNED_SPACING_KEY = 'wx-typeset.pinned-spacing.v1'
/** 面板里露出的两个间距参数；锁定逻辑只关心它们 */
const SPACING_KEYS = ['lineHeight', 'paraSpacing'] as const
type SpacingKey = (typeof SPACING_KEYS)[number]
const VIEW_MODE_KEY = 'wx-typeset.view-mode'
/**
 * 分步引导是否完成（跳过也算完成），记在本地避免重复弹出。
 * 带版本号：换版本时递增，可让看过旧版的老用户重新看一次引导。
 * v3：引导按「粘贴归一化 → AI 技能 → 样式 → 工作条 → 预览 → 复制」新流程重写。
 */
const TOUR_KEY = 'wx-typeset.tour-done.v3'
const SIDE_PANEL_KEY = 'wx-typeset.side-panel'
const KIT_KEY = 'wx-typeset.kit'
/**
 * 版式原色开关。产品默认已翻转为「版式原色优先」（选版式即用它的设计色系，
 * 配色只管正文）——旧 key 里的存值分不清「默认写入的 false」和「用户主动
 * 选的跟随配色」，换新 key 重新开始。
 */
const KIT_OWN_COLORS_KEY = 'wx-typeset.kit-own-colors.v2'
/** 模板结构皮肤 id：和正文一起持久化，刷新后结构不退回标准组件 */
const SKIN_KEY = 'wx-typeset.template-skin'

/**
 * 内置示例图：默认文章里的图片块靠它们显示真图。
 * 只灌注一次（DEMO_SEED_KEY 记账），用户自己删掉后不会被反复塞回来。
 */
const DEMO_SEED_KEY = 'wx-typeset.demo-images.v1'
const DEMO_IMAGES = [
  { id: 'demo-desk', file: `${import.meta.env.BASE_URL}demo/writing-desk.jpg`, name: '书写桌面' },
  { id: 'demo-magazine', file: `${import.meta.env.BASE_URL}demo/magazine-spread.jpg`, name: '杂志内页' },
] as const

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取示例图失败'))
    reader.readAsDataURL(blob)
  })
}

function probeImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const probe = new Image()
    probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight })
    probe.onerror = () => resolve({ width: 0, height: 0 })
    probe.src = dataUrl
  })
}

/** 首次打开时把内置示例图写进图片库，返回新增的那部分 */
async function seedDemoImages(
  existing: Record<string, StoredImage>,
): Promise<Record<string, StoredImage>> {
  if (localStorage.getItem(DEMO_SEED_KEY)) return {}
  const added: Record<string, StoredImage> = {}
  for (const item of DEMO_IMAGES) {
    if (existing[item.id]) continue
    try {
      const response = await fetch(item.file)
      if (!response.ok) continue
      const blob = await response.blob()
      const dataUrl = await readAsDataUrl(blob)
      const { width, height } = await probeImageSize(dataUrl)
      const stored: StoredImage = {
        id: item.id,
        name: item.name,
        mime: blob.type || 'image/jpeg',
        dataUrl,
        width,
        height,
        size: Math.round((dataUrl.length * 3) / 4),
        createdAt: Date.now(),
      }
      await putImage(stored)
      added[item.id] = stored
    } catch {
      // 示例图只是锦上添花，拿不到就退化成占位框，不打扰用户
    }
  }
  localStorage.setItem(DEMO_SEED_KEY, '1')
  return added
}

/** 首次打开时用的主题：渐变标题。只在本地没有记录时生效，用户换过就跟着用户走 */
const DEFAULT_THEME_ID = 'gradient-title'

/** 桌面端分步引导：按「排版 → 美化 → 编辑 → 预览 → 发布」的操作顺序 */
const TOUR_STEPS: TourStep[] = [
  {
    target: '[data-tour="tour-editor"]',
    title: '① 粘贴文章，自动归一化',
    body: '这里是 Markdown 源码，也是唯一的内容源。纯文本、网页富文本贴进来会自动整理：合并断行、识别小标题、规范标点，落地就是标准版；改字改标题，右侧预览实时同步。',
    placement: 'right',
  },
  {
    target: '[data-tour="tour-ai"]',
    title: '② AI 排版，选一个技能',
    body: '「结构重排」按文章类型装配组件（步骤条、提示卡、数据卡……），并自动配一套版式与配色；「智能排版」只轻整理结构、不放组件。原文一字不改，有改动先弹对照确认。',
    placement: 'bottom',
  },
  {
    target: '[data-tour="tour-panel"]',
    title: '③ 挑样式、插素材',
    body: '「样式」换配色与版式（版式一般由技能自动选，也能手动换）；「素材」点插结构组件；「内容」套整稿模板或 AI 找稿。',
    placement: 'right',
  },
  {
    target: '[data-tour="tour-workspace"]',
    title: '④ 工作条：撤销、草稿与版式',
    body: '撤销重做、草稿切换、编辑/并排/预览视图都在这一条上。版式生效时这里显示「版式 · X」，点旁边的 ✕ 一键回到标准版式。',
    placement: 'bottom',
  },
  {
    target: '[data-tour="tour-preview"]',
    title: '⑤ 点选预览直接改',
    body: '预览里的段落点一下就能就地编辑并回写源码；组件块点击会跳转到对应源码行。',
    placement: 'left',
  },
  {
    target: '[data-tour="tour-copy"]',
    title: '⑥ 复制到公众号',
    body: '排版满意后点这里，复制带内联样式的完整内容（复制前自动做平台合规校验），粘贴进公众号编辑器即可发布。',
    placement: 'bottom',
  },
]

type SettingsTab = 'ai' // | 'images'

function normalizeViewMode(value: unknown): ViewMode {
  return value === 'edit' || value === 'preview' || value === 'split' ? value : 'split'
}

export default function App() {
  const [content, setContent] = useLocalStorage<string>(CONTENT_KEY, SAMPLE_ARTICLE)
  const [draftState, setDraftState] = useState<{ drafts: Draft[]; activeId: string }>(() =>
    loadDraftState(content),
  )
  const [themeId, setThemeId] = useLocalStorage<string>(THEME_KEY, DEFAULT_THEME_ID)
  const [tweaks, setTweaks] = useLocalStorage<TypographyTweaks>(TWEAKS_KEY, {})
  const [pinnedSpacing, setPinnedSpacing] = useLocalStorage<SpacingKey[]>(PINNED_SPACING_KEY, [])
  const [viewMode, setViewMode] = useLocalStorage<ViewMode>(VIEW_MODE_KEY, 'split')
  const [history, setHistory] = useState<EditorHistoryState>({ undo: false, redo: false })
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => loadAiConfig())
  const [uploadConfig, setUploadConfig] = useState<UploadConfig>(() => loadUploadConfig())
  const [kitId, setKitId] = useLocalStorage<string | undefined>(KIT_KEY, undefined)
  const [kitOwnColors, setKitOwnColors] = useLocalStorage<boolean>(KIT_OWN_COLORS_KEY, true)
  const [kit, setKit] = useState<KitTheme | undefined>(() => getKit(kitId))
  // 模板自带的结构皮肤：优先级高于主题面板选的版式，套用模板时设置
  const [skinId, setSkinId] = useLocalStorage<string | undefined>(SKIN_KEY, undefined)
  const [templateSkin, setTemplateSkin] = useState<TemplateSkin | undefined>(() => getSkin(skinId))
  const activeKit = templateSkin ?? kit
  const [images, setImages] = useState<Record<string, StoredImage>>({})
  const [showSettings, setShowSettings] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('ai')
  const [aiBusy, setAiBusy] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [copying, setCopying] = useState(false)
  const [mobileTab, setMobileTab] = useState<MobileTab>('edit')
  const [isDesktop, setIsDesktop] = useState(() =>
    window.matchMedia('(min-width: 1024px)').matches,
  )
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const [showThemeDrawer, setShowThemeDrawer] = useState(false)
  const [showAiSearch, setShowAiSearch] = useState(false)
  /** 待确认的模板：正文非空时先弹确认，避免误点覆盖 */
  const [pendingTemplate, setPendingTemplate] = useState<TemplateMeta | null>(null)
  /** AI 结果没通过保真校验时先挂起，由用户决定要不要应用 */
  const [pendingAi, setPendingAi] = useState<{
    result: AiFormatResult
    skillName: string
    report: VerifyResult
  } | null>(null)
  // 生图功能暂时下线
  // const [showAiImage, setShowAiImage] = useState(false)
  // const [aiImageText, setAiImageText] = useState('')
  // const [aiImageNonce, setAiImageNonce] = useState(0)
  // 桌面端左侧面板：默认展开，可手动收起；状态持久化到本地
  // 兼容旧结构：旧的 tab 'template'/'search' 迁移为 content + 对应子 tab；'theme'/'material' 原样保留
  type PanelState = { open: boolean; tab: SidePanelTab; contentTab: ContentTab }
  type LegacyPanel = { open?: boolean; tab?: string; contentTab?: ContentTab }
  const normalizePanel = (raw: LegacyPanel | null): PanelState => {
    const tab = raw?.tab
    if (tab === 'material') return { open: raw?.open ?? true, tab: 'material', contentTab: raw?.contentTab ?? 'template' }
    if (tab === 'template' || tab === 'search')
      return { open: raw?.open ?? true, tab: 'content', contentTab: tab }
    if (tab === 'content')
      return { open: raw?.open ?? true, tab: 'content', contentTab: raw?.contentTab ?? 'template' }
    return { open: raw?.open ?? true, tab: 'theme', contentTab: raw?.contentTab ?? 'template' }
  }
  const [sidePanel, setSidePanel] = useLocalStorage<PanelState>(
    SIDE_PANEL_KEY,
    { open: true, tab: 'theme', contentTab: 'template' },
  )
  const panelState = normalizePanel(sidePanel)
  const panelTab: SidePanelTab = panelState.tab
  const contentTab: ContentTab = panelState.contentTab
  // 生图功能暂时下线
  // const aiInsertRef = useRef<((text: string) => void) | null>(null)
  // const selectionGetterRef = useRef<(() => string) | null>(null)
  const toastId = useRef(0)
  const editorRef = useRef<EditorCommands | null>(null)
  const safeViewMode = normalizeViewMode(viewMode)

  // 正文变化时同步到当前激活的本地草稿
  useEffect(() => {
    setDraftState((prev) => {
      const idx = prev.drafts.findIndex((d) => d.id === prev.activeId)
      if (idx === -1) return prev
      const current = prev.drafts[idx]
      if (current.content === content) return prev
      const nextDrafts = [...prev.drafts]
      nextDrafts[idx] = {
        ...current,
        content,
        title: extractDraftTitle(content),
        updatedAt: Date.now(),
      }
      saveDraftState(nextDrafts, prev.activeId)
      return { ...prev, drafts: nextDrafts }
    })
  }, [content])

  const handleSelectDraft = useCallback(
    (id: string) => {
      if (id === draftState.activeId) return
      const target = draftState.drafts.find((d) => d.id === id)
      if (!target) return
      saveDraftState(draftState.drafts, id)
      setDraftState((prev) => ({ ...prev, activeId: id }))
      setContent(target.content)
    },
    [draftState, setContent],
  )

  const handleCreateDraft = useCallback(() => {
    const newDraft: Draft = {
      id: createDraftId(),
      title: '未命名草稿',
      content: '',
      updatedAt: Date.now(),
    }
    const nextDrafts = [newDraft, ...draftState.drafts]
    saveDraftState(nextDrafts, newDraft.id)
    setDraftState({ drafts: nextDrafts, activeId: newDraft.id })
    setContent('')
  }, [draftState.drafts, setContent])

  const handleDeleteDraft = useCallback(
    (id: string) => {
      if (draftState.drafts.length <= 1) return
      const nextDrafts = draftState.drafts.filter((d) => d.id !== id)
      const nextActive =
        draftState.activeId === id ? nextDrafts[0].id : draftState.activeId
      saveDraftState(nextDrafts, nextActive)
      setDraftState({ drafts: nextDrafts, activeId: nextActive })
      if (draftState.activeId === id) {
        setContent(nextDrafts[0].content)
      }
    },
    [draftState, setContent],
  )

  const theme = useMemo(() => getTheme(themeId), [themeId])
  const styledTheme = useMemo(() => applyTweaks(theme, tweaks), [theme, tweaks])

  /**
   * 版式微调落库，同时维护「行距/段距锁定」：
   * - 面板里新增或改动了间距 → 记入锁定，之后套模板保留；
   * - 面板里删掉了某项（「跟随主题」或整块重置）→ 解除锁定。
   * 模板自己写入的微调不走这里，所以不会被误锁。
   */
  const handleTweaksChange = useCallback(
    (next: TypographyTweaks) => {
      setPinnedSpacing((prev) => {
        const pins = new Set(prev)
        for (const key of SPACING_KEYS) {
          if (next[key] === undefined) pins.delete(key)
          else if (next[key] !== tweaks[key]) pins.add(key)
        }
        const list = [...pins]
        return list.length === prev.length && prev.every((key) => pins.has(key)) ? prev : list
      })
      setTweaks(next)
    },
    [tweaks, setTweaks, setPinnedSpacing],
  )

  /**
   * 套模板时合并微调：模板决定整篇版式，但不覆盖用户手动调过的行距/段距。
   * 锁定值从当前 tweaks 里取——用户调整后一直留在那儿，模板替换时再带回来。
   */
  const mergeTemplateTweaks = useCallback(
    (template: TemplateMeta): TypographyTweaks => {
      const next: TypographyTweaks = { ...(template.tweaks ?? {}) }
      for (const key of SPACING_KEYS) {
        const value = tweaks[key]
        if (pinnedSpacing.includes(key) && value !== undefined) next[key] = value
      }
      return next
    },
    [pinnedSpacing, tweaks],
  )

  /** 解除行距/段距的手动锁定，交还给主题；只删锁过的字段，别误伤模板的其它微调 */
  const handleResetSpacing = useCallback(() => {
    const next: TypographyTweaks = { ...tweaks }
    for (const key of pinnedSpacing) delete next[key]
    setPinnedSpacing([])
    setTweaks(next)
  }, [pinnedSpacing, setPinnedSpacing, setTweaks, tweaks])

  // kit 版式按需加载：标准版式不发任何请求，切到某套才 fetch 对应 JSON
  useEffect(() => {
    if (!kitId || !isKitId(kitId)) {
      setKit(undefined)
      return
    }
    const hit = getKit(kitId)
    if (hit) {
      setKit(hit)
      return
    }
    let cancelled = false
    loadKit(kitId)
      .then((loaded) => {
        if (!cancelled) setKit(loaded)
      })
      .catch(() => {
        if (!cancelled) {
          setKit(undefined)
          setKitId(undefined)
        }
      })
    return () => {
      cancelled = true
    }
  }, [kitId, setKitId])

  // 模板皮肤同样按需加载：本地只存 id，刷新后按 id 重新拉 JSON
  useEffect(() => {
    if (!skinId) {
      setTemplateSkin(undefined)
      return
    }
    const hit = getSkin(skinId)
    if (hit) {
      setTemplateSkin(hit)
      return
    }
    let cancelled = false
    loadSkin(skinId)
      .then((loaded) => {
        if (!cancelled) setTemplateSkin(loaded)
      })
      .catch(() => {
        if (!cancelled) setTemplateSkin(undefined)
      })
    return () => {
      cancelled = true
    }
  }, [skinId])
  // 左右联动常开：藏起来的开关没人会去改，不如省掉一个控件
  const handleScrollSync = useScrollSync(true)

  // 是否允许启动分步引导：仅桌面端、且没看完当前版本
  const canStartTour = useCallback(
    () =>
      window.matchMedia('(min-width: 1024px)').matches && !localStorage.getItem(TOUR_KEY),
    [],
  )

  // 延迟启动，等主界面锚点渲染完成后再高亮
  const startTour = useCallback(
    (delay = 120) => {
      if (!canStartTour()) return
      return window.setTimeout(() => setShowTour(true), delay)
    },
    [canStartTour],
  )

  // 首次进入工作台且没看过本版引导 → 直接进分步引导（不依赖欢迎弹窗）
  useEffect(() => {
    const timer = startTour(600)
    return () => window.clearTimeout(timer)
  }, [startTour])

  useEffect(() => {
    const stored = localStorage.getItem(CONTENT_KEY)
    if (stored === null) return
    try {
      const parsed = JSON.parse(stored)
      if (typeof parsed !== 'string' || !parsed.trim()) setContent(SAMPLE_ARTICLE)
    } catch {
      setContent(SAMPLE_ARTICLE)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 完成或跳过引导都写入本地标记，后续不再自动弹出 */
  const finishTour = useCallback(() => {
    localStorage.setItem(TOUR_KEY, '1')
    setShowTour(false)
  }, [])

  // 桌面端与移动端只渲染一套实例，避免双份 CodeMirror 和预览 DOM
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setIsDesktop(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const dismissToast = useCallback(() => setToast(null), [])

  useEffect(() => {
    let active = true
    // 先读库里已有的图，再灌示例图，最后一次性写入 state：
    // 两条独立的异步链会互相覆盖，必须串起来
    void (async () => {
      const list = await listImages()
      if (!active) return
      const loaded = Object.fromEntries(list.map((image) => [image.id, image]))
      const seeded = await seedDemoImages(loaded)
      if (!active) return
      setImages({ ...loaded, ...seeded })
    })()
    return () => {
      active = false
    }
  }, [])

  const imageMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const [id, image] of Object.entries(images)) {
      map[id] = image.remoteUrl || image.dataUrl
    }
    return map
  }, [images])

  /** 占位选图浮层要的是数组，按对象每次重算会让浮层白刷一遍，这里 memo 住 */
  const imageList = useMemo(() => Object.values(images), [images])

  // 预览渲染走低优先级，避免长文输入时被 marked 解析阻塞
  const deferredContent = useDeferredValue(content)
  const wordCount = useMemo(() => content.replace(/\s/g, '').length, [content])

  const { html, anchors } = useMemo(
    () => renderArticle(deferredContent, styledTheme, {
      imageMap, imagesPerRow: 1, anchors: true, kit: activeKit,
      kitOwnColors: templateSkin ? true : kitOwnColors,
    }),
    [deferredContent, styledTheme, imageMap, activeKit, templateSkin, kitOwnColors],
  )

  const referencedImageIds = useMemo(
    () =>
      Array.from(
        new Set(
          Array.from(content.matchAll(/wx-img:([A-Za-z0-9-]+)/g)).map((match) => match[1]),
        ),
      ),
    [content],
  )

  const pendingImageIds = useMemo(
    () => referencedImageIds.filter((id) => images[id] && !images[id].remoteUrl),
    [referencedImageIds, images],
  )

  const notify = useCallback(
    (kind: ToastKind, text: string, options?: { action?: ToastAction; duration?: number }) => {
      toastId.current += 1
      setToast({ id: toastId.current, kind, text, ...options })
    },
    [],
  )

  const handleInsertDraft = useCallback(
    (markdown: string, mode: 'replace' | 'append') => {
      if (mode === 'append') {
        setContent((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${markdown}` : markdown))
      } else {
        setContent(markdown)
      }
      notify('success', '初稿已填入编辑器，修改后即可 AI 排版')
    },
    [notify, setContent],
  )

  const openSidePanel = useCallback(
    (tab: SidePanelTab, sub?: ContentTab) => {
      const base = normalizePanel(sidePanel)
      setSidePanel({
        open: true,
        tab,
        contentTab: sub ?? base.contentTab,
      })
    },
    [setSidePanel, sidePanel],
  )

  const toggleSidePanel = useCallback(
    (tab: SidePanelTab, sub?: ContentTab) => {
      setSidePanel((prev) => {
        const base = normalizePanel(prev)
        const nextTab = sub ?? base.contentTab
        const same = base.open && base.tab === tab && (tab !== 'content' || base.contentTab === nextTab)
        return same
          ? { ...base, open: false }
          : { open: true, tab, contentTab: nextTab }
      })
    },
    [setSidePanel],
  )

  const collapseSidePanel = useCallback(() => {
    setSidePanel((prev) => ({ ...normalizePanel(prev), open: false }))
  }, [setSidePanel])

  const handleThemeEntry = useCallback(() => {
    if (isDesktop) toggleSidePanel('theme')
    else setShowThemeDrawer(true)
  }, [isDesktop, toggleSidePanel])

  const handleSearchEntry = useCallback(() => {
    if (isDesktop) toggleSidePanel('content', 'search')
    else setShowAiSearch(true)
  }, [isDesktop, toggleSidePanel])

  const handleInsertMaterial = useCallback(
    (material: Material) => {
      const commands = editorRef.current
      if (!commands) {
        notify('info', '编辑器还没准备好，稍后再点一次')
        return
      }
      if (!isDesktop) setMobileTab('edit')
      commands.insertBlock({ text: material.sample, select: material.select })
      notify('success', `已插入「${material.name}」，改写选中文字即可，可继续点下一个`)
    },
    [isDesktop, notify],
  )

  const applyTemplate = useCallback(
    (template: TemplateMeta) => {
      // 撤销要把正文、主题、微调、皮肤一起退回去，先把套用前的状态记下来
      const prevThemeId = themeId
      const prevTweaks = tweaks
      const prevSkinId = skinId
      const prevKitId = kitId
      const restoreLook = () => {
        setThemeId(prevThemeId)
        setTweaks(prevTweaks)
        setSkinId(prevSkinId)
        setKitId(prevKitId)
      }

      // 皮肤与「版式」互斥：套用带皮肤的模板时清掉旧的版式选择，
      // 否则主题面板显示的版式与实际渲染的结构对不上。
      // 只存 id，具体 JSON 交给加载 effect，刷新后也能复原。
      const applySkin = (id?: string) => {
        setKitId(undefined)
        setSkinId(id)
      }

      const commands = editorRef.current
      if (!commands) {
        setContent(template.content)
        setThemeId(template.themeId)
        setTweaks(mergeTemplateTweaks(template))
        applySkin(template.skinId)
        notify('success', `已套用「${template.name}」模板与配套主题`)
        return
      }

      commands.replaceAll(template.content)
      setThemeId(template.themeId)
      setTweaks(mergeTemplateTweaks(template))
      applySkin(template.skinId)

      // 提示停留 30 秒并带撤销：正文走编辑器撤销，主题与微调单独回退
      notify(
        'success',
        `已套用「${template.name}」与「${getTheme(template.themeId).name}」主题`,
        {
          duration: 30000,
          action: {
            label: '撤销',
            onClick: () => {
              // 直接用手上这份实例，别在回调里再读 ref：
              // 提示条渲染期间可能经历重挂载，ref 未必还是这一刻的对象
              try {
                commands.undo()
              } finally {
                restoreLook()
              }
            },
          },
        },
      )
    },
    [kitId, mergeTemplateTweaks, notify, setContent, setKitId, setSkinId, setThemeId, setTweaks, skinId, themeId, tweaks],
  )

  const handleApplyTemplate = useCallback(
    (template: TemplateMeta) => {
      // 空白文档直接套用；已有内容先确认，别让人一个误点丢掉整篇
      if (content.trim()) {
        setPendingTemplate(template)
        return
      }
      applyTemplate(template)
    },
    [applyTemplate, content],
  )

  // const handleSelectionReady = useCallback((get: () => string) => {
  //   selectionGetterRef.current = get
  // }, [])

  // 生图功能暂时下线
  // const handleOpenAiImage = useCallback(
  //   (selectedText: string) => {
  //     setAiImageText(selectedText)
  //     setAiImageNonce((prev) => prev + 1)
  //     if (isDesktop) {
  //       openSidePanel('image')
  //       return
  //     }
  //     if (!selectedText.trim()) {
  //       notify('info', '请先在编辑器中选中一段文字，再点生图')
  //       return
  //     }
  //     setShowAiImage(true)
  //   },
  //   [isDesktop, notify, openSidePanel],
  // )

  // 面板标签切换直接走 openSidePanel；恢复生图 tab 时，需在切换处补回选区快照逻辑
  // （参考下方注释掉的 handleOpenAiImage / handleSelectionReady）

  const handleAddImages = useCallback(
    async (files: File[]) => {
      if (!files.length) return []
      setImageBusy(true)
      const tokens: string[] = []
      try {
        for (const file of files) {
          const stored = await saveImageFile(file)
          setImages((prev) => ({ ...prev, [stored.id]: stored }))
          const alt = (stored.name || '图片').replace(/[[\]]/g, '')
          tokens.push(`![${alt}](wx-img:${stored.id})`)
        }
        if (tokens.length) notify('success', `已插入 ${tokens.length} 张图片`)
      } catch (error) {
        notify('error', error instanceof Error ? error.message : '图片处理失败')
      } finally {
        setImageBusy(false)
      }
      return tokens
    },
    [notify],
  )

  // 生图功能暂时下线
  // const handleInsertAiImage = useCallback(
  //   async (file: File) => {
  //     const tokens = await handleAddImages([file])
  //     const token = tokens[0]
  //     if (!token) return
  //     aiInsertRef.current?.(token)
  //     notify('success', '配图已插入到选区之后')
  //   },
  //   [handleAddImages, notify],
  // )

  const resolveImagesForCopy = useCallback(async () => {
    if (!pendingImageIds.length) return imageMap
    if (!isUploadReady(uploadConfig)) return imageMap

    notify('loading', `正在上传 ${pendingImageIds.length} 张图片…`)
    const nextMap = { ...imageMap }
    let failed = 0
    let lastError = ''

    for (const id of pendingImageIds) {
      const image = images[id]
      if (!image) continue
      try {
        const url = await uploadImage(image.dataUrl, image.name, uploadConfig)
        await setImageRemoteUrl(id, url)
        setImages((prev) =>
          prev[id] ? { ...prev, [id]: { ...prev[id], remoteUrl: url } } : prev,
        )
        nextMap[id] = url
      } catch (error) {
        failed += 1
        lastError = error instanceof Error ? error.message : '图片上传失败'
      }
    }

    if (failed > 0) {
      notify('error', `${failed} 张图片上传失败：${lastError}`)
    } else {
      notify('success', '图片已上传，可直接复制到公众号')
    }
    return nextMap
  }, [imageMap, images, notify, pendingImageIds, uploadConfig])

  const handleCopy = useCallback(async () => {
    if (!content.trim()) return
    setCopying(true)
    try {
      const map = await resolveImagesForCopy()
      const result = renderArticle(content, styledTheme, { imageMap: map, imagesPerRow: 1, kit: activeKit, kitOwnColors: templateSkin ? true : kitOwnColors })
      // 合规校验兜底：只拦 ERROR（会被公众号过滤的写法）；
      // 半角标点等 WARNING 不在复制链路吵——正文按 C1 保留用户原文，改不改由用户定
      const lint = lintRenderedHtml(result.html, { punctuation: false })
      const ok = await copyHtml(result.html, result.plain)
      if (ok) {
        const risk = lint.errors.length
          ? `（校验提示 ${lint.errors.length} 处合规风险：${lint.errors[0]}）`
          : ''
        notify(lint.errors.length ? 'info' : 'success', `已复制，粘贴到公众号编辑器即可保留样式${risk}`)
      } else {
        notify('error', '复制失败，请手动长按预览内容选择复制')
      }
    } finally {
      setCopying(false)
    }
  }, [content, notify, resolveImagesForCopy, styledTheme, activeKit, templateSkin, kitOwnColors])

  const handleExportWord = useCallback(async () => {
    if (!content.trim()) return
    try {
      const map = await resolveImagesForCopy()
      const result = renderArticle(content, styledTheme, { imageMap: map, imagesPerRow: 1, kit: activeKit, kitOwnColors: templateSkin ? true : kitOwnColors })
      notify('success', `已导出 ${await exportWordDocx(result.html, content)}`)
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Word 导出失败')
    }
  }, [content, notify, resolveImagesForCopy, styledTheme, activeKit, templateSkin, kitOwnColors])

  const handleExportMarkdown = useCallback(() => {
    if (!content.trim()) return
    notify('success', `已导出 ${exportMarkdown(content)}`)
  }, [content, notify])

  /**
   * 把 AI 结果落到编辑器。
   *
   * 走 `replaceAll`（CodeMirror 事务）而不是 `setContent`：整篇替换在撤销栈里
   * 只是一条普通记录，Ctrl+Z 一次就回到排版前，和套用模板的行为一致。
   * 编辑器已卸载（移动端停在预览页）时 `replaceAll` 会返回 false，退回字符串写入。
   */
  const applyAiResult = useCallback(
    (result: AiFormatResult, skillName: string, report?: VerifyResult) => {
      const commands = editorRef.current
      const before = content

      const viaEditor = commands ? commands.replaceAll(result.markdown) : false
      if (!viaEditor) setContent(result.markdown)
      if (result.themeId) setThemeId(result.themeId)
      // 版式：结构重排的 <<<KIT:>>> 推荐。先验 id 再应用，standard = 回标准版式；
      // 与套模板同款互斥——换版式清掉模板皮肤，否则状态与实际渲染对不上。
      let kitHint = ''
      if (result.kitId === 'standard') {
        setKitId(undefined)
        setSkinId(undefined)
        kitHint = '（版式：标准）'
      } else if (result.kitId && isKitId(result.kitId)) {
        setKitId(result.kitId)
        setSkinId(undefined)
        kitHint = `（版式：${KIT_NAMES[result.kitId]}）`
      }
      // 写入必须早于切页签：移动端切到预览后编辑器就卸载了
      setMobileTab('preview')

      const issues = parseBlocks(result.markdown).issues
      const issueHint = issues.length
        ? `（${issues.length} 处组件语法有问题，预览里按普通文本显示）`
        : ''
      // 引言卡的导语是 AI 写的，不算改动原文，但用户有权知道它在哪
      const introHint = report?.introAdded.length
        ? `（引言卡里 ${report.introAdded.length} 句是 AI 写的导语）`
        : ''
      // 确定性校验兜底：提示词瘦身后合规靠机器查，不靠模型自觉
      const lint = lintMarkdownSource(result.markdown)
      const lintNote = lintSummary(lint)
      const lintHint = lintNote ? `（${lintNote}）` : ''
      notify(
        lint.errors.length ? 'info' : 'success',
        `${skillName}完成${result.summary ? `：${result.summary}` : ''}${issueHint}${introHint}${kitHint}${lintHint}`,
        {
          duration: 30000,
          action: {
            label: '撤销',
            onClick: () => {
              if (viaEditor) commands?.undo()
              else setContent(before)
            },
          },
        },
      )
    },
    [content, notify, setContent, setKitId, setSkinId, setThemeId],
  )

  /** 版式状态胶囊：技能自动选的骨架（或模板皮肤）名；undefined = 标准版式 */
  const layoutName = templateSkin
    ? templateSkin.styleName ?? templateSkin.name
    : kitId && isKitId(kitId)
      ? KIT_NAMES[kitId]
      : undefined

  /** 回到标准版式：只清呈现（版式与模板皮肤），正文一字不动 */
  const handleResetLayout = useCallback(() => {
    setKitId(undefined)
    setSkinId(undefined)
    notify('info', '已回到标准版式，正文未改动')
  }, [notify, setKitId, setSkinId])

  const handleAiFormat = useCallback(async (skillId: SkillId) => {
    if (!content.trim()) {
      notify('info', '请先输入文章内容')
      return
    }
    if (!isAiReady(aiConfig)) {
      notify('info', '请先配置 AI 模型的 Base URL、API Key 与模型名称')
      setSettingsTab('ai')
      setShowSettings(true)
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 120_000)
    setAiBusy(true)
    const skill = getSkill(skillId)
    // 结构组件只由「结构重排」出；「智能排版」恒为纯 Markdown（原「结构增强」开关已移除）
    const useStructure = skill.usesStructure
    notify('loading', `AI 正在执行「${skill.name}」…`)
    try {
      const imageRefs = (
        await Promise.all(
          referencedImageIds.slice(0, 8).map(async (id) => {
            const image = images[id]
            if (!image) return null
            const alt = (content.match(new RegExp(`!\\[([^\\]]*)\\]\\(wx-img:${id}\\)`))?.[1] ?? '').trim()
            return {
              id,
              name: image.name,
              alt: alt || image.name,
              dataUrl: await makeVisionThumb(image.dataUrl),
            }
          }),
        )
      ).filter((item): item is NonNullable<typeof item> => Boolean(item))
      const result = await aiFormat(
        content,
        aiConfig,
        controller.signal,
        skill.task,
        imageRefs,
        { structure: useStructure, recommendKit: skill.picksKit },
      )

      // 保真校验两个技能都跑：有改动先弹「原文 → 改后」对照，用户确认才写入
      const report = verifyFidelity(content, result.markdown)
      if (!report.ok) {
        // 软阻断：不写编辑器，把「改到哪儿了」摆给用户看。
        // 硬失败会让用户白等半分钟，还没有解释的机会
        setPendingAi({ result, skillName: skill.name, report })
        return
      }

      applyAiResult(result, skill.name, report)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.name === 'AbortError'
            ? 'AI 请求超时，请检查网络或接口地址'
            : error.message
          : 'AI 排版失败'
      notify('error', message)
    } finally {
      window.clearTimeout(timer)
      setAiBusy(false)
    }
  }, [
    aiConfig,
    applyAiResult,
    content,
    images,
    notify,
    referencedImageIds,
  ])

  const handleSaveSettings = useCallback(
    ({ ai, upload }: SettingsSavePayload) => {
      const saved: string[] = []
      if (ai) {
        setAiConfig(ai)
        saveAiConfig(ai)
        saved.push('AI 模型')
      }
      if (upload) {
        setUploadConfig(upload)
        saveUploadConfig(upload)
        saved.push('图片上传')
      }
      if (saved.length) notify('success', `${saved.join(' 与 ')}已保存`)
    },
    [notify],
  )

  const openSettings = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab)
    setShowSettings(true)
  }, [])

  /**
   * 预览点选回写。
   *
   * 只做「按行替换源码」这一件事：Markdown 仍是唯一真相，改完的块在
   * CodeMirror 里就是一次普通的文本替换，Ctrl+Z 能直接退回去。
   */
  const handleWriteBack = useCallback(
    (anchor: Anchor, arg: string, body: string) => {
      const commands = editorRef.current
      if (!commands) {
        notify('info', '编辑器还没准备好，稍后再点一次')
        return
      }
      // 行号只在锚点生成那一刻成立：先确认这块还没被别处改过，再落笔
      if (!anchorMatches(content, anchor)) {
        notify('info', '这一块在别处被改过了，请关掉后重新点选')
        return
      }
      commands.replaceLines(anchor.startLine, anchor.endLine, composeSegment(anchor, arg, body))
    },
    [content, notify],
  )

  /**
   * 从预览浮层删除整块。
   *
   * 删除就是把该块的行区间替换成空串 —— 走 CodeMirror 事务，撤销链完整，
   * Ctrl+Z 或提示条上的「撤销」都能退回。写前同样校验锚点，避免行号飘了删错块。
   */
  const handleDeleteBlock = useCallback(
    (anchor: Anchor) => {
      const commands = editorRef.current
      if (!commands) {
        notify('info', '编辑器还没准备好，稍后再点一次')
        return
      }
      if (!anchorMatches(content, anchor)) {
        notify('info', '这一块在别处被改过了，请关掉后重新点选')
        return
      }
      commands.replaceLines(anchor.startLine, anchor.endLine, '')
      notify('success', `已删除「${anchor.label}」，可以撤销`, {
        duration: 30000,
        action: { label: '撤销', onClick: () => commands.undo() },
      })
    },
    [content, notify],
  )

  const handleRevealAnchor = useCallback(
    (anchor: Anchor) => {
      editorRef.current?.revealLines(anchor.startLine, anchor.endLine)
      if (!isDesktop) {
        setMobileTab('edit')
        return
      }
      // 只显示预览时编辑区是隐藏的，定位就得把它拉回来
      if (safeViewMode === 'preview') setViewMode('split')
    },
    [isDesktop, safeViewMode, setViewMode],
  )

  /**
   * 把某个占位块换成图片。
   *
   * 只改这一块的行区间，所以同一个模板套两次也不会串台；替换本身是
   * `wx-img:slot-x` → `wx-img:<图片id>`，源码依旧是人能读的 Markdown。
   */
  const writeSlotImage = useCallback(
    (anchor: Anchor, slotId: string, imageId: string) => {
      // 同一道保险：锚点的行号对不上现在的正文就停手，绝不按旧行号动刀
      if (!anchorMatches(content, anchor)) {
        notify('info', '这一块在别处被改过了，请关掉后重新点选占位')
        return false
      }
      const block = replaceImageRef(content, anchor.startLine, anchor.endLine, slotId, imageId)
      if (block === null) {
        notify('error', '没找到这个图片占位，请刷新后重新点一次')
        return false
      }
      const commands = editorRef.current
      if (isDesktop && commands) {
        commands.replaceLines(anchor.startLine, anchor.endLine, block)
      } else {
        // 移动端切到预览时编辑器已卸载，退化成字符串替换
        setContent(replaceLineRange(content, anchor.startLine, anchor.endLine, block))
      }
      return true
    },
    [content, isDesktop, notify, setContent],
  )

  const handlePickSlotImage = useCallback(
    (anchor: Anchor, slotId: string, imageId: string) => {
      if (writeSlotImage(anchor, slotId, imageId)) {
        notify('success', '图片已替换，可以接着点下一个占位')
      }
    },
    [notify, writeSlotImage],
  )

  const handleUploadSlotImage = useCallback(
    async (anchor: Anchor, slotId: string, file: File) => {
      setImageBusy(true)
      try {
        const stored = await saveImageFile(file)
        setImages((prev) => ({ ...prev, [stored.id]: stored }))
        if (!writeSlotImage(anchor, slotId, stored.id)) return
        notify('success', '图片已上传并替换到文中')
      } catch (error) {
        notify('error', error instanceof Error ? error.message : '图片上传失败')
      } finally {
        setImageBusy(false)
      }
    },
    [notify, writeSlotImage],
  )

  const editorPane = (
    <EditorPane
      value={content}
      onChange={setContent}
      onAddImages={handleAddImages}
      onHistoryChange={setHistory}
      onCommandsReady={(commands) => {
        editorRef.current = commands
      }}
      // 生图功能暂时下线
      // onAiInsertReady={(insert) => {
      //   aiInsertRef.current = insert
      // }}
      onScroll={handleScrollSync}
      fontId={tweaks.fontFamily ?? ''}
      onFontChange={(fontId) =>
        setTweaks((prev) => {
          const next = { ...prev }
          if (!fontId) delete next.fontFamily
          else next.fontFamily = fontId
          return next
        })
      }
    />
  )

  const previewPane = (
    <PreviewPane
      html={html}
      theme={theme}
      wide={false}
      onScroll={handleScrollSync}
      anchors={anchors}
      onWriteBack={handleWriteBack}
      onReveal={handleRevealAnchor}
      onDeleteBlock={handleDeleteBlock}
      images={imageList}
      onPickSlotImage={handlePickSlotImage}
      onUploadSlotImage={handleUploadSlotImage}
      imageBusy={imageBusy}
      onDecorClick={(message) => notify('info', message)}
    />
  )

  const handleClear = () => {
    setContent('')
    notify('info', '已清空正文，可用撤销（Ctrl+Z）恢复')
  }

  // 生图功能暂时下线，需要时恢复以下 SidePanel 插槽：
  // imageSlot={
  //   <AiImageBody
  //     key={aiImageNonce}
  //     aiConfig={aiConfig}
  //     sourceText={aiImageText}
  //     notify={notify}
  //     onInsert={(file) => void handleInsertAiImage(file)}
  //   />
  // }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[var(--app-bg)]">
      <Navbar
        themeName={theme.name}
        themeAccent={theme.accent}
        aiBusy={aiBusy}
        copying={copying}
        hasContent={Boolean(content.trim())}
          themePanelActive={isDesktop && sidePanel.open && panelTab === 'theme'}
        onOpenTheme={handleThemeEntry}
        onExportWord={handleExportWord}
        onExportMarkdown={handleExportMarkdown}
        onOpenAiSettings={() => openSettings('ai')}
        onOpenHelp={() => setShowHelp(true)}
        onRunSkill={handleAiFormat}
        skills={SKILLS}
        onCopy={handleCopy}
      />

      <div className="lg:hidden">
        <MobileTabBar active={mobileTab} onChange={setMobileTab} />
      </div>

      <WorkspaceBar
        tourAnchor={isDesktop ? 'tour-workspace' : undefined}
        viewMode={safeViewMode}
        onViewModeChange={setViewMode}
        canUndo={history.undo}
        canRedo={history.redo}
        onUndo={() => editorRef.current?.undo()}
        onRedo={() => editorRef.current?.redo()}
        wordCount={wordCount}
        imageBusy={imageBusy}
        onPickImages={() => editorRef.current?.pickImages()}
        hasContent={Boolean(content.trim())}
        onClear={handleClear}
        drafts={draftState.drafts}
        activeDraftId={draftState.activeId}
        onSelectDraft={handleSelectDraft}
        onCreateDraft={handleCreateDraft}
        onDeleteDraft={handleDeleteDraft}
        onOpenTheme={handleThemeEntry}
        onOpenAiSearch={handleSearchEntry}
        layoutName={layoutName}
        onResetLayout={handleResetLayout}
      />

      {isDesktop ? (
        <div
          className={cn(
            'grid min-h-0 flex-1',
            safeViewMode === 'split'
              ? 'grid-cols-[auto_minmax(0,1fr)_minmax(0,1.12fr)]'
              : 'grid-cols-[auto_minmax(0,1fr)]',
          )}
        >
          <div
            data-tour="tour-panel"
            className={cn(
              'min-h-0 overflow-hidden transition-[width] duration-200 ease-out',
              sidePanel.open ? 'w-[300px]' : 'w-0',
            )}
          >
            <SidePanel
              tab={panelTab}
              onTabChange={openSidePanel}
              contentTab={contentTab}
              onContentTabChange={(sub) => openSidePanel('content', sub)}
              onCollapse={collapseSidePanel}
              themeSlot={
                <ThemePanelBody
                  activeId={themeId}
                  onSelect={setThemeId}
                  tweaks={tweaks}
                  onTweaksChange={handleTweaksChange}
                  spacingCustomized={pinnedSpacing.length > 0}
                  onSpacingReset={handleResetSpacing}
                  kitId={kitId}
                  onKitChange={(id) => { setKitId(id); setSkinId(undefined) }}
                  kitOwnColors={kitOwnColors}
                  onKitOwnColorsChange={setKitOwnColors}
                />
              }
              searchSlot={
                <AiSearchBody aiConfig={aiConfig} notify={notify} onInsert={handleInsertDraft} />
              }
              materialSlot={
                <MaterialPanelBody theme={styledTheme} onInsert={handleInsertMaterial} />
              }
              templateSlot={
                <TemplatePanelBody onApply={handleApplyTemplate} />
              }
            />
          </div>
          <div
            data-tour="tour-editor"
            className={cn(
              'min-h-0 min-w-0',
              safeViewMode === 'split' && 'border-r border-[var(--app-border)]',
              safeViewMode === 'preview' && 'hidden',
            )}
          >
            {editorPane}
          </div>
          <div
            data-tour="tour-preview"
            className={cn('min-h-0 min-w-0', safeViewMode === 'edit' && 'hidden')}
          >
            {previewPane}
          </div>
        </div>
      ) : (
        <main className="min-h-0 flex-1 overflow-hidden">
          <div className="h-full">{mobileTab === 'edit' ? editorPane : previewPane}</div>
        </main>
      )}

      {!isDesktop ? (
        <>
          <ThemePanel
            open={showThemeDrawer}
            activeId={themeId}
            onSelect={setThemeId}
            onClose={() => setShowThemeDrawer(false)}
            tweaks={tweaks}
            onTweaksChange={handleTweaksChange}
            spacingCustomized={pinnedSpacing.length > 0}
            onSpacingReset={handleResetSpacing}
            kitId={kitId}
            onKitChange={(id) => { setKitId(id); setSkinId(undefined) }}
            kitOwnColors={kitOwnColors}
            onKitOwnColorsChange={setKitOwnColors}
          />
          <AiSearchDialog
            open={showAiSearch}
            onClose={() => setShowAiSearch(false)}
            aiConfig={aiConfig}
            notify={notify}
            onInsert={handleInsertDraft}
          />
          {/* 生图功能暂时下线
          {showAiImage ? (
            <AiImageDialog
              key={aiImageNonce}
              open
              onClose={() => setShowAiImage(false)}
              aiConfig={aiConfig}
              sourceText={aiImageText}
              notify={notify}
              onInsert={(file) => void handleInsertAiImage(file)}
            />
          ) : null}
          */}
        </>
      ) : null}

      <HelpDialog
        open={showHelp}
        onClose={() => setShowHelp(false)}
        onReplayTour={isDesktop ? () => setShowTour(true) : undefined}
      />

      {isDesktop ? (
        <OnboardingTour
          open={showTour}
          steps={TOUR_STEPS}
          onFinish={finishTour}
          onSkip={finishTour}
        />
      ) : null}

      <SettingsDialog
        open={showSettings}
        initialTab={settingsTab}
        onClose={() => setShowSettings(false)}
        aiConfig={aiConfig}
        uploadConfig={uploadConfig}
        onSave={handleSaveSettings}
      />

      <ConfirmDialog
        open={Boolean(pendingTemplate)}
        title={`用「${pendingTemplate?.name ?? ''}」替换当前正文？`}
        description="当前编辑区里的内容会被整套替换，主题也会切换到模板配套的那套。套用后 30 秒内可以点提示条上的「撤销」，正文和主题会一起退回。"
        compare={{
          before: {
            label: '当前正文',
            meta: `${content.replace(/\s/g, '').length} 字`,
            text: content,
          },
          after: {
            label: `「${pendingTemplate?.name ?? ''}」模板`,
            meta: `${(pendingTemplate?.content ?? '').replace(/\s/g, '').length} 字 · ${
              pendingTemplate ? getTheme(pendingTemplate.themeId).name : ''
            }主题`,
            text: pendingTemplate?.content ?? '',
          },
          hint: '左栏会被右栏整篇替换，正文与主题一起切换；套用后 30 秒内可撤销。',
        }}
        confirmLabel="替换"
        cancelLabel="先不了"
        onConfirm={() => {
          if (pendingTemplate) applyTemplate(pendingTemplate)
          setPendingTemplate(null)
        }}
        onCancel={() => setPendingTemplate(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingAi)}
        title={
          pendingAi && pendingAi.report.rewrites.length
            ? `AI 改写了 ${pendingAi.report.rewrites.length} 处文字，仍要应用吗？`
            : 'AI 改动了原文，仍要应用吗？'
        }
        description="下面是和原文的逐处对比。应用后 30 秒内可点提示条上的「撤销」，也可直接 Ctrl+Z 退回。"
        changes={
          pendingAi
            ? (verifyChanges(pendingAi.report).map((change: VerifyChange) =>
                change.kind === 'rewrite'
                  ? {
                      kind: 'rewrite' as const,
                      rewrite: {
                        prefix: change.pair.prefix,
                        oldText: change.pair.oldText,
                        newText: change.pair.newText,
                        suffix: change.pair.suffix,
                      },
                    }
                  : { kind: change.kind, text: change.text },
              ))
            : undefined
        }
        confirmLabel="仍然应用"
        cancelLabel="放弃"
        onConfirm={() => {
          if (pendingAi) {
            applyAiResult(pendingAi.result, pendingAi.skillName, pendingAi.report)
          }
          setPendingAi(null)
        }}
        onCancel={() => setPendingAi(null)}
      />

      {toast ? <Toast message={toast} onDismiss={dismissToast} /> : null}
    </div>
  )
}
