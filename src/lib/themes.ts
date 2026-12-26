import type { CSSProperties } from 'react'

export interface ThemeStyles {
  container: CSSProperties
  h1: CSSProperties
  h2: CSSProperties
  h3: CSSProperties
  h4: CSSProperties
  p: CSSProperties
  a: CSSProperties
  strong: CSSProperties
  em: CSSProperties
  blockquote: CSSProperties
  ul: CSSProperties
  ol: CSSProperties
  li: CSSProperties
  hr: CSSProperties
  code: CSSProperties
  pre: CSSProperties
  img: CSSProperties
  table: CSSProperties
  th: CSSProperties
  td: CSSProperties
}

export interface Theme {
  id: string
  name: string
  group: string
  description: string
  accent: string
  surface: string
  styles: ThemeStyles
  /** kit 版式 id（可选）。仅渲染层分流用，41 套皮肤主题都不带这个字段 */
  kitId?: string
}

const SANS =
  "-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei','Helvetica Neue',sans-serif"
const SERIF = "Georgia,'Songti SC','SimSun','Noto Serif SC',serif"
const MONO =
  "'JetBrains Mono','SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace"

type StylePatch = { [K in keyof ThemeStyles]?: CSSProperties }

function base(accent: string, text: string): ThemeStyles {
  return {
    container: {
      fontFamily: SANS,
      fontSize: '16px',
      lineHeight: '1.85',
      letterSpacing: '0.5px',
      color: text,
      backgroundColor: 'transparent',
      textAlign: 'left',
      wordBreak: 'break-word',
    },
    h1: {
      margin: '0 0 24px',
      fontSize: '22px',
      fontWeight: '700',
      lineHeight: '1.5',
      color: text,
      textAlign: 'center',
      letterSpacing: '1px',
    },
    h2: {
      margin: '32px 0 18px',
      fontSize: '19px',
      fontWeight: '700',
      lineHeight: '1.5',
      color: text,
      paddingLeft: '12px',
      borderLeft: `4px solid ${accent}`,
    },
    h3: {
      margin: '24px 0 12px',
      fontSize: '17px',
      fontWeight: '600',
      lineHeight: '1.5',
      color: text,
    },
    h4: {
      margin: '20px 0 10px',
      fontSize: '16px',
      fontWeight: '600',
      lineHeight: '1.5',
      color: text,
    },
    p: { margin: '0 0 16px', lineHeight: '1.85' },
    a: {
      color: accent,
      textDecoration: 'none',
      borderBottom: `1px solid ${accent}`,
      fontWeight: '500',
    },
    strong: { fontWeight: '700', color: text },
    em: { fontStyle: 'italic' },
    blockquote: {
      margin: '0 0 18px',
      padding: '12px 16px',
      borderLeft: `4px solid ${accent}`,
      backgroundColor: '#f7f8fa',
      color: '#5a6474',
      fontSize: '15px',
      lineHeight: '1.75',
      borderRadius: '0 6px 6px 0',
    },
    ul: { margin: '0 0 16px', paddingLeft: '22px' },
    ol: { margin: '0 0 16px', paddingLeft: '22px' },
    li: { marginBottom: '8px', lineHeight: '1.85' },
    hr: { border: 'none', borderTop: `1px dashed ${accent}`, margin: '28px 0' },
    code: {
      fontFamily: MONO,
      fontSize: '14px',
      color: accent,
      backgroundColor: '#f1f3f7',
      padding: '2px 6px',
      borderRadius: '4px',
    },
    pre: {
      margin: '0 0 18px',
      padding: '16px',
      backgroundColor: '#f6f7fa',
      borderRadius: '8px',
      overflowX: 'auto',
      fontSize: '13px',
      lineHeight: '1.7',
      fontFamily: MONO,
      color: '#334155',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-all',
    },
    img: {
      maxWidth: '100%',
      borderRadius: '8px',
      display: 'block',
      margin: '0 auto',
    },
    table: {
      width: '100%',
      borderCollapse: 'collapse',
      margin: '0 0 18px',
      fontSize: '15px',
    },
    th: {
      border: '1px solid #e2e6ee',
      padding: '8px 10px',
      backgroundColor: '#f4f6fa',
      fontWeight: '600',
    },
    td: { border: '1px solid #e2e6ee', padding: '8px 10px' },
  }
}

function makeStyles(accent: string, text: string, patch: StylePatch): ThemeStyles {
  const defaults = base(accent, text)
  const out = {} as ThemeStyles
  for (const key of Object.keys(defaults) as (keyof ThemeStyles)[]) {
    out[key] = { ...defaults[key], ...(patch[key] ?? {}) }
  }
  return out
}

interface ThemeInput {
  id: string
  name: string
  group: string
  description: string
  accent: string
  surface: string
  text?: string
  patch?: StylePatch
}

function define(input: ThemeInput): Theme {
  const text = input.text ?? '#333333'
  return {
    id: input.id,
    name: input.name,
    group: input.group,
    description: input.description,
    accent: input.accent,
    surface: input.surface,
    styles: makeStyles(input.accent, text, input.patch ?? {}),
  }
}

