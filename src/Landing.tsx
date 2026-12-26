import { useEffect, useRef } from 'react'
import { ArrowRight, Copy, LayoutTemplate, Palette, Sparkles } from 'lucide-react'
import { themes } from '@/lib/themes'

const FEATURED_THEME_IDS = [
  'minimal-black',
  'fresh-blue',
  'business-blue',
  'morandi',
  'ink-wash',
  'tech-blue',
  'mint-fresh',
  'elegant-gold',
  'candy-pop',
]

/** 首屏预览锁死在这一套，不再轮播。 */
const HERO_THEME_ID = 'mint-fresh'

/**
 * AI 能自动装配的结构组件（与 `blocks/catalog.ts` 的 USABLE 对齐）。
 * 封面与目录不在其中：它们要求原文没有的文案，或依赖 :::heading，只能手动插入。
 */
const STRUCTURE_BLOCKS = [
  { name: '引言卡', text: '把原文最有力的开头一两句单独托起来，全文最多一个。' },
  { name: '章节标题', text: '每三到六段切一节，编号由系统自动生成。' },
  { name: '金句卡', text: '结论句单独成卡，还有一句话亮点、居中金句两种形态。' },
  { name: '数据卡', text: '并列两三个数字时，一行一组横向排开。' },
  { name: '图片画廊', text: '同一位置多图收成一组，不再上下堆叠。' },
  { name: '对话气泡', text: '原文本身是一问一答时，左右分栏摆放。' },
  { name: '分割线', text: '章节之间做一次性视觉停顿。' },
  { name: '步骤条', text: '教程的操作步骤，编号自动生成，每步一行「标题 | 做法」。' },
  { name: '时间线', text: '发展历程、复盘节点，按时间竖轴排开。' },
  { name: '并列卡', text: '两到四个方案、工具横向对比，一行一组。' },
  { name: '清单卡', text: '三到六个要点收成胶囊清单。' },
  { name: '提示卡', text: '风险提醒与建议补充，warn 警示 / tip 建议两种语气。' },
  { name: '关键词标签', text: '章节末或文末收拢关键词的药丸标签行。' },
]

const STATS = [
  { value: themes.length, suffix: '套', label: '精选主题' },
  { value: STRUCTURE_BLOCKS.length, suffix: '类', label: '结构组件' },
  { value: 1, suffix: '次', label: '复制到公众号' },
]

const STEPS = [
  {
    title: '粘贴文章',
    text: 'Markdown、纯文本、网页富文本都能贴，粘贴时自动整理断行、识别小标题、规范标点。',
  },
  {
    title: '点「AI 排版」选技能',
    text: '「结构重排」按文章类型装配组件，自动配上最搭的版式与配色；「智能排版」只轻整理结构、不放组件。',
  },
  {
    title: '一键复制到公众号',
    text: '样式已经写进每个标签内部，粘进后台编辑器就是最终效果，导出 Word 也保留排版。',
  },
]

function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('reveal-visible')
            observer.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.15 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return ref
}

function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode
  delay?: number
  className?: string
}) {
  const ref = useReveal<HTMLDivElement>()
  return (
    <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  )
}

function SectionHeader({
  eyebrow,
  title,
  desc,
  action,
}: {
  eyebrow: string
  title: string
  desc?: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6 self-start">
      <div className="max-w-2xl">
        <p className="mb-3 text-xs font-medium tracking-[0.22em] text-[#0f766e]">{eyebrow}</p>
        <h2 className="text-2xl font-semibold tracking-tight text-[#101828] sm:text-[28px]">
          {title}
        </h2>
        {desc ? (
          <p className="mt-3 text-sm leading-6 text-[var(--app-muted)]">{desc}</p>
        ) : null}
      </div>
      {action}
    </div>
  )
}

function PrimaryButton({
  children,
  onClick,
  className = '',
}: {
  children: React.ReactNode
  onClick?: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(15,118,110,0.28)] transition-colors duration-200 hover:bg-[#0d6159] ${className}`}
    >
      {children}
    </button>
  )
}

function GhostButton({
  children,
  onClick,
  href,
  className = '',
}: {
  children: React.ReactNode
  onClick?: () => void
  href?: string
  className?: string
}) {
  const cls = `inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--app-border)] bg-white px-5 text-sm text-[#101828] transition-colors duration-200 hover:bg-[#f7f9f8] ${className}`
  if (href) {
    return (
      <a href={href} className={cls}>
        {children}
      </a>
    )
  }
  return (
    <button type="button" onClick={onClick} className={`cursor-pointer ${cls}`}>
      {children}
    </button>
  )
}

