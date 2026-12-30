import {
  BookOpen,
  FileStack,
  ImagePlus,
  Palette,
  PencilLine,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

interface HelpDialogProps {
  open: boolean
  onClose: () => void
  onReplayTour?: () => void
}

interface StartPath {
  step: string
  icon: typeof Sparkles
  title: string
  lines: string[]
  /** 配图：wide 时放在文字下方通栏，否则贴在右侧 */
  shots: { src: string; alt: string }[]
  wide?: boolean
}

/**
 * 三条起步路径，按「手上有没有文字」分流。
 *
 * 顺序即推荐顺序：大多数人手上已经有稿子，所以粘贴 + AI 排在第一；
 * 想自己调风格的排第二；一个字都还没写的才走模板。
 */
const START_PATHS: readonly StartPath[] = [
  {
    step: '01',
    icon: Sparkles,
    title: '已经有文字：粘贴 → AI 排版选技能',
    lines: [
      '把文章粘进中间的编辑区。纯文字、网页里复制的富文本、Word 里粘过来的都行；粘贴时会自动整理断行、识别小标题、规范标点。图片可以直接拖进来。',
      '点顶部「AI 排版」选技能：「结构重排」按文章类型装配组件、自动配版式与配色；「智能排版」只轻整理结构、加小标题，不放组件（两个技能的区别见下文对照）。',
      '处理完先弹「原文 → 改后」的对照，点「仍然应用」才写入；不满意点「放弃」，正文一个字都不会动。',
    ],
    shots: [{ src: `${import.meta.env.BASE_URL}tutorial/step-ai.png`, alt: '顶部导航栏的「AI 排版」技能按钮' }],
    wide: true,
  },
  {
    step: '02',
    icon: Palette,
    title: '想自己挑风格：换配色、换版式',
    lines: [
      '左侧「样式」→「配色」页签：41 套换颜色和字体的气质，按场景分区；搜索框输入「科技」「亲子」这类词能直接筛。',
      '「版式」页签：整篇骨架（封面、目录、章节卡长什么样），「AI 排版」会自动选一套，不满意就在这里手动换。',
      '工作条上「版式 · X」旁的 ✕ 一键回到标准版式；版式默认用「版式原色」，想让配色染进版式组件就切「跟随配色」。',
      '两者都只改呈现、不动一个字。',
    ],
    shots: [
      { src: `${import.meta.env.BASE_URL}tutorial/step-colors.png`, alt: '配色列表，按场景分组' },
      { src: `${import.meta.env.BASE_URL}tutorial/step-layout.png`, alt: '版式：标准版式与 8 套排版风格' },
    ],
  },
  {
    step: '03',
    icon: FileStack,
    title: '还不想写：套用现成模板',
    lines: [
      '左侧「内容 → 模板」有 9 套成稿：金色喜报、读书会、橘色卡片、校园运动会、古风新中式、蓝色招聘，加公司介绍、活动通知、产品发布。每套的封面和章节卡都不一样。',
      '点一张会先弹双栏对照：左边是当前正文，右边是模板，看清会被换成什么再决定。',
      '确认后整篇替换，并自动切到模板配套的配色与结构（每套封面、章节卡、数据卡长得都不一样）；30 秒内点提示条「撤销」，正文和主题一起退回。',
      '模板里的图片是灰色占位框，套用后在预览里点一下，换成你自己的图就行。',
    ],
    shots: [{ src: `${import.meta.env.BASE_URL}tutorial/step-template.png`, alt: '模板面板，9 套成稿各带自己的版式' }],
  },
]

/** 排完版之后最常被问到的三个动作 */
const HANDY_ACTIONS = [
  {
    icon: Sparkles,
    title: '插一个组件',
    desc: '「素材」里有 17 张卡片：封面、引言卡、章节标题（另有「编号标题」「居中编号标题」两种形态）、目录、金句卡、数据卡、图片画廊、对话气泡、分割线、步骤条、时间线、并列卡、关键词标签、提示卡、清单卡。点卡片即插到光标处；选中段落或标题后点顶部「居中」按钮也能居中。',
  },
  {
    icon: PencilLine,
    title: '改一段字',
    desc: '点右侧预览里的任意段落，浮层里能改文字、删掉整块，或跳到源码对应的那一行。',
  },
  {
    icon: ImagePlus,
    title: '换图片',
    desc: '点预览里灰色的图片占位选本地图；也可以把图片直接拖进编辑区，或截图后 Ctrl+V。',
  },
]

/**
 * 两个排版技能的对照：教程里最容易混的一点是「两个按钮到底差在哪」，
 * 用「会动 / 不动」两行说清楚。保真约束（原文一字不改、有改动弹对照确认）
 * 两个技能共用，不写进卡片，写在卡片下方的一句话里。
 */
const SKILL_CARDS = [
  {
    icon: Sparkles,
    title: '智能排版',
    where: '顶栏「AI 排版」菜单',
    fallback: '轻处理',
    rows: [
      { key: '会动', text: '整理结构、分段、补小标题、适度加粗，并推荐一套配色。' },
      { key: '不动', text: '不放结构组件、不动版式、章节不加编号。只想让稿子更整洁时用它。' },
    ],
  },
  {
    icon: FileStack,
    title: '结构重排',
    where: '顶栏「AI 排版」菜单',
    fallback: '动骨架',
    rows: [
      {
        key: '会动',
        text: '判文章类型，按配方装进引言卡、步骤条、数据卡等组件，逐段标关键词，章节带「一、二、」编号，并自动配一套版式与配色。',
      },
      { key: '不动', text: '原文一个字——文字、图片、脚注、编号都原样保留。想让文章「换个骨架」时用它。' },
    ],
  },
]

/**
 * 剩下的一个开关（原「结构增强」开关已移除：要不要组件现在直接由两个技能区分）。
 * 位置很偏（只在选中非标准版式后才出现），不写进教程基本没人会点，
 * 但它决定「换配色还算不算数」。
 */
const TOGGLES = [
  {
    icon: Palette,
    title: '版式颜色',
    where: '样式面板页签下方（选中非标准版式后出现）',
    fallback: '默认「版式原色」',
    rows: [
      {
        key: '开',
        text: '版式组件用这套版式自己的设计色系——选「红白」就是红白，配色只影响正文与行内样式。',
      },
      { key: '关', text: '版式组件跟着配色走，可自由混搭（比如公司 VI 色 + 摸鱼绿骨架）。' },
    ],
  },
]

const SYNTAX_HINTS = [
  { syntax: '# 标题 / ## 小标题', label: '一级 / 二级标题' },
  { syntax: '**重点文字**', label: '加粗强调' },
  { syntax: '> 引用内容', label: '引用块' },
  { syntax: '- 列表项', label: '无序列表' },
  { syntax: '---', label: '分割线' },
  { syntax: ':::quote ... :::', label: '结构化组件块（素材区可一键插入）' },
]

/** 对照卡：标题 + 徽标 + 位置 + 若干行「短标签 → 说明」，技能卡与开关卡共用 */
function ChoiceCard({
  item,
}: {
  item: {
    icon: typeof Sparkles
    title: string
    where: string
    fallback: string
    rows: { key: string; text: string }[]
  }
}) {
  const Icon = item.icon
  return (
    <div className="rounded-xl border border-[var(--app-border)] px-3 py-2.5">
      <div className="flex items-center gap-1.5">
        <Icon size={13} className="shrink-0 text-[var(--app-accent)]" />
        <span className="text-[12px] font-medium text-[var(--app-text)]">{item.title}</span>
        <span className="ml-auto shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[10px] text-slate-500">
          {item.fallback}
        </span>
      </div>
      <p className="mt-0.5 text-[10px] text-slate-400">位置：{item.where}</p>
      <ul className="mt-1.5 space-y-1">
        {item.rows.map((row) => (
          <li
            key={row.key}
            className="flex gap-1.5 text-[11px] leading-[17px] text-[var(--app-muted)]"
          >
            <span className="mt-[2px] h-[15px] min-w-[15px] shrink-0 rounded bg-[var(--app-accent-soft)] px-1 text-center text-[10px] leading-[15px] font-medium text-[var(--app-accent)]">
              {row.key}
            </span>
            <span className="min-w-0">{row.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * 使用教程弹窗。
 *
 * 三条起步路径都配了真实界面截图（public/tutorial/），
 * 因为「按钮在哪个位置」是新手最容易卡住的地方，光用文字描述效率很低。
 */
export function HelpDialog({ open, onClose, onReplayTour }: HelpDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="使用教程"
      description="三条起步路径，按手上有没有文字选一条。全程不需要会 Markdown。"
      className="sm:max-w-3xl"
      footer={
        <>
          {onReplayTour ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onClose()
                onReplayTour()
              }}
            >
              <Play size={13} />
              重播界面引导
            </Button>
          ) : null}
          <Button size="sm" onClick={onClose}>
            知道了
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-[var(--app-text)]">
        <section>
          <h3 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--app-muted)] uppercase">
            <Sparkles size={13} className="text-[var(--app-accent)]" />
            三种起步方式，选一种
          </h3>
          <div className="space-y-2.5">
            {START_PATHS.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.step}
                  className="rounded-xl border border-[var(--app-border)] bg-slate-50/70 px-3.5 py-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--app-accent-soft)] text-[11px] font-semibold text-[var(--app-accent)]">
                          {item.step}
                        </span>
                        <Icon size={13} className="shrink-0 text-[var(--app-accent)]" />
                        <span className="text-[13px] font-medium text-[var(--app-text)]">
                          {item.title}
                        </span>
                      </div>
                      <ul className="mt-1.5 space-y-1">
                        {item.lines.map((line) => (
                          <li
                            key={line}
                            className="flex gap-1.5 text-[11.5px] leading-[18px] text-[var(--app-muted)]"
                          >
                            <span className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-slate-300" />
                            <span className="min-w-0">{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* 手机端屏太窄，图文挤在一起反而看不清，直接只留文字 */}
                    {item.wide ? null : (
                      <div className="hidden shrink-0 gap-1.5 sm:flex">
                        {item.shots.map((shot) => (
                          <img
                            key={shot.src}
                            src={shot.src}
                            alt={shot.alt}
                            loading="lazy"
                            className="w-[108px] rounded-lg border border-black/5 bg-white"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {item.wide
                    ? item.shots.map((shot) => (
                        <img
                          key={shot.src}
                          src={shot.src}
                          alt={shot.alt}
                          loading="lazy"
                          className="mt-2.5 w-full rounded-lg border border-black/5 bg-white"
                        />
                      ))
                    : null}
                </div>
              )
            })}
          </div>
        </section>

        <section>
          <h3 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--app-muted)] uppercase">
            <Sparkles size={13} className="text-[var(--app-accent)]" />
            两个排版技能，动的范围不一样
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {SKILL_CARDS.map((item) => (
              <ChoiceCard key={item.title} item={item} />
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-[17px] text-[var(--app-muted)]">
            两个技能共用保真约束：原文一字不改，有改动先弹「原文 → 改后」对照，点「仍然应用」才写入，点「放弃」正文不动。
          </p>
        </section>

        <section>
          <h3 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--app-muted)] uppercase">
            <SlidersHorizontal size={13} className="text-[var(--app-accent)]" />
            一个开关，决定配色边界
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {TOGGLES.map((item) => (
              <ChoiceCard key={item.title} item={item} />
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--app-muted)] uppercase">
            <Sparkles size={13} className="text-[var(--app-accent)]" />
            排完之后最常用的三个动作
          </h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {HANDY_ACTIONS.map((action) => {
              const Icon = action.icon
              return (
                <div
                  key={action.title}
                  className="rounded-xl border border-[var(--app-border)] px-3 py-2.5"
                >
                  <div className="flex items-center gap-1.5">
                    <Icon size={13} className="shrink-0 text-[var(--app-accent)]" />
                    <span className="text-[12px] font-medium text-[var(--app-text)]">
                      {action.title}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-[17px] text-[var(--app-muted)]">
                    {action.desc}
                  </p>
                </div>
              )
            })}
          </div>
        </section>

        <details className="group rounded-xl border border-[var(--app-border)]">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3.5 py-2.5 text-[11px] font-semibold tracking-wide text-[var(--app-muted)] uppercase [&::-webkit-details-marker]:hidden">
            <BookOpen size={13} className="text-[var(--app-accent)]" />
            常用排版语法速查
            <span className="ml-auto text-[10px] font-normal normal-case text-slate-400 group-open:hidden">
              展开
            </span>
            <span className="ml-auto hidden text-[10px] font-normal normal-case text-slate-400 group-open:inline">
              收起
            </span>
          </summary>
          <div className="divide-y divide-[var(--app-border)] border-t border-[var(--app-border)]">
            {SYNTAX_HINTS.map((row) => (
              <div
                key={row.syntax}
                className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
              >
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-[var(--app-text)]">
                  {row.syntax}
                </code>
                <span className="text-right text-[var(--app-muted)]">{row.label}</span>
              </div>
            ))}
          </div>
        </details>
      </div>
    </Dialog>
  )
}
