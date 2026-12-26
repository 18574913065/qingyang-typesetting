import { BLOCK_NAMES, type BlockName } from './types'

/**
 * 给模型看的组件目录。
 *
 * 这里刻意不写任何具体数字、公司名、人名 —— `materials.ts` 的 `sample` 里有
 * 「98% / 1200+ / 3.2 倍」，模型会把这些当成文章事实照抄进 `:::stats`。
 * 所以目录里只给「语法签名 + 用途」，内容位置一律用 `<...>` 占位。
 */
export interface CatalogEntry {
  /** 语法签名，数组每一项是一行；`<...>` 是模型要替换的部位 */
  syntax: readonly string[]
  /** 什么情况下用 */
  when: string
  /** 正文从哪来：原文搬运 / 只能写标题 / 没有正文 */
  body: 'original' | 'title' | 'none'
}

/**
 * `Record<BlockName, …>` 是刻意的：将来加第 10 个组件时 TS 会直接报错，
 * 不会出现「渲染器有了、AI 目录里没写、模型永远用不上」这种静默漏配。
 */
export const BLOCK_CATALOG: Record<BlockName, CatalogEntry | null> = {
  // 封面的三行文字（小标签 / 大标题 / 副标题）原文里通常都没有，模型只能编，
  // 而「不新增原文没有的文字」是硬约束，所以直接禁掉。
  cover: null,
  intro: {
    syntax: [':::intro', '<原文开头的一到两句>', ':::'],
    when: '开篇点题。把原文里最有力的 1–2 句原样搬进卡片，不要自己写导语。全文最多一个。',
    body: 'original',
  },
  // 目录在公众号里不能点击跳转，只是视觉装饰；而且它依赖 :::heading，
  // 模型常用原文的 ## 标题，两者一混就渲染成空目录，读者只看到一句提示文字。
  // 素材面板仍可手动插入，AI 不给这个权限。
  toc: null,
  heading: {
    syntax: [':::heading', '<小标题，不超过 20 字>', ':::'],
    when: '每 3–6 段切一节。编号由系统自动生成，不要自己写 01/02。',
    body: 'title',
  },
  quote: {
    syntax: [
      ':::quote',
      '<原文中的一整句>',
      ':::',
      '（原文有明确出处时，加到倒数第二行：—— 出处）',
      '（形态变体：:::quote oneliner 一句话亮点卡；:::quote center 居中金句分隔）',
    ],
    when: '金句、结论句。全文 1–2 个，多了就廉价了。核心结论可用 oneliner 变体、章节间过渡金句可用 center 变体。',
    body: 'original',
  },
  stats: {
    syntax: [':::stats', '<原文里的数字> | <原文里的说明>', ':::'],
    when: '原文出现 2–3 个并列的数字时，一行一组，2–3 行。数字必须原样来自原文。',
    body: 'original',
  },
  gallery: {
    syntax: [':::gallery', '![图片](wx-img:<图片id>)', ':::'],
    when: '同一个位置有 2–3 张图片时，把图片行收进一个画廊块。图片下方的说明行留在块外，紧跟其后。',
    body: 'original',
  },
  dialogue: {
    syntax: [':::dialogue', '左 | <原文里的一整句>', '右 | <原文里的一整句>', ':::'],
    when: '原文本身就是问答或你来我往的对话时。',
    body: 'original',
  },
  divider: {
    syntax: [':::divider dots', ':::'],
    when: '章节之间做视觉停顿。全文不超过 2 个，块内不写任何字。',
    body: 'none',
  },
  steps: {
    syntax: [':::steps', '<步骤标题> | <这一步的做法>', ':::'],
    when: '教程/流程有明确先后步骤时，每步一行「标题 | 做法」，3–6 行。步骤编号由系统自动生成，不要自己写 01/02。',
    body: 'original',
  },
  timeline: {
    syntax: [':::timeline', '<时间点> | <发生的事>', ':::'],
    when: '原文出现按时间排列的发展节点（年月/日期/阶段）时，一行一组「时间 | 事件」，2–5 行。',
    body: 'original',
  },
  cards: {
    syntax: [':::cards', '<对比项名称> | <一句话说明>', ':::'],
    when: '2–4 个并列项横向对比（方案/工具/产品）时，一行一组「名称 | 说明」。',
    body: 'original',
  },
  tags: {
    syntax: [':::tags', '<关键词>', '<关键词>', ':::'],
    when: '章节末或文末收拢 3–6 个关键词时用，每行一个词，不带标点。',
    body: 'original',
  },
  note: {
    syntax: [':::note warn', '<原文里的风险或注意事项句>', ':::'],
    when: '风险、踩坑、注意事项的提醒卡；温和的建议或补充说明用 :::note tip。句子整句照搬原文，全文 1–2 个。',
    body: 'original',
  },
  list: {
    syntax: [':::list', '<要点短语>', '<要点短语>', ':::'],
    when: '3–6 个并列要点收成清单卡时用，每行一条（可写「短语 | 一句话说明」）。',
    body: 'original',
  },
  // 居中块只给手动排版：AI 自动居中容易把该左对齐的正文也居中。
  center: null,
}