/** 首屏右侧：固定一套主题的静态预览，不轮播、不自动切换。 */
function HeroPreview() {
  const theme = themes.find((item) => item.id === HERO_THEME_ID) ?? themes[0]

  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div
        className="absolute inset-x-8 top-6 -bottom-3 rounded-2xl bg-white/70 ring-1 ring-black/[0.05]"
        aria-hidden
      />
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-34px_rgba(15,35,32,0.4)] ring-1 ring-black/[0.08]">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3">
          <span className="inline-flex items-center gap-2 text-xs text-[#101828]">
            <i
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: theme.accent }}
            />
            {theme.name}
            <span className="text-[var(--app-muted)]">· {theme.group}</span>
          </span>
          <span className="rounded-full bg-[#f2f5f4] px-2 py-0.5 text-[10px] text-[var(--app-muted)]">
            实时预览
          </span>
        </div>

        <div className="px-4 py-5 sm:px-5" style={{ backgroundColor: theme.surface }}>
          <div className="rounded-xl bg-white px-5 py-6 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
            <h2 className="text-center text-[17px] leading-7 font-semibold text-[#0f766e]">
              三分钟上手：把稿子排成公众号文章
            </h2>
            <p className="mt-1.5 text-center text-[10px] tracking-[0.22em] text-[var(--app-muted)]">
              清样 · 默认示例
            </p>
            <p className="mt-5 text-[13px] leading-7 text-slate-600">
              这篇既是说明书，也是排版样例——你看到的引言卡、数据卡、金句卡，都是从左边这些文字渲染出来的。改左边一个字，右边立刻跟着变。
            </p>
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              {[
                { value: '41', label: '套配色' },
                { value: '8', label: '套版式' },
                { value: '9', label: '套模板' },
              ].map((item) => (
                <div key={item.label} className="rounded-md bg-[#f4f6f5] px-1 py-2 text-center">
                  <div className="text-[15px] leading-5 font-semibold" style={{ color: theme.accent }}>
                    {item.value}
                  </div>
                  <div className="mt-0.5 text-[9px] leading-3 text-[var(--app-muted)]">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
            <p
              className="mt-4 border-b-2 pb-1 text-[13px] font-semibold"
              style={{ borderColor: theme.accent, color: theme.accent }}
            >
              一、先选一条起步的路
            </p>
            <p className="mt-2 text-[13px] leading-7 text-slate-600">
              已经有稿子就直接粘进来，点「AI 排版」选技能；想自己挑风格，左侧「样式」里换配色和版式。
            </p>
            <blockquote
              className="mt-4 border-l-2 pl-3 text-[12px] leading-6 text-slate-500"
              style={{ borderColor: theme.accent }}
            >
              排版的力气应该花在样式上，不该花在背语法上。
            </blockquote>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-black/[0.06] bg-white px-5 py-3 text-[11px] text-[var(--app-muted)]">
          <span>内联样式已就绪</span>
          <span className="inline-flex items-center gap-1 text-[#0f766e]">
            <Copy size={11} />
            一键复制
          </span>
        </div>
      </div>
    </div>
  )
}

function goApp() {
  window.location.hash = '#/app'
}

export default function Landing() {
  const featured = FEATURED_THEME_IDS.map(
    (id) => themes.find((theme) => theme.id === id) ?? themes[0],
  )

  return (
    <div className="landing min-h-[100dvh] bg-[#f7f9f8] text-[var(--app-text)]">
      <header className="sticky top-0 z-40 border-b border-[var(--app-border)] bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f766e] text-sm font-bold text-white">
              清
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">清样</span>
              <span className="hidden text-[11px] text-[var(--app-muted)] sm:block">
                微信公众号排版工具
              </span>
            </span>
          </a>
          <nav className="hidden items-center gap-6 text-sm text-[var(--app-muted)] md:flex">
            <a href="#guide" className="transition-colors hover:text-[#101828]">
              使用指南
            </a>
            <a href="#solutions" className="transition-colors hover:text-[#101828]">
              解决方案
            </a>
            <a href="#themes" className="transition-colors hover:text-[#101828]">
              主题
            </a>
            <a href="#faq" className="transition-colors hover:text-[#101828]">
              常见问题
            </a>
          </nav>
          <button
            type="button"
            onClick={goApp}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0f766e] px-3.5 text-sm font-medium text-white transition-colors duration-200 hover:bg-[#0d6159]"
          >
            开始排版
            <ArrowRight size={14} />
          </button>
        </div>
      </header>

      <section id="top" className="relative overflow-hidden bg-[#f7f9f8]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          <div className="absolute -top-32 -left-24 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,#a7e3d2,transparent_68%)] opacity-50 blur-3xl" />
          <div className="absolute top-24 -right-28 h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,#d6efc0,transparent_68%)] opacity-40 blur-3xl" />
        </div>

        <div className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-14 px-6 py-20 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16 lg:py-28">
          <div>
            <p className="fade-up mb-5 inline-flex rounded-full border border-black/[0.07] bg-white px-3 py-1 text-xs text-[var(--app-muted)]">
              写完就排，一次成稿
            </p>
            <h1
              className="fade-up text-[34px] leading-[1.18] font-semibold tracking-[-0.02em] text-[#101828] sm:text-[44px] lg:text-[50px]"
              style={{ animationDelay: '90ms' }}
            >
              让每一次排版，
              <br />
              都出一份<span className="text-[#0f766e]">清样</span>
            </h1>
            <p
              className="fade-up mt-6 max-w-lg text-base leading-7 text-[var(--app-muted)]"
              style={{ animationDelay: '180ms' }}
            >
              粘贴 Markdown、纯文本或网页文章，自动归一化成标准版；点「AI 排版」让技能装配结构、
              自动配版式与配色，一键复制到公众号后台。{themes.length} 套配色、8 套版式所见即所得，也能导出 Word 和 Markdown。
            </p>
            <div
              className="fade-up mt-8 flex flex-wrap items-center gap-3"
              style={{ animationDelay: '270ms' }}
            >
              <PrimaryButton onClick={goApp}>
                免费开始排版
                <ArrowRight size={16} />
              </PrimaryButton>
              <GhostButton href="#themes">先看 {themes.length} 套主题</GhostButton>
            </div>
            <dl
              className="fade-up mt-12 flex max-w-md gap-10 border-t border-black/[0.08] pt-6"
              style={{ animationDelay: '360ms' }}
            >
              {STATS.map((stat) => (
                <div key={stat.label}>
                  <dt className="sr-only">{stat.label}</dt>
                  <dd>
                    <span className="block text-2xl font-semibold tracking-tight text-[#101828]">
                      {stat.value}
                      <span className="text-sm font-normal text-[var(--app-muted)]">
                        {' '}
                        {stat.suffix}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--app-muted)]">
                      {stat.label}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="fade-up" style={{ animationDelay: '220ms' }}>
            <HeroPreview />
          </div>
        </div>
      </section>

      <section id="guide" className="border-t border-[var(--app-border)] bg-white">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader
            eyebrow="使用指南"
            title="三步，从草稿到可发布"
            desc="不用先学排版规则，也不用在微信编辑器里反复调样式。"
          />
          <ol className="mt-12 grid gap-10 sm:grid-cols-3 sm:gap-0">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className={
                  index === 0
                    ? 'sm:pr-8'
                    : 'sm:border-l sm:border-black/[0.07] sm:pl-8 sm:pr-8'
                }
              >
                <span className="text-[13px] font-light tracking-[0.3em] text-[#0f766e] tabular-nums">
                  0{index + 1}
                </span>
                <h3 className="mt-4 text-base font-semibold text-[#101828]">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="border-t border-[var(--app-border)] bg-[#f7f9f8]">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader
            eyebrow="能力"
            title="三件事，覆盖从写到发"
            desc="主题、AI、导出各自独立，任何一件都能单独用起来。"
          />
          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: Palette,
                title: `${themes.length} 套配色，8 套版式`,
                text: '配色管气质、版式管骨架。版式原色优先——选「红白」就是红白；想混搭可一键切「跟随配色」。',
              },
              {
                icon: Sparkles,
                title: 'AI 技能理结构',
                text: '「结构重排」判断文章类型后按配方装配步骤条、数据卡、提示卡等组件，并自动选一套最搭的版式；原文一字不改。',
              },
              {
                icon: Copy,
                title: '复制即发布',
                text: '内联样式直接进公众号编辑器，复制前自动做平台合规校验；也能导出保留排版的 Word 和原始 Markdown。',
              },
            ].map((item, index) => (
              <Reveal key={item.title} delay={index * 100} className="h-full">
                <div className="h-full rounded-2xl border border-black/[0.07] bg-white p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-18px_rgba(15,35,32,0.22)]">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e3f2ef] text-[#0f766e]">
                    <item.icon size={17} />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-[#101828]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="themes" className="border-t border-[var(--app-border)] bg-white">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader
            eyebrow="主题"
            title={`${themes.length} 套主题，气质一眼看得见`}
            desc="每套标注适用场景，选的时候不用猜。这里先放常用的九套。"
            action={
              <button
                type="button"
                onClick={goApp}
                className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-[#0f766e] transition-colors hover:text-[#0d6159]"
              >
                全部 {themes.length} 套在工作台
                <ArrowRight size={14} />
              </button>
            }
          />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((theme, index) => (
              <Reveal key={theme.id} delay={(index % 3) * 90} className="h-full">
                <button
                  type="button"
                  onClick={goApp}
                  className="flex h-full w-full cursor-pointer flex-col rounded-2xl border border-black/[0.07] bg-white p-4 text-left transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-18px_rgba(15,35,32,0.22)]"
                >
                  <div
                    className="mb-4 h-20 rounded-xl"
                    style={{
                      background: theme.surface,
                      boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.04)',
                    }}
                  >
                    <div className="flex h-full flex-col justify-end p-3">
                      <i
                        className="mb-2 block h-1 w-10 rounded-full"
                        style={{ background: theme.accent }}
                      />
                      <i className="mb-1 block h-1 w-full rounded-full bg-slate-200" />
                      <i className="block h-1 w-2/3 rounded-full bg-slate-200" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[#101828]">{theme.name}</span>
                    <span className="text-[11px] text-[var(--app-muted)]">{theme.group}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">
                    {theme.description}
                  </p>
                </button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="structure" className="border-t border-[var(--app-border)] bg-[#f7f9f8]">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader
            eyebrow="结构组件"
            title="先判断文章类型，再装配层次"
            desc="教程、盘点、观点、访谈各有各的装配方式。组件只改变文字的呈现位置，原文一个字都不改。"
          />
          <ul className="mt-12 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {STRUCTURE_BLOCKS.map((block) => (
              <li key={block.name}>
                <h3 className="text-sm font-semibold text-[#101828]">{block.name}</h3>
                <p className="mt-1.5 text-sm leading-6 text-[var(--app-muted)]">{block.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-10 text-xs leading-6 text-[var(--app-muted)]">
            封面与目录不在自动装配范围内：封面要求原文里没有的标签与副标题，目录需配合章节标题使用，
            两者都可以在编辑器左侧「素材」面板手动插入。
          </p>
        </div>
      </section>

      <section id="solutions" className="border-t border-[var(--app-border)] bg-white">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader
            eyebrow="解决方案"
            title="不同文章，不同的装配方式"
            desc="技能先判断文章类型，再按配方装配组件——结构服务于阅读，不为了花哨。"
          />
          <div className="mt-12 grid gap-4 sm:grid-cols-2">
            {[
              {
                title: '教程 / 干货长文',
                text: '步骤条带自动编号领着读者走，踩坑与风险用提示卡点出来，金句卡收关键结论。',
              },
              {
                title: '测评 / 盘点清单',
                text: '并列卡横向对比方案与工具，清单卡收拢要点，数据卡摆关键数字，关键词标签收尾。',
              },
              {
                title: '深度观点 / 评论',
                text: '引言卡开门见山，章节标题切论证层次，一句话亮点卡把核心判断顶到最前。',
              },
              {
                title: '复盘 / 数据报告',
                text: '数据卡并排关键指标，时间线还原发展节点，正文按维度分节，结论用金句卡定格。',
              },
            ].map((item, index) => (
              <Reveal key={item.title} delay={(index % 2) * 100} className="h-full">
                <div className="h-full rounded-2xl border border-black/[0.07] bg-[#f7f9f8] p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-18px_rgba(15,35,32,0.22)]">
                  <h3 className="text-base font-semibold text-[#101828]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{item.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="audience" className="border-t border-[var(--app-border)] bg-[#f7f9f8]">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader
            eyebrow="适合人群"
            title="谁在用清样"
            desc="共同点：要的是稳定、可复用的排版，不是每次从零调样式。"
          />
          <ul className="mt-12 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: '公众号运营 / 自媒体写手', text: '每周发文，不想在编辑器里反复调格式。' },
              { title: '内容编辑 / 内刊主编', text: '批量处理稿件，要求排版统一、原文不动。' },
              { title: '品牌 / 市场团队', text: '版式原色锁定视觉规范，配色贴品牌 VI。' },
              { title: '知识博主 / 讲师', text: '教程、清单、复盘长文，结构比花哨更重要。' },
            ].map((item, index) => (
              <Reveal key={item.title} delay={index * 80}>
                <li>
                  <h3 className="text-sm font-semibold text-[#101828]">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-[var(--app-muted)]">{item.text}</p>
                </li>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      <section id="faq" className="border-t border-[var(--app-border)] bg-white">
        <div className="mx-auto w-full max-w-6xl px-6 py-20 lg:py-28">
          <SectionHeader eyebrow="常见问题" title="你可能想问" />
          <div className="mt-12 grid gap-x-12 gap-y-8 sm:grid-cols-2">
            {[
              {
                q: '粘贴进来会改我的文字吗？',
                a: '不会。粘贴只做本地格式归一化（整理断行、识别小标题、规范标点），文字内容不动；AI 排版受保真约束，改没改会弹「原文 → 改后」对照由你确认。',
              },
              {
                q: '粘到公众号会掉样式吗？',
                a: '不会。样式全部内联写进每个标签，复制后粘进公众号编辑器就是最终效果；复制前还会自动做平台合规校验。',
              },
              {
                q: '收费吗？需要联网吗？',
                a: '排版、预览、复制、导出全部本地免费。只有 AI 排版 / 找稿需要模型：设置里填自己的 API Key（支持通义千问等 OpenAI 兼容接口）。',
              },
              {
                q: '版式和配色是什么关系？',
                a: '配色管正文气质，版式管整篇骨架。默认「版式原色」——版式用自己的设计色系，选「红白」就是红白；想混搭切「跟随配色」。',
              },
              {
                q: '我的内容会被上传吗？',
                a: '不会。正文与图片只存在浏览器本地，AI 排版时仅把当前文章发给你自己配置的模型接口。',
              },
              {
                q: '手机上能用吗？',
                a: '能。移动端有独立布局，编辑 / 预览切换、主题抽屉、找稿弹窗都已适配。',
              },
            ].map((item, index) => (
              <Reveal key={item.q} delay={(index % 2) * 80}>
                <div>
                  <h3 className="text-sm font-semibold text-[#101828]">{item.q}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--app-muted)]">{item.a}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="about" className="border-t border-[var(--app-border)] bg-[#f7f9f8]">
        <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-2">
            <SectionHeader
              eyebrow="关于"
              title="清样，一份可以放心送印的清样"
              desc="排版的力气应该花在样式上，不该花在背语法上。清样把结构、样式、合规做成确定性的管线，AI 只负责理解内容——所以它快、稳、可预期。纯前端运行，免费使用。"
            />
            <div className="self-end text-sm leading-7 text-[var(--app-muted)]">
              <p>版式与组件库持续更新，欢迎把想要的风格告诉我们。</p>
            </div>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden border-t border-[var(--app-border)] bg-[#1c2333] text-white">
        <div
          className="pointer-events-none absolute -top-20 left-1/4 h-64 w-64 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #2dd4bf, transparent 70%)' }}
          aria-hidden
        />
        <div className="relative mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-6 py-20 sm:flex-row sm:items-center lg:py-24">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">把下一篇，排成清样</h2>
            <p className="mt-2 text-sm text-white/60">
              打开工作台，粘贴内容就能开始。排好直接复制进公众号，或导出 Word 和 Markdown。
            </p>
          </div>
          <button
            type="button"
            onClick={goApp}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-white px-5 text-sm font-medium text-[#1c2333] transition-colors duration-200 hover:bg-slate-100"
          >
            免费开始排版
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <footer className="border-t border-[var(--app-border)] bg-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6 text-xs text-[var(--app-muted)]">
          <span>Copyright © 2026 清样</span>
          <span className="inline-flex items-center gap-1.5">
            <LayoutTemplate size={12} />
            微信公众号排版工具
          </span>
        </div>
      </footer>
    </div>
  )
}