export const themes: Theme[] = [
  define({
    id: 'minimal-black',
    name: '极简黑',
    group: '极简',
    description: '黑白灰无彩色，字距干净、层次靠字重，适合干货长文与知识整理',
    accent: '#1f1f1f',
    surface: '#ffffff',
    patch: {
      h2: {
        paddingLeft: '0',
        borderLeft: 'none',
        borderBottom: '2px solid #1f1f1f',
        paddingBottom: '6px',
      },
      blockquote: { borderLeft: '4px solid #d4d4d4', backgroundColor: '#f6f6f6' },
      code: { color: '#1f1f1f', backgroundColor: '#f0f0f0' },
    },
  }),
  define({
    id: 'fresh-blue',
    name: '清爽蓝',
    group: '清新',
    description: '蓝色细线标题，正文疏朗透气，适合操作教程与功能说明',
    accent: '#2f7ff0',
    surface: '#ffffff',
    patch: { blockquote: { backgroundColor: '#eef5ff', color: '#3c5b86' } },
  }),
  define({
    id: 'business-blue',
    name: '商务深蓝',
    group: '商务',
    description: '深蓝实色标题块，稳重专业，适合行业报告、季度总结与战略复盘',
    accent: '#1b3a6b',
    surface: '#ffffff',
    text: '#2b3445',
    patch: {
      h1: { color: '#1b3a6b' },
      h2: {
        paddingLeft: '0',
        borderLeft: 'none',
        backgroundColor: '#1b3a6b',
        color: '#ffffff',
        padding: '7px 14px',
        borderRadius: '4px',
        fontSize: '17px',
      },
      hr: { borderTop: '1px solid #dbe2ef' },
    },
  }),
  define({
    id: 'business-red',
    name: '商务红',
    group: '商务',
    description: '红色强调线，语气果断，适合营销方案、招商文案与销售话术',
    accent: '#b3261e',
    surface: '#ffffff',
    text: '#2f2a2a',
    patch: {
      h2: {
        paddingLeft: '0',
        borderLeft: 'none',
        borderBottom: '2px solid #b3261e',
        paddingBottom: '6px',
      },
      strong: { color: '#b3261e' },
    },
  }),
  define({
    id: 'orange-vitality',
    name: '活力橙',
    group: '清新',
    description: '高饱和橙色下划线，节奏明快，适合活动推广与限时促销',
    accent: '#f2721b',
    surface: '#ffffff',
    patch: {
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        borderBottom: '3px solid #f2721b',
        paddingBottom: '6px',
      },
      blockquote: { backgroundColor: '#fff6ee', color: '#8a5a2b' },
    },
  }),
  define({
    id: 'green-fresh',
    name: '翠绿清新',
    group: '清新',
    description: '浅绿圆角标题块，自然疗愈感，适合健康生活与身心平衡话题',
    accent: '#17a673',
    surface: '#ffffff',
    patch: {
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#e8f8f1',
        color: '#0f7a55',
        padding: '8px 14px',
        borderRadius: '20px',
        fontSize: '17px',
      },
      blockquote: { backgroundColor: '#eefaf5', borderLeft: '4px solid #17a673' },
    },
  }),
  define({
    id: 'morandi',
    name: '莫兰迪',
    group: '文艺',
    description: '低饱和高级灰，柔和克制，适合美学观察、设计赏鉴与视觉类内容',
    accent: '#94a3b8',
    surface: '#fbfaf8',
    text: '#4b5563',
    patch: {
      container: { backgroundColor: '#fbfaf8' },
      h1: { color: '#4b5563', letterSpacing: '3px' },
      h2: {
        borderLeft: '4px solid #b6bec9',
        color: '#4b5563',
        fontSize: '18px',
      },
      blockquote: { backgroundColor: '#f3f2ef', borderLeft: '4px solid #cfc9c0' },
    },
  }),
  define({
    id: 'pink-soft',
    name: '温柔粉',
    group: '文艺',
    description: '浅粉圆角标题块，亲和温暖，适合情感故事、亲子日常与生活随笔',
    accent: '#f06a9a',
    surface: '#ffffff',
    patch: {
      h1: { color: '#e0568a' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#fff0f5',
        color: '#d94f83',
        padding: '8px 14px',
        borderRadius: '8px',
        fontSize: '17px',
      },
      blockquote: { backgroundColor: '#fff5f8', borderLeft: '4px solid #f7b8ce' },
      a: { color: '#e0568a' },
    },
  }),
  define({
    id: 'taro-purple',
    name: '香芋紫',
    group: '文艺',
    description: '香芋紫细线标题，温柔有辨识度，适合心理成长与女性话题',
    accent: '#8a6ad6',
    surface: '#ffffff',
    patch: {
      h2: { borderLeft: '4px solid #8a6ad6', color: '#5f47a0' },
      blockquote: { backgroundColor: '#f6f2ff', borderLeft: '4px solid #c3b0f0' },
    },
  }),
  define({
    id: 'dark-night',
    name: '暗夜黑',
    group: '深色',
    description: '深灰底配冷蓝，暗色护眼，适合夜读长文、深夜电台与睡前读物',
    accent: '#6a8dff',
    surface: '#2b2f38',
    text: '#e6e8ee',
    patch: {
      container: { backgroundColor: '#2b2f38', color: '#e6e8ee' },
      h1: { color: '#ffffff' },
      h2: { color: '#ffffff', borderLeft: '4px solid #6a8dff' },
      h3: { color: '#f1f3f8' },
      h4: { color: '#f1f3f8' },
      strong: { color: '#ffffff' },
      a: { color: '#8fb0ff', borderBottom: '1px solid #8fb0ff' },
      blockquote: {
        backgroundColor: '#343943',
        color: '#b9c0ce',
        borderLeft: '4px solid #6a8dff',
      },
      code: { backgroundColor: '#3a3f4b', color: '#8bd5ff' },
      pre: { backgroundColor: '#22262e', color: '#c9d4e3' },
      hr: { borderTop: '1px dashed #4a5160' },
      th: { border: '1px solid #454b58', backgroundColor: '#343943', color: '#ffffff' },
      td: { border: '1px solid #454b58' },
    },
  }),
  define({
    id: 'newspaper',
    name: '报刊风',
    group: '文艺',
    description: '衬线排版配居中标题，暖白纸底，适合人物专访与深度报道',
    accent: '#8b1a1a',
    surface: '#fdfbf7',
    text: '#1f1f1f',
    patch: {
      container: { fontFamily: SERIF, backgroundColor: '#fdfbf7', lineHeight: '2' },
      h1: { fontFamily: SERIF, fontSize: '23px', letterSpacing: '2px' },
      h2: {
        fontFamily: SERIF,
        borderLeft: 'none',
        paddingLeft: '0',
        textAlign: 'center',
        borderTop: '3px double #8b1a1a',
        paddingTop: '10px',
      },
      h3: { fontFamily: SERIF },
      p: { textIndent: '2em', lineHeight: '2' },
      blockquote: {
        fontFamily: SERIF,
        backgroundColor: '#f5f0e6',
        borderLeft: '4px solid #8b1a1a',
        textIndent: '0',
      },
      li: { lineHeight: '2' },
      hr: { borderTop: '1px solid #d8cfbc' },
    },
  }),
  define({
    id: 'journal',
    name: '文艺手账',
    group: '文艺',
    description: '暖木色配虚线分隔，像翻一本手账，适合日常记录与读书笔记',
    accent: '#c98a3c',
    surface: '#fffdf8',
    text: '#4a4038',
    patch: {
      container: { backgroundColor: '#fffdf8' },
      h1: {
        borderBottom: '2px dashed #e2c79a',
        paddingBottom: '10px',
        color: '#a9712a',
      },
      h2: { borderLeft: '4px solid #c98a3c', color: '#8a5c1e' },
      blockquote: {
        backgroundColor: '#fdf7ee',
        borderLeft: '4px solid #e6c795',
        color: '#6b5b45',
      },
      hr: { borderTop: '2px dashed #e2c79a' },
    },
  }),
  define({
    id: 'card-outline',
    name: '卡片描边',
    group: '商务',
    description: '描边分区，层级一眼可见，适合流程说明、制度条款与操作清单',
    accent: '#3b6cf0',
    surface: '#ffffff',
    text: '#2b3445',
    patch: {
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        border: '1px solid #cddaf7',
        borderLeftWidth: '4px',
        borderLeftStyle: 'solid',
        borderLeftColor: '#3b6cf0',
        backgroundColor: '#f7f9ff',
        padding: '10px 14px',
        borderRadius: '8px',
        fontSize: '17px',
      },
      blockquote: {
        border: '1px solid #e3e8f4',
        borderLeft: '4px solid #3b6cf0',
        borderRadius: '8px',
        backgroundColor: '#fbfcff',
      },
    },
  }),
  define({
    id: 'capsule',
    name: '圆角胶囊',
    group: '商务',
    description: '胶囊形标题，圆润亲和，适合品牌介绍、产品说明与公司简介',
    accent: '#4f46e5',
    surface: '#ffffff',
    patch: {
      h1: {
        display: 'inline-block',
        backgroundColor: '#eef0ff',
        color: '#4338ca',
        padding: '6px 18px',
        borderRadius: '999px',
        fontSize: '20px',
      },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#4f46e5',
        color: '#ffffff',
        padding: '6px 16px',
        borderRadius: '999px',
        fontSize: '17px',
        display: 'inline-block',
      },
      blockquote: { backgroundColor: '#f2f3ff', borderLeft: '4px solid #c7cbf8' },
    },
  }),
  define({
    id: 'gradient-title',
    name: '渐变标题',
    group: '清新',
    description: '紫调渐变标题栏，视觉冲击强，适合新品发布与重要公告',
    accent: '#6d28d9',
    surface: '#ffffff',
    patch: {
      h1: {
        backgroundColor: '#6d28d9',
        backgroundImage: 'linear-gradient(90deg,#6d28d9,#db2777)',
        color: '#ffffff',
        padding: '12px 16px',
        borderRadius: '10px',
        fontSize: '20px',
      },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#7c3aed',
        backgroundImage: 'linear-gradient(90deg,#7c3aed,#ec4899)',
        color: '#ffffff',
        padding: '8px 16px',
        borderRadius: '8px',
        fontSize: '17px',
      },
      strong: { color: '#7c3aed' },
      blockquote: { backgroundColor: '#f7f3ff', borderLeft: '4px solid #c4b5fd' },
    },
  }),
  define({
    id: 'tech-blue',
    name: '科技蓝',
    group: '科技',
    description: '淡蓝底色块配网格标题，理性清爽，适合技术方案与产品解读',
    accent: '#2563eb',
    surface: '#e4f2ff',
    text: '#1e293b',
    patch: {
      container: { backgroundColor: '#e4f2ff' },
      h1: { color: '#1d4ed8', letterSpacing: '2px' },
      h2: {
        borderLeft: '4px solid #2563eb',
        backgroundColor: '#eff6ff',
        padding: '8px 12px',
        borderRadius: '0 8px 8px 0',
        fontSize: '18px',
      },
      blockquote: {
        backgroundColor: '#f1f5f9',
        borderLeft: '4px solid #2563eb',
        color: '#46536b',
      },
      code: { backgroundColor: '#e8f0fe', color: '#1d4ed8' },
      pre: { backgroundColor: '#0f1b2d', color: '#a5d8ff' },
      hr: { borderTop: '1px solid #dbe3f0' },
    },
  }),
  define({
    id: 'terminal-green',
    name: '终端绿',
    group: '科技',
    description: '深底绿字，终端既视感，适合代码讲解、运维笔记与开发者内容',
    accent: '#22c55e',
    surface: '#0f1720',
    text: '#cbd5e1',
    patch: {
      container: { backgroundColor: '#0f1720', color: '#cbd5e1' },
      h1: { color: '#7ee787', fontFamily: MONO, letterSpacing: '1px' },
      h2: {
        color: '#7ee787',
        fontFamily: MONO,
        borderLeft: '4px solid #22c55e',
        fontSize: '18px',
      },
      h3: { color: '#d5f5e3' },
      h4: { color: '#d5f5e3' },
      strong: { color: '#7ee787' },
      a: { color: '#5ac8fa', borderBottom: '1px solid #5ac8fa' },
      blockquote: {
        backgroundColor: '#16202b',
        color: '#93a3b8',
        borderLeft: '4px solid #22c55e',
      },
      code: { backgroundColor: '#16202b', color: '#7ee787' },
      pre: { backgroundColor: '#0b1220', color: '#7ee787' },
      hr: { borderTop: '1px dashed #2b3644' },
      th: { border: '1px solid #2b3644', backgroundColor: '#16202b', color: '#7ee787' },
      td: { border: '1px solid #2b3644' },
    },
  }),
  define({
    id: 'festival-red',
    name: '节庆红',
    group: '节庆',
    description: '高饱和中国红实色标题块，热闹喜庆，适合节日推送与庆典通知',
    accent: '#d7263d',
    surface: '#fffdf9',
    patch: {
      container: { backgroundColor: '#fffdf9' },
      h1: { color: '#d7263d', fontSize: '23px' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#d7263d',
        color: '#fff6d8',
        padding: '8px 14px',
        borderRadius: '6px',
        fontSize: '17px',
      },
      strong: { color: '#d7263d' },
      blockquote: { backgroundColor: '#fff4f0', borderLeft: '4px solid #f3b0a3' },
    },
  }),
  define({
    id: 'newyear-gold',
    name: '新年金',
    group: '节庆',
    description: '金红配色，下划线标题端正，适合新年祝福、年会与开工寄语',
    accent: '#c9a227',
    surface: '#fffdf5',
    patch: {
      container: { backgroundColor: '#fffdf5' },
      h1: {
        backgroundColor: '#8c1c13',
        backgroundImage: 'linear-gradient(90deg,#8c1c13,#c9a227)',
        color: '#fff8e1',
        padding: '12px 16px',
        borderRadius: '8px',
        fontSize: '21px',
      },
      h2: {
        borderLeft: '4px solid #c9a227',
        color: '#8c1c13',
      },
      strong: { color: '#a9801a' },
      blockquote: { backgroundColor: '#fff8e6', borderLeft: '4px solid #e6cd85' },
      hr: { borderTop: '2px double #c9a227' },
    },
  }),
  define({
    id: 'christmas',
    name: '圣诞绿',
    group: '节庆',
    description: '红绿撞色配实色绿标题，圣诞氛围浓，适合节日活动与年终福利',
    accent: '#157347',
    surface: '#ffffff',
    patch: {
      h1: { color: '#157347' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#157347',
        color: '#ffffff',
        padding: '8px 14px',
        borderRadius: '6px',
        fontSize: '17px',
      },
      strong: { color: '#c0392b' },
      a: { color: '#c0392b', borderBottom: '1px solid #c0392b' },
      blockquote: { backgroundColor: '#f0f9f4', borderLeft: '4px solid #157347' },
      hr: { borderTop: '2px dashed #c0392b' },
    },
  }),
  define({
    id: 'sakura',
    name: '樱花季',
    group: '清新',
    description: '淡粉樱色配细下划线，轻盈柔美，适合春日纪事与情绪化短文',
    accent: '#e58fa8',
    surface: '#fffbfc',
    patch: {
      container: { backgroundColor: '#fffbfc' },
      h1: { color: '#d4748f', letterSpacing: '2px' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        borderBottom: '2px solid #f6cdd8',
        color: '#c9607c',
        paddingBottom: '6px',
        fontSize: '18px',
      },
      blockquote: { backgroundColor: '#fff5f8', borderLeft: '4px solid #f6cdd8', color: '#8a6470' },
      hr: { borderTop: '1px dashed #f4c4d2' },
    },
  }),
  define({
    id: 'klein-blue',
    name: '克莱因蓝',
    group: '极简',
    description: '克莱因蓝粗线标题，克制而强烈，适合品牌宣言与立场表达',
    accent: '#002fa7',
    surface: '#ffffff',
    text: '#1c1c1c',
    patch: {
      h1: { color: '#002fa7', fontSize: '24px', letterSpacing: '3px' },
      h2: {
        borderLeft: '6px solid #002fa7',
        color: '#002fa7',
        paddingLeft: '14px',
      },
      strong: { color: '#002fa7' },
      blockquote: { backgroundColor: '#f0f3fc', borderLeft: '6px solid #002fa7', color: '#33416b' },
      hr: { borderTop: '2px solid #002fa7' },
    },
  }),
  define({
    id: 'amber',
    name: '琥珀暖阳',
    group: '文艺',
    description: '暖橙棕调，像午后阳光，适合个人叙事、成长故事与回忆散文',
    accent: '#d97706',
    surface: '#fffcf6',
    text: '#443528',
    patch: {
      container: { backgroundColor: '#fffcf6' },
      h1: { color: '#b45309' },
      h2: { borderLeft: '4px solid #d97706', color: '#92400e' },
      blockquote: { backgroundColor: '#fff7ea', borderLeft: '4px solid #f0c98a', color: '#6b5540' },
      hr: { borderTop: '1px dashed #e8cfa8' },
    },
  }),
  define({
    id: 'ink-wash',
    name: '水墨风',
    group: '文艺',
    description: '灰墨衬线配居中标题，东方留白，适合文化随笔、诗词解读与书画',
    accent: '#37474f',
    surface: '#faf9f6',
    text: '#2f3437',
    patch: {
      container: { fontFamily: SERIF, backgroundColor: '#faf9f6', lineHeight: '1.95' },
      h1: { fontFamily: SERIF, letterSpacing: '6px', color: '#37474f' },
      h2: {
        fontFamily: SERIF,
        borderLeft: 'none',
        paddingLeft: '0',
        textAlign: 'center',
        color: '#37474f',
        borderBottom: '1px solid #cfd4d6',
        paddingBottom: '8px',
      },
      h3: { fontFamily: SERIF },
      blockquote: {
        fontFamily: SERIF,
        backgroundColor: '#f2f1ed',
        borderLeft: '4px solid #b9bfc2',
        color: '#5c6467',
      },
      hr: { borderTop: '1px solid #ddd9d1' },
    },
  }),
  define({
    id: 'neon-cyber',
    name: '霓虹赛博',
    group: '科技',
    description: '深紫底配霓虹青，赛博朋克风，适合 AI、潮流数码与游戏话题',
    accent: '#22d3ee',
    surface: '#141026',
    text: '#e6e1ff',
    patch: {
      container: { backgroundColor: '#141026', color: '#e6e1ff' },
      h1: {
        color: '#f0abfc',
        letterSpacing: '2px',
      },
      h2: {
        color: '#22d3ee',
        borderLeft: '4px solid #a855f7',
        backgroundColor: '#1d1735',
        padding: '8px 12px',
        borderRadius: '0 8px 8px 0',
        fontSize: '18px',
      },
      h3: { color: '#c4b5fd' },
      h4: { color: '#c4b5fd' },
      strong: { color: '#f0abfc' },
      a: { color: '#22d3ee', borderBottom: '1px solid #22d3ee' },
      blockquote: {
        backgroundColor: '#1d1735',
        color: '#b9b0e0',
        borderLeft: '4px solid #a855f7',
      },
      code: { backgroundColor: '#241c3d', color: '#22d3ee' },
      pre: { backgroundColor: '#0e0b1c', color: '#a5f3fc' },
      hr: { borderTop: '1px dashed #3b2f60' },
      th: { border: '1px solid #3b2f60', backgroundColor: '#241c3d', color: '#22d3ee' },
      td: { border: '1px solid #3b2f60' },
    },
  }),
  define({
    id: 'mint-fresh',
    name: '薄荷气泡',
    group: '清新',
    description: '清透薄荷青，虚线标题轻快，适合减脂打卡、运动记录与饮食计划',
    accent: '#0d9488',
    surface: '#f7fdfc',
    patch: {
      container: { backgroundColor: '#f7fdfc' },
      h1: { color: '#0f766e' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        display: 'inline-block',
        color: '#0f766e',
        borderBottom: '2px dashed #5eead4',
        paddingBottom: '5px',
        fontSize: '18px',
      },
      blockquote: {
        backgroundColor: '#ecfdf9',
        borderLeft: '4px solid #2dd4bf',
        color: '#3f6f68',
      },
      code: { backgroundColor: '#e6faf5', color: '#0f766e' },
      hr: { borderTop: '1px dashed #99f6e4' },
    },
  }),
  define({
    id: 'ocean-mist',
    name: '海雾青蓝',
    group: '清新',
    description: '青蓝浅底色块标题，冷静克制，适合知识科普、行业洞察与周报解读',
    accent: '#0284c7',
    surface: '#ffffff',
    patch: {
      h1: { color: '#0369a1', letterSpacing: '1px' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#e0f2fe',
        color: '#075985',
        padding: '8px 14px',
        borderRadius: '0 18px 18px 0',
        fontSize: '17px',
      },
      blockquote: {
        backgroundColor: '#f0f9ff',
        borderLeft: '4px solid #38bdf8',
        color: '#3f5f76',
      },
      code: { backgroundColor: '#e0f2fe', color: '#0369a1' },
      hr: { borderTop: '1px solid #bae6fd' },
    },
  }),
  define({
    id: 'sunset-glow',
    name: '落日橘粉',
    group: '清新',
    description: '橘粉渐变标题，暖光氛围，适合旅行游记、Vlog 与生活分享',
    accent: '#f97316',
    surface: '#ffffff',
    patch: {
      h1: {
        backgroundImage: 'linear-gradient(90deg,#f97316,#ec4899)',
        backgroundColor: '#f97316',
        color: '#ffffff',
        padding: '12px 16px',
        borderRadius: '12px',
        fontSize: '20px',
      },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        display: 'inline-block',
        backgroundImage: 'linear-gradient(90deg,#fb923c,#f472b6)',
        backgroundColor: '#fb923c',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
        borderBottom: '3px solid #fdba74',
        paddingBottom: '5px',
        fontSize: '18px',
      },
      strong: { color: '#ea580c' },
      blockquote: {
        backgroundColor: '#fff7ed',
        borderLeft: '4px solid #fdba74',
        color: '#92502c',
      },
      hr: { borderTop: '1px dashed #fed7aa' },
    },
  }),
  define({
    id: 'ink-purple',
    name: '黛紫书卷',
    group: '文艺',
    description: '衬线紫调配居中标题，书卷气，适合书评影评、人文随笔与专栏',
    accent: '#5b4a8a',
    surface: '#fcfbfe',
    text: '#3d3653',
    patch: {
      container: { fontFamily: SERIF, backgroundColor: '#fcfbfe', lineHeight: '1.95' },
      h1: { fontFamily: SERIF, color: '#5b4a8a', letterSpacing: '3px' },
      h2: {
        fontFamily: SERIF,
        borderLeft: 'none',
        paddingLeft: '0',
        textAlign: 'center',
        color: '#5b4a8a',
        letterSpacing: '2px',
        fontSize: '19px',
      },
      h3: { fontFamily: SERIF },
      p: { textIndent: '2em', lineHeight: '1.95' },
      blockquote: {
        fontFamily: SERIF,
        backgroundColor: '#f4f1fa',
        borderLeft: '4px solid #b6a8d8',
        color: '#5d5377',
        textIndent: '0',
      },
      hr: { borderTop: '1px solid #ddd6ee' },
    },
  }),
  define({
    id: 'coffee-mocha',
    name: '摩卡慢递',
    group: '文艺',
    description: '奶咖底配沉稳棕调，慢下来读，适合美食探店、咖啡文化与慢生活',
    accent: '#8a6a4f',
    surface: '#fbf7f2',
    text: '#4a3c30',
    patch: {
      container: { backgroundColor: '#fbf7f2' },
      h1: { color: '#6f5138', letterSpacing: '2px' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        backgroundColor: '#8a6a4f',
        color: '#fdf9f4',
        padding: '7px 14px',
        borderRadius: '4px 20px 20px 4px',
        fontSize: '17px',
      },
      strong: { color: '#6f5138' },
      blockquote: {
        backgroundColor: '#f4ede4',
        borderLeft: '4px solid #c4a882',
        color: '#6b5a49',
      },
      code: { backgroundColor: '#f0e7db', color: '#6f5138' },
      hr: { borderTop: '1px dashed #dcc9b2' },
    },
  }),
  define({
    id: 'retro-cream',
    name: '复古奶油',
    group: '文艺',
    description: '奶油底配砖红下划线，胶片怀旧感，适合老物件与城市记忆',
    accent: '#e0704f',
    surface: '#fff9f0',
    text: '#43382e',
    patch: {
      container: { backgroundColor: '#fff9f0' },
      h1: { color: '#b8552f', letterSpacing: '4px', fontSize: '23px' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        display: 'inline-block',
        color: '#b8552f',
        borderTop: '1px solid #e8c9a8',
        borderBottom: '1px solid #e8c9a8',
        padding: '6px 16px',
        fontSize: '17px',
      },
      strong: { color: '#b8552f' },
      blockquote: {
        backgroundColor: '#fdf3e3',
        borderLeft: '4px solid #e0a878',
        color: '#7a6450',
      },
      code: { backgroundColor: '#f8ecdc', color: '#b8552f' },
      hr: { borderTop: '2px dotted #e0a878' },
    },
  }),
  define({
    id: 'elegant-gold',
    name: '鎏金雅黑',
    group: '商务',
    description: '黑金配色，克制的下划线标题，适合品牌故事、年度盘点与高端发布',
    accent: '#a3842c',
    surface: '#ffffff',
    text: '#26221c',
    patch: {
      h1: { fontFamily: SERIF, color: '#26221c', letterSpacing: '4px', fontSize: '23px' },
      h2: {
        fontFamily: SERIF,
        borderLeft: 'none',
        paddingLeft: '0',
        color: '#26221c',
        borderBottom: '1px solid #d8c48e',
        paddingBottom: '8px',
        fontSize: '18px',
      },
      strong: { color: '#8a6d1f' },
      em: { color: '#8a6d1f' },
      blockquote: {
        backgroundColor: '#faf7ef',
        borderLeft: '4px solid #d8c48e',
        color: '#5c523c',
      },
      code: { backgroundColor: '#f5f1e6', color: '#8a6d1f' },
      hr: { borderTop: '2px double #d8c48e' },
      th: { border: '1px solid #e6dfc8', backgroundColor: '#faf7ef' },
      td: { border: '1px solid #e6dfc8' },
    },
  }),
  define({
    id: 'scholar-green',
    name: '墨绿学究',
    group: '极简',
    description: '墨绿粗条标题，版式克制沉稳，适合论文解读、研究笔记与专业长文',
    accent: '#1e5c48',
    surface: '#ffffff',
    text: '#26332e',
    patch: {
      h1: { fontFamily: SERIF, color: '#1e5c48', letterSpacing: '2px' },
      h2: {
        borderLeft: '6px solid #1e5c48',
        color: '#1e5c48',
        paddingLeft: '14px',
        fontSize: '18px',
      },
      h3: { color: '#2e6b56' },
      strong: { color: '#1e5c48' },
      blockquote: {
        backgroundColor: '#f2f7f4',
        borderLeft: '4px solid #7aa898',
        color: '#4a5d54',
      },
      code: { backgroundColor: '#eaf2ee', color: '#1e5c48' },
      hr: { borderTop: '1px solid #cfe0d7' },
    },
  }),
  define({
    id: 'obsidian-gold',
    name: '曜石鎏金',
    group: '深色',
    description: '纯黑底鎏金点缀，深夜氛围，适合情感专栏、夜间电台与暗色美学',
    accent: '#e2b96f',
    surface: '#0e0e12',
    text: '#e8e4dc',
    patch: {
      container: { backgroundColor: '#0e0e12', color: '#e8e4dc' },
      h1: { color: '#e2b96f', fontFamily: SERIF, letterSpacing: '4px' },
      h2: {
        color: '#e2b96f',
        borderLeft: 'none',
        paddingLeft: '0',
        borderBottom: '1px solid #4a3f28',
        paddingBottom: '8px',
        fontSize: '18px',
      },
      h3: { color: '#efe8d8' },
      h4: { color: '#efe8d8' },
      strong: { color: '#f0d9a8' },
      a: { color: '#e2b96f', borderBottom: '1px solid #e2b96f' },
      blockquote: {
        backgroundColor: '#17171d',
        color: '#b3ab99',
        borderLeft: '4px solid #e2b96f',
      },
      code: { backgroundColor: '#1c1c24', color: '#e2b96f' },
      pre: { backgroundColor: '#0a0a0e', color: '#d8c9a5' },
      hr: { borderTop: '1px dashed #4a3f28' },
      th: { border: '1px solid #3a3527', backgroundColor: '#17171d', color: '#e2b96f' },
      td: { border: '1px solid #3a3527' },
    },
  }),
  define({
    id: 'candy-pop',
    name: '糖果汽水',
    group: '节庆',
    description: '玫红撞柠檬黄的胶囊标题，童趣明快，适合亲子活动与生日祝福',
    accent: '#f43f5e',
    surface: '#ffffff',
    patch: {
      h1: { color: '#e11d48' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        display: 'inline-block',
        backgroundColor: '#fff1a8',
        color: '#be123c',
        padding: '7px 16px',
        borderRadius: '999px',
        fontSize: '17px',
      },
      strong: { color: '#e11d48' },
      a: { color: '#e11d48', borderBottom: '1px solid #e11d48' },
      blockquote: {
        backgroundColor: '#fff8e1',
        borderLeft: '4px solid #fbbf24',
        color: '#8a6d3a',
      },
      hr: { borderTop: '2px dashed #fda4af' },
    },
  }),
  define({
    id: 'moyu-green',
    name: '摸鱼绿',
    group: '清新',
    description: '绿色杂志风，卡片分区清晰，适合软件清单、效率方法与干货合集',
    accent: '#059669',
    surface: '#ffffff',
    text: '#374151',
    patch: {
      container: { fontSize: '14px', lineHeight: '1.9', letterSpacing: '0.5px' },
      h1: { color: '#111827' },
      h2: { borderLeft: '4px solid #059669', color: '#111827', fontSize: '18px' },
      h3: { color: '#059669' },
      strong: { color: '#059669' },
      a: { color: '#059669', borderBottom: '1px solid #059669' },
      blockquote: {
        backgroundColor: '#ECFDF5',
        borderLeft: '4px solid #A7F3D0',
        color: '#4B5563',
      },
      code: { backgroundColor: '#ECFDF5', color: '#059669' },
      pre: { backgroundColor: '#F9FAFB' },
      hr: { borderTop: '1px solid #D1D5DB' },
      th: { border: '1px solid #E5E7EB', backgroundColor: '#F3F4F6' },
      td: { border: '1px solid #E5E7EB' },
      img: { borderRadius: '12px' },
    },
  }),
  define({
    id: 'red-white',
    name: '红白',
    group: '文艺',
    description: '红白编辑风，红色只做点睛，适合观点评论、深度分析与行业盘点',
    accent: '#DC2626',
    surface: '#ffffff',
    text: '#374151',
    patch: {
      container: { fontSize: '15px', lineHeight: '1.8', letterSpacing: '0.5px' },
      h1: { color: '#1C1917' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        borderBottom: '2px solid #DC2626',
        paddingBottom: '8px',
        color: '#1C1917',
        fontSize: '19px',
      },
      h3: { color: '#DC2626' },
      strong: { color: '#DC2626' },
      blockquote: {
        backgroundColor: '#FEF2F2',
        borderLeft: '4px solid #FECACA',
        color: '#4B5563',
      },
      code: { backgroundColor: '#FEF2F2', color: '#DC2626' },
      hr: { borderTop: '1px solid #E5E7EB' },
      th: { border: '1px solid #E5E7EB', backgroundColor: '#FEF2F2' },
      td: { border: '1px solid #E5E7EB' },
      img: { borderRadius: '10px' },
    },
  }),
  define({
    id: 'graphite-minimal',
    name: '石墨极简',
    group: '极简',
    description: '石墨灰细线留白，冷静克制，适合设计评述、科技评论与专业观点',
    accent: '#52525B',
    surface: '#ffffff',
    text: '#52525B',
    patch: {
      container: { fontSize: '15px', lineHeight: '1.8', letterSpacing: '0.3px' },
      h1: { color: '#27272A' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        borderBottom: '1px solid #E4E4E7',
        paddingBottom: '8px',
        color: '#27272A',
        fontSize: '18px',
      },
      h3: { color: '#3F3F46' },
      strong: { color: '#27272A' },
      blockquote: {
        backgroundColor: '#FAFAFA',
        borderLeft: '2px solid #52525B',
        color: '#71717A',
      },
      code: { backgroundColor: '#F4F4F5', color: '#52525B' },
      hr: { borderTop: '1px solid #E4E4E7' },
      th: { border: '1px solid #E4E4E7', backgroundColor: '#FAFAFA' },
      td: { border: '1px solid #E4E4E7' },
      img: { borderRadius: '0' },
    },
  }),
  define({
    id: 'zen-whitespace',
    name: '留白禅意',
    group: '文艺',
    description: '大留白配细下划线，克制安静，适合极简生活、艺术随笔与静思长文',
    accent: '#4A5D52',
    surface: '#ffffff',
    text: '#525252',
    patch: {
      container: { fontSize: '15px', lineHeight: '1.9', letterSpacing: '0.3px' },
      h1: { fontFamily: SERIF, color: '#2B2B2B', letterSpacing: '2px' },
      h2: {
        fontFamily: SERIF,
        borderLeft: 'none',
        paddingLeft: '0',
        borderTop: '1px solid #E8E8E8',
        borderBottom: '1px solid #E8E8E8',
        padding: '10px 0',
        color: '#2B2B2B',
        fontSize: '19px',
      },
      h3: { fontFamily: SERIF, color: '#2B2B2B' },
      strong: { color: '#2B2B2B' },
      blockquote: {
        backgroundColor: '#FFFFFF',
        borderLeft: 'none',
        borderTop: '1px solid #E8E8E8',
        borderBottom: '1px solid #E8E8E8',
        borderRadius: '0',
        padding: '20px 16px',
        color: '#525252',
      },
      code: { backgroundColor: '#EEF3F0', color: '#3D5046' },
      hr: { borderTop: '1px solid #E8E8E8' },
      th: { border: '1px solid #E8E8E8', backgroundColor: '#FFFFFF' },
      td: { border: '1px solid #E8E8E8' },
      img: { borderRadius: '0' },
    },
  }),
  define({
    id: 'moyu-ticket',
    name: '摸鱼票据',
    group: '文艺',
    description: '票据质感，硬边框配虚线撕口，适合产品测评、工具对比与创意评测',
    accent: '#059669',
    surface: '#fffef8',
    text: '#555555',
    patch: {
      container: {
        backgroundColor: '#fffef8',
        color: '#555555',
        fontSize: '14px',
        lineHeight: '1.9',
        letterSpacing: '0.5px',
      },
      h1: { color: '#1a1a1a', letterSpacing: '1px' },
      h2: {
        borderLeft: 'none',
        backgroundColor: '#1a1a1a',
        color: '#fffef8',
        padding: '8px 14px',
        fontSize: '17px',
      },
      h3: { color: '#1a1a1a' },
      strong: { color: '#1a1a1a' },
      blockquote: {
        backgroundColor: '#F0FDF4',
        borderLeft: '3px dashed #A7F3D0',
        color: '#555555',
      },
      code: { backgroundColor: '#F3F4F6', color: '#1F2937' },
      hr: { borderTop: '2px dashed #A7F3D0' },
      th: { border: '2px solid #1a1a1a', backgroundColor: '#F0FDF4', color: '#1a1a1a' },
      td: { border: '1px solid #1a1a1a' },
      img: { borderRadius: '0' },
    },
  }),
  define({
    id: 'olive-journal',
    name: '橄榄手记',
    group: '商务',
    description: '米白纸感配橙色下划线，像内部刊物，适合案例复盘与体系化说明',
    accent: '#ed7b2f',
    surface: '#fdfdf8',
    text: '#4d4f46',
    patch: {
      container: {
        backgroundColor: '#fdfdf8',
        color: '#4d4f46',
        fontSize: '14px',
        lineHeight: '1.9',
        letterSpacing: '0.3px',
      },
      h1: { color: '#23251d', letterSpacing: '1px' },
      h2: {
        borderLeft: 'none',
        paddingLeft: '0',
        borderBottom: '2px solid #ed7b2f',
        paddingBottom: '7px',
        color: '#23251d',
        fontSize: '18px',
      },
      h3: { color: '#ed7b2f' },
      strong: { color: '#1e1f23' },
      blockquote: {
        backgroundColor: '#eeefe9',
        borderLeft: '4px solid #bfc1b7',
        color: '#4d4f46',
      },
      code: { backgroundColor: '#eeefe9', color: '#1e1f23' },
      hr: { borderTop: '1px solid #bfc1b7' },
      th: { border: '1px solid #bfc1b7', backgroundColor: '#e5e7e0' },
      td: { border: '1px solid #bfc1b7' },
      img: { borderRadius: '6px' },
    },
  }),
]