/** 允许 AI 使用的组件（cover 被禁） */
const USABLE: readonly BlockName[] = BLOCK_NAMES.filter((name) => BLOCK_CATALOG[name] !== null)

export interface ArticleRecipe {
  type: string
  /** 判断依据，让模型先归类再装配 */
  signal: string
  /** 推荐组合 */
  combo: string
}

/**
 * 7 类文章 → 组件组合。
 *
 * 配方按「能表达什么」倒推；steps / timeline / cards / tags 是从
 * gzh-design-skill 主题库移植的布局组件，教程终于有步骤条、复盘终于有
 * 时间线，不用再拿 heading 的编号硬凑。
 */
export const ARTICLE_RECIPES: readonly ArticleRecipe[] = [
  {
    type: '教程 / 操作指南',
    signal: '有先后顺序、有具体操作',
    combo: 'intro + steps（每步一行）+ note warn（踩坑/风险）+ quote（放金句）；补充说明用 heading',
  },
  {
    type: '盘点 / 清单',
    signal: '并列多项、无严格先后',
    combo: 'intro + heading（按类分组）+ list/cards（清单或对比）+ stats（有数字时）+ tags（收尾关键词）',
  },
  {
    type: '观点 / 深度',
    signal: '一篇讲一个判断，论证为主',
    combo: 'intro + heading（2–4 个）+ quote（放核心结论）+ divider（一处分隔）',
  },
  {
    type: '访谈 / 人物',
    signal: '有对话、有一问一答',
    combo: 'intro + heading + dialogue（对话段落）+ quote（对方最有力的一句）',
  },
  {
    type: '数据复盘',
    signal: '主体是数字和结论',
    combo: 'intro + stats + heading（按维度分）+ timeline（有时间节点时）',
  },
  {
    type: '生活随笔',
    signal: '叙事、感悟、无强论点',
    combo: 'intro + quote + divider，heading 最多 2 个，忌切得太碎',
  },
  {
    type: '案例实战',
    signal: '有背景、有做法、有结果',
    combo: 'intro + heading（背景 / 做法 / 结果）+ stats（结果数据）+ timeline（过程节点）+ gallery（过程图）',
  },
]

/**
 * 组件语法清单，供协议正文使用。
 *
 * 每组是「什么时候用 → 空行 → 语法本体」，用途写在语法之前而不是之后：
 * 旧版用 `1) :::intro` 加缩进的 `用途：…`，两处都在误导 —— 编号前缀让开标记
 * 不再是一行里唯一的内容，缩进的用途行又落在块内部，等于教模型把非组件文字
 * 写进块里。前面留空行也顺带示范了「开标记前后各留一个空行」这条规则。
 */
function buildComponentList(): string {
  return USABLE.map((name) => {
    const entry = BLOCK_CATALOG[name]
    if (!entry) return ''
    return `${entry.when}\n\n${entry.syntax.join('\n')}`
  })
    .filter(Boolean)
    .join('\n\n')
}

/** 配方表，供协议正文使用 */
function buildRecipeList(): string {
  return ARTICLE_RECIPES.map(
    (recipe, index) => `${index + 1}) ${recipe.type}（${recipe.signal}）→ ${recipe.combo}`,
  ).join('\n')
}

/**
 * 结构组件段落（只给「结构重排」用）。
 *
 * 顺序：语法 → 组件 → 配方 → 纪律。保真约束不在这里，已经上移到技能任务文本的
 * C1–C8（那段在提示词最前面，权重更高），这里只讲「怎么摆」，避免同一条规则
 * 在全文出现三四遍——旧版 A1≈B1≈B4≈自检1 就是这种情况，重复反而稀释了重点。
 *
 * 配方措辞是「参考不是法律」：提示词瘦身的结论是给 AI 留灵活空间，
 * 组件怎么组合让它按内容定；底线（宁少勿滥、数字有据、照搬原文）由纪律守。
 */
export function buildStructureSection(): string {
  return `【结构组件】
语法：开标记 :::名称 独占一行，结束标记 ::: 也独占一行，两者前后各留一个空行。全文只能用下面 ${USABLE.length} 个组件，名称一字不差，不要自创。

${buildComponentList()}

【装配配方】按文章类型给的默认组合，是参考不是法律：组件可按内容增减，拿不准就按配方来。
${buildRecipeList()}

【装配纪律】
D1 类型判断不出、或正文不足 6 个自然段时：只保留 intro，其余组件宁缺勿滥。
D2 组件里的每一句都必须整句照搬原文；例外只有两处：C2 允许的标题行、intro 引言卡的导语（允许从原文摘句组合 1–3 句）。
D3 :::stats 的每个数字都必须能在原文中找到，找不到就不用 stats。
D4 禁用 :::cover 与 :::toc：封面要写原文没有的文案，目录在公众号里点不动。`
}

/** 智能排版（纯 Markdown 模式）的替代说明，确保模型知道这次不许碰组件 */
export const NO_STRUCTURE_SECTION = `【纯 Markdown 模式】
不输出任何以 ::: 开头的块。原文若自带 ::: 组件块，删掉标记行、保留块内文字。`
