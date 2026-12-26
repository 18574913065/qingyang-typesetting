export type MaterialCategory = '结构' | '强调' | '图文' | '互动'

export const MATERIAL_CATEGORIES: readonly MaterialCategory[] = ['结构', '强调', '图文', '互动']

export interface Material {
  /**
   * 面板内的唯一 id。大多数与 BlockName 同名；变体素材另起名
   * （如 heading-badge），插入的仍是同一个 :::heading 语法。
   */
  id: string
  /** 面板上显示的中文名 */
  name: string
  category: MaterialCategory
  /** 一句话说明，兼做搜索关键词 */
  hint: string
  /** 插入编辑器的完整语法 */
  sample: string
  /**
   * 插入后要全选的示例文字，必须是 `sample` 的子串。
   * 只给「单段文字」类组件用；多行结构不给，光标落到块末尾。
   */
  select?: string
}

/**
 * 素材元数据。
 *
 * 顺序即面板默认顺序（与 BLOCK_NAMES 一致），面板再按 category 二次分组。
 * 示例文字要能被直接改写，所以不要写「示例一 / 示例二」这类没信息量的占位。
 */
export const MATERIALS: readonly Material[] = [
  {
    id: 'cover',
    name: '封面',
    category: '结构',
    hint: '文章开头的封面：小标签 + 大标题 + 副标题，颜色跟随主题',
    sample: [
      ':::cover',
      'BRAND STORY · 品牌故事',
      '公司介绍',
      '一句话说清你做什么、为谁做',
      ':::',
    ].join('\n'),
    select: '公司介绍',
  },
  {
    id: 'intro',
    name: '引言卡',
    category: '结构',
    hint: '文章开头的导语卡，说明这篇讲什么',
    sample: [
      ':::intro',
      '这里是导语：用一两句话说明这篇内容解决什么问题，为什么值得读完。',
      ':::',
    ].join('\n'),
    select: '这里是导语：用一两句话说明这篇内容解决什么问题，为什么值得读完。',
  },
  {
    id: 'heading',
    name: '章节标题',
    category: '结构',
    hint: '带自动编号的章节标题，会被目录收录',
    sample: [':::heading', '章节标题', ':::'].join('\n'),
    select: '章节标题',
  },
  {
    id: 'heading-badge',
    name: '编号标题',
    category: '结构',
    hint: '居中方块编号 + 左对齐标题，编号自动递增，适合教育、干货分节',
    sample: [':::heading badge', '小节标题', ':::'].join('\n'),
    select: '小节标题',
  },
  {
    id: 'heading-badge-center',
    name: '居中编号标题',
    category: '结构',
    hint: '编号在上、标题居中在下，编号自动递增',
    sample: [':::heading badge center', '小节标题', ':::'].join('\n'),
    select: '小节标题',
  },
  {
    id: 'toc',
    name: '目录',
    category: '结构',
    hint: '按正文的 ## 标题自动生成，没有标题时不显示',
    sample: [':::toc', ':::'].join('\n'),
  },
  {
    id: 'quote',
    name: '金句卡',
    category: '强调',
    hint: '引用一句话，末行可写「—— 作者」署名',
    sample: [':::quote', '把复杂的事说简单，是一种能力。', '—— 清样', ':::'].join('\n'),
    select: '把复杂的事说简单，是一种能力。',
  },
  {
    id: 'stats',
    name: '数据卡',
    category: '强调',
    hint: '并排展示 2–3 组关键数字',
    sample: [
      ':::stats',
      '98% | 用户满意度',
      '1200+ | 服务客户',
      '3.2 倍 | 效率提升',
      ':::',
    ].join('\n'),
  },
  {
    id: 'gallery',
    name: '图片画廊',
    category: '图文',
    hint: '两张并排、三张成三列，每张可带图注',
    sample: [
      ':::gallery',
      '![图注一](wx-img:slot-1)',
      '![图注二](wx-img:slot-2)',
      ':::',
    ].join('\n'),
  },
  {
    id: 'dialogue',
    name: '对话气泡',
    category: '互动',
    hint: '左右交替的对话气泡，可带角色名',
    sample: [
      ':::dialogue',
      '左 | 这是对方的观点，先把问题摆出来。',
      '右 | 这是你的回答，可以稍微展开一点。',
      ':::',
    ].join('\n'),
  },
  {
    id: 'divider',
    name: '分割线',
    category: '结构',
    hint: '点阵、细线或短线，用来分隔段落',
    sample: [':::divider dots', ':::'].join('\n'),
  },
  {
    id: 'steps',
    name: '步骤条',
    category: '结构',
    hint: '带编号的步骤卡，适合教程和操作流程',
    sample: [
      ':::steps',
      '第一步：准备环境 | 安装依赖并确认版本。',
      '第二步：执行操作 | 按顺序完成关键动作。',
      '第三步：检查结果 | 确认输出符合预期。',
      ':::',
    ].join('\n'),
  },
  {
    id: 'timeline',
    name: '时间线',
    category: '结构',
    hint: '竖轴时间线，适合发展历程和复盘节点',
    sample: [
      ':::timeline',
      '2024 年初 | 立项，完成需求调研。',
      '2024 年中 | 上线第一个可用版本。',
      '现在 | 覆盖主要使用场景。',
      ':::',
    ].join('\n'),
  },
  {
    id: 'cards',
    name: '并列卡',
    category: '强调',
    hint: '2–4 组横向对比卡，适合方案与工具对比',
    sample: [
      ':::cards',
      '方案一 | 成本可控，需要自己维护。',
      '方案二 | 上手更快，灵活度略低。',
      '方案三 | 兼顾两者，复杂度更高。',
      ':::',
    ].join('\n'),
  },
  {
    id: 'tags',
    name: '关键词标签',
    category: '强调',
    hint: '一行药丸标签，收拢章节或全文关键词',
    sample: [':::tags', '关键词一', '关键词二', '关键词三', ':::'].join('\n'),
    select: '关键词一',
  },
  {
    id: 'note',
    name: '提示卡',
    category: '强调',
    hint: '风险提醒或建议补充：warn 警示，tip 建议',
    sample: [
      ':::note warn',
      '这里是风险提示：把原文里的注意事项整句放进来。',
      ':::',
    ].join('\n'),
    select: '这里是风险提示：把原文里的注意事项整句放进来。',
  },
  {
    id: 'list',
    name: '清单卡',
    category: '结构',
    hint: '胶囊清单：每行一条要点，可带一句话说明',
    sample: [
      ':::list',
      '要点一 | 一句话说明',
      '要点二 | 一句话说明',
      '要点三',
      ':::',
    ].join('\n'),
  },
]