export const themeGroups = Array.from(new Set(themes.map((t) => t.group)))

export function getTheme(id: string): Theme {
  return themes.find((t) => t.id === id) ?? themes[0]
}

export const FONT_PRESETS = [
  { id: '', label: '字体：跟随主题', value: '' },
  { id: 'sans', label: '微信默认（无衬线）', value: SANS },
  { id: 'serif', label: '宋体（书卷衬线）', value: SERIF },
  { id: 'kaiti', label: '楷体（温和手写）', value: "'Kaiti SC','KaiTi','STKaiti',serif" },
  { id: 'mono', label: '等宽（技术极客）', value: MONO },
] as const

export interface TypographyTweaks {
  fontSize?: number
  lineHeight?: number
  paraSpacing?: number
  letterSpacing?: number
  justify?: boolean
  paddingX?: number
  fontFamily?: string
}

export const defaultTweaks: Required<TypographyTweaks> = {
  fontSize: 16,
  lineHeight: 1.85,
  paraSpacing: 16,
  letterSpacing: 0.5,
  justify: false,
  paddingX: 0,
  fontFamily: '',
}

function patchStyles(
  styles: ThemeStyles,
  patch: Partial<Record<keyof ThemeStyles, CSSProperties>>,
): ThemeStyles {
  const out = { ...styles }
  for (const key of Object.keys(patch) as (keyof ThemeStyles)[]) {
    out[key] = { ...styles[key], ...patch[key] }
  }
  return out
}

/**
 * 把版式微调参数套到主题上，返回新主题对象。
 *
 * 行距/段距按「显式设置即生效」处理：面板里选了 1.85 也要盖掉主题自带的
 * 行高（如报刊风的 2.0），否则这类主题上选默认值会看起来没反应；其余项
 * 与默认值一致时保持主题原样。
 */
export function applyTweaks(theme: Theme, tweaks: TypographyTweaks | undefined): Theme {
  if (!tweaks || Object.keys(tweaks).length === 0) return theme
  const t = { ...defaultTweaks, ...tweaks }
  let styles = theme.styles

  if (t.fontSize !== defaultTweaks.fontSize) {
    const ref = Math.max(13, t.fontSize - 1)
    styles = patchStyles(styles, {
      container: { fontSize: `${t.fontSize}px` },
      blockquote: { fontSize: `${ref}px` },
      code: { fontSize: `${Math.max(12, t.fontSize - 2)}px` },
      table: { fontSize: `${ref}px` },
    })
  }
  if (tweaks.lineHeight !== undefined) {
    styles = patchStyles(styles, {
      container: { lineHeight: String(t.lineHeight) },
      p: { lineHeight: String(t.lineHeight) },
      li: { lineHeight: String(t.lineHeight) },
      blockquote: { lineHeight: String(t.lineHeight) },
    })
  }
  if (tweaks.paraSpacing !== undefined) {
    styles = patchStyles(styles, {
      p: { margin: `0 0 ${t.paraSpacing}px` },
      li: { marginBottom: `${Math.round(t.paraSpacing / 2)}px` },
    })
  }
  if (t.letterSpacing !== defaultTweaks.letterSpacing) {
    styles = patchStyles(styles, {
      container: { letterSpacing: `${t.letterSpacing}px` },
    })
  }
  if (t.justify) {
    styles = patchStyles(styles, { container: { textAlign: 'justify' } })
  }
  if (t.paddingX > 0) {
    styles = patchStyles(styles, { container: { padding: `0 ${t.paddingX}px` } })
  }
  if (t.fontFamily) {
    const preset = FONT_PRESETS.find((item) => item.id === t.fontFamily)
    const family = preset?.value || t.fontFamily
    if (family) {
      styles = patchStyles(styles, {
        container: { fontFamily: family },
        h1: { fontFamily: family },
        h2: { fontFamily: family },
        h3: { fontFamily: family },
        h4: { fontFamily: family },
        p: { fontFamily: family },
        blockquote: { fontFamily: family },
      })
    }
  }

  return { ...theme, styles }
}
