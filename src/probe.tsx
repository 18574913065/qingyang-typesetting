/* oxlint-disable react/only-export-components, react/set-state-in-effect, react-hooks/exhaustive-deps -- 临时验收页，不参与打包 */
import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { renderArticle } from '@/lib/render'
import { buildDocx } from '@/lib/docx'
import { themes, getTheme, applyTweaks, defaultTweaks } from '@/lib/themes'
import { FIXTURES, SHOWCASE } from '@/lib/blocks/fixtures'
import {
  anchorMatches,
  BLOCK_CATALOG,
  bodyOf,
  composeSegment,
  normalizeWithLines,
  parseBlocks,
  replaceImageRef,
  replaceLineRange,
  verifyChanges,
  verifyFidelity,
  rewriteSummary,
} from '@/lib/blocks'
import { SAMPLE_ARTICLE } from '@/lib/samples'
import { buildOutputProtocol } from '@/lib/ai'
import { getSkill, SKILLS } from '@/lib/skills'
import { lintMarkdownSource, lintRenderedHtml } from '@/lib/validate'
import { extractRichText, normalizePlainText, normalizePunctuation } from '@/lib/paste'
import { renderKitArticle } from '@/lib/kit/render'
import { getTokens } from '@/lib/theme-tokens'
import kitWechatClean from '@/lib/kit/themes/wechat-clean.json'
import kitGithubDocs from '@/lib/kit/themes/github-docs.json'
import kitMoyuGreen from '@/lib/kit/themes/moyu-green.json'
import kitRedWhite from '@/lib/kit/themes/red-white.json'
import kitGraphite from '@/lib/kit/themes/graphite-minimal.json'
import kitZen from '@/lib/kit/themes/zen-whitespace.json'
import kitTicket from '@/lib/kit/themes/moyu-ticket.json'
import kitOlive from '@/lib/kit/themes/olive-journal.json'
import type { KitTheme } from '@/lib/kit'

const KITS = [kitWechatClean, kitGithubDocs, kitMoyuGreen, kitRedWhite, kitGraphite, kitZen, kitTicket, kitOlive] as unknown as KitTheme[]

/**
 * 临时探针页：只用于目视验收 8 个组件在不同主题下的表现，验证完即删。
 */

function demoImage(label: string, fill: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420"><rect width="600" height="420" fill="${fill}"/><circle cx="300" cy="180" r="70" fill="#c7d2e5"/><text x="300" y="300" font-size="36" font-family="sans-serif" text-anchor="middle" fill="#5b6472">${label}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const IMAGE_MAP: Record<string, string> = {
  'demo-1': demoImage('图一', '#e2eaf8'),
  'demo-2': demoImage('图二', '#f7ece3'),
}

const PRESET_THEMES = ['moyu-green', 'moyu-ticket', 'neon-cyber', 'dark-night', 'terminal-green']

/**
 * 阶段 4.5 锚点自检。
 *
 * 三件事必须成立，否则预览点选就会写错行：
 * 1. 打开锚点后，去掉 `data-wx-seg` 的 HTML 与不打开时逐字符相同；
 * 2. 每个锚点按自己的行区间回写一遍，源码保持不变（幂等 = 行号精确）；
 * 3. 组件锚点的首行必须是开标记、末行必须是闭标记。
 *
 * 阶段 4.6 追加：图片占位只在预览里可点（带 `data-wx-slot`），
 * 且 `replaceImageRef` 只替换自己那一段，不会波及别处的同名占位。
 */

/** 占位提示文案在预览/复制两条路径上不同（预览是可点的，复制是静态的），比对前先对齐 */
function normalizeSlotMarks(html: string): string {
  return html
    .replace(/ data-wx-slot="[^"]*"/g, '')
    .replace(/ title="点击替换为你的图片"/g, '')
    .replace(/点击替换为你的图片/g, '图片占位 · 换成你的图')
}

const SLOT_DOC = [
  '# 用图这件事',
  '',
  '![项目现场照片](wx-img:slot-a)',
  '',
  ':::gallery',
  '![活动现场](wx-img:slot-b)',
  '![工作坊环节](wx-img:slot-c)',
  ':::',
  '',
  '结尾一段，用来确认替换没有把后续内容吃掉。',
].join('\n')

function runSlotAudit(fails: string[]): number {
  let checks = 0
  const theme = applyTweaks(getTheme('moyu-green'), defaultTweaks)
  const plain = renderArticle(SLOT_DOC, theme, { imageMap: {}, imagesPerRow: 1 })
  const preview = renderArticle(SLOT_DOC, theme, { imageMap: {}, imagesPerRow: 1, anchors: true })

  checks += 1
  if (plain.html.includes('data-wx-slot')) {
    fails.push('占位：复制路径的 HTML 里出现了 data-wx-slot')
  }

  checks += 1
  const slotIds = Array.from(preview.html.matchAll(/data-wx-slot="([^"]+)"/g)).map((m) => m[1])
  const expected = ['slot-a', 'slot-b', 'slot-c']
  if (slotIds.join(',') !== expected.join(',')) {
    fails.push(`占位：可点占位是 ${slotIds.join(',') || '（无）'}，期望 ${expected.join(',')}`)
  }

  checks += 1
  if (normalizeSlotMarks(preview.html.replace(/ data-wx-seg="[^"]*"/g, '')) !== plain.html) {
    fails.push('占位：去掉预览标记后与复制路径 HTML 不一致')
  }

  // 单段占位：只换自己那段，画廊里的同名占位不受影响
  const one = renderArticle(SLOT_DOC, theme, { imageMap: {}, imagesPerRow: 1, anchors: true })
  const target = one.anchors.find((anchor) => anchor.text?.includes('wx-img:slot-a'))
  checks += 1
  if (!target) {
    fails.push('占位：没找到独立图片段落的锚点')
    return checks
  }

  const lines = SLOT_DOC.split('\n')
  const block = replaceImageRef(lines.join('\n'), target.startLine, target.endLine, 'slot-a', 'img-x')
  checks += 1
  if (block === null) {
    fails.push('占位：replaceImageRef 没在区间内找到 wx-img:slot-a')
  } else {
    checks += 2
    if (!block.includes('wx-img:img-x')) fails.push('占位：替换后没有出现新图片 id')
    if (block.includes('wx-img:slot-a')) fails.push('占位：替换后旧占位还在')

    const next = replaceLineRange(SLOT_DOC, target.startLine, target.endLine, block)
    checks += 2
    if (!next.includes('wx-img:slot-b') || !next.includes('wx-img:slot-c')) {
      fails.push('占位：替换一处时误伤了画廊里的其他占位')
    }
    if (!next.includes('结尾一段')) fails.push('占位：替换后后续内容丢了')
    if (next.split('\n').length !== lines.length) fails.push('占位：替换后行数变了')
  }

  // 区间里没有这个占位时必须返回 null，绝不能退化成全文替换
  checks += 1
  if (replaceImageRef(SLOT_DOC, 1, 1, 'slot-a', 'img-x') !== null) {
    fails.push('占位：区间内没有占位时应返回 null')
  }

  return checks
}

/**
 * 保真校验自检。
 *
 * 15 条，覆盖「必须通过」和「必须拦住」两侧。放弃的用例比漏掉的用例更危险：
 * 只要有一条误报，用户就会学会无视确认框，整个校验就白做了。
 */
function runVerifyAudit(fails: string[]): number {
  let checks = 0
  const base = [
    '这是一段用来测试保真校验的原文，长度要超过二十个字才算有效。',
    '第二句讲的是另一件事，用来确认多句比对不会串台。',
  ].join('\n')

  // 1. 同文比对
  checks += 1
  const same = verifyFidelity(base, base)
  if (!same.ok || same.missing.length || same.added.length) {
    fails.push('保真：同文比对未通过')
  }

  // 2. 加 :::heading 通过，且记 1 个新增标题
  checks += 2
  const withHeading = verifyFidelity(base, `:::heading\n第一章 测试\n:::\n\n${base}`)
  if (!withHeading.ok) fails.push('保真：加 :::heading 后应通过')
  if (withHeading.headingsAdded.length !== 1) {
    fails.push(`保真：新增标题数应为 1，实际 ${withHeading.headingsAdded.length}`)
  }

  // 2b. 补 ## 小标题（智能排版纯 Markdown 模式的常规动作）同等豁免：
  //     不判新增、不阻断，只记 1 个新增标题
  checks += 3
  const withMdHeading = verifyFidelity(base, `## 新拟的小标题\n\n${base}`)
  if (!withMdHeading.ok) {
    fails.push(
      `保真：补 ## 小标题后应通过（缺失 ${withMdHeading.missing.join('/')} 新增 ${withMdHeading.added.join('/')}）`,
    )
  }
  if (withMdHeading.added.length) {
    fails.push(`保真：## 标题行不应算新增句，实际 ${withMdHeading.added.length} 条`)
  }
  if (withMdHeading.headingsAdded.length !== 1) {
    fails.push(`保真：## 新增标题数应为 1，实际 ${withMdHeading.headingsAdded.length}`)
  }

  // 3. 改一个字
  checks += 1
  if (!verifyFidelity(base, base.replace('测试', '检验')).missing.length) {
    fails.push('保真：改了一个字却没抓到缺失')
  }

  // 3b. 改写配对：一字之差应配成 1 条 rewrite，切出正确的差异段，
  //      且 verifyChanges 里不再重复出现同一句的 missing / added
  checks += 5
  const rwSource = '温馨提示大家：11：30 到自暇区集合，一齐去吃午饭。'
  const rwReport = verifyFidelity(rwSource, rwSource.replace('一齐', '一起'))
  if (rwReport.rewrites.length !== 1) {
    fails.push(`改写：一字之差应配成 1 条，实际 ${rwReport.rewrites.length}`)
  } else {
    const pair = rwReport.rewrites[0]
    if (pair.oldText !== '齐' || pair.newText !== '起') {
      fails.push(`改写：差异段应为「齐→起」，实际「${pair.oldText}→${pair.newText}」`)
    }
    if (!pair.prefix.includes('自暇区') || !pair.suffix.includes('去吃午饭')) {
      fails.push('改写：共同前后缀切分不正确')
    }
    if (pair.prefix + pair.oldText + pair.suffix !== pair.original) {
      fails.push('改写：前缀+差异+后缀无法还原原文')
    }
    if (pair.prefix + pair.newText + pair.suffix !== pair.revised) {
      fails.push('改写：前缀+差异+后缀无法还原改后句')
    }
  }
  const rwChanges = verifyChanges(rwReport)
  if (rwChanges.length !== 1 || rwChanges[0].kind !== 'rewrite') {
    fails.push(`改写：verifyChanges 应只返回 1 条 rewrite，实际 ${JSON.stringify(rwChanges.map((c) => c.kind))}`)
  }
  if (!rewriteSummary(rwReport)?.includes('→')) {
    fails.push('改写：rewriteSummary 应包含「→」对比')
  }

  // 3c. 真丢失（无对应新增）不该被配成改写，仍按 missing 展示
  checks += 2
  const lossReport = verifyFidelity('第一段完整内容需要够长才生效。第二段也要保留原文。第三段不能丢。', '第一段完整内容需要够长才生效。第二段也要保留原文。')
  if (lossReport.rewrites.length !== 0) {
    fails.push('改写：纯删除句子不该被配成改写')
  }
  if (!verifyChanges(lossReport).some((c) => c.kind === 'missing')) {
    fails.push('改写：纯删除句子应仍以 missing 展示')
  }

  // 4. 删一句
  checks += 1
  if (!verifyFidelity(base, base.split('\n')[0]).missing.length) {
    fails.push('保真：删掉一句却没抓到缺失')
  }

  // 5. 正文新增句
  checks += 1
  if (!verifyFidelity(base, `${base}\n\n这是模型自己加进去的一句新内容。`).added.length) {
    fails.push('保真：正文新增句没被抓到')
  }

  // 5b. 段尾自动编号：原文逐字都在、只多一个数字 → 单列 suspectedNumbering，
  //     不能混进 added（否则用户看到「新句」看不懂），并且必须阻断
  checks += 4
  const numberedSource = [
    '很多很多的美景，只能矜首暇观，那些年，已匆匆而过。',
    '很多时候拥有的不懂珍惜，错过后只能惋惜，那些年，已匆匆而过。',
  ].join('\n\n')
  const numberedOutput = [
    '很多很多的美景，只能矜首暇观，那些年，已匆匆而过2。',
    '很多时候拥有的不懂珍惜，错过后只能惋惜，那些年，已匆匆而过。3',
  ].join('\n\n')
  const numbered = verifyFidelity(numberedSource, numberedOutput)
  if (numbered.suspectedNumbering.length !== 2) {
    fails.push(`编号：两处段尾编号应全抓到，实际 ${numbered.suspectedNumbering.length}`)
  }
  if (numbered.ok) fails.push('编号：段尾多出数字应阻断')
  if (numbered.added.length) {
    fails.push(`编号：编号句不应再算新增，实际 ${numbered.added.length} 条`)
  }
  if (!verifyChanges(numbered).some((change) => change.kind === 'note' && change.text.includes('疑似自动编号'))) {
    fails.push('编号：确认框里应有一条「疑似自动编号」提示')
  }

  // 5c. 原文本来就以数字结尾：原样保留不能误报
  checks += 1
  const keepTrailing = verifyFidelity(
    '这个项目去年一共交付了三期，最后一期的编号是 2024',
    '这个项目去年一共交付了三期，最后一期的编号是 2024',
  )
  if (!keepTrailing.ok || keepTrailing.suspectedNumbering.length) {
    fails.push('编号：原文以数字结尾时不应误报')
  }


  // 6. 合句（原文分行、输出连写）应通过
  checks += 1
  const merged = verifyFidelity(
    '第一段没有句号的文字内容需要够长才行\n第二段同样没有句号也要够长一点',
    '第一段没有句号的文字内容需要够长才行。第二段同样没有句号也要够长一点。',
  )
  if (!merged.ok) {
    fails.push(`保真：合句应通过，实际缺失 ${merged.missing.length} / 新增 ${merged.added.length}`)
  }

  // 7. 长句被拆成两句：通过，且记 1 次 repunctuated
  checks += 2
  const split = verifyFidelity(
    '这篇文章的这句话很长必须拆开才好看否则读者会累。',
    '这篇文章的这句话很长。必须拆开才好看否则读者会累。',
  )
  if (!split.ok) fails.push('保真：长句被拆开后应通过')
  if (split.repunctuated !== 1) {
    fails.push(`保真：长句拆分应记 1 次 repunctuated，实际 ${split.repunctuated}`)
  }

  // 8. 全角半角互换：通过
  checks += 1
  if (
    !verifyFidelity(
      '今天天气不错，我们去公园散步，顺便买点水果回来。',
      '今天天气不错,我们去公园散步,顺便买点水果回来.',
    ).ok
  ) {
    fails.push('保真：全角半角互换后应通过')
  }

  // 9. 表格重排（只有分隔行和对齐变了）：通过
  checks += 1
  const table = verifyFidelity(
    '下面这张表列出三个项目的对照关系，请保持内容完全不变。\n\n| 项目 | 数量 |\n| --- | --- |\n| 甲 | 一 |',
    '下面这张表列出三个项目的对照关系，请保持内容完全不变。\n\n|  项目  |  数量  |\n|:------:|:------:|\n|  甲  |  一  |',
  )
  if (!table.ok) {
    fails.push(
      `保真：表格重排后应通过（缺失 ${table.missing.join('/')}，新增 ${table.added.join('/')}）`,
    )
  }

  // 10. 代码块改一个字符：记 1 处差异，但不阻断
  checks += 2
  const code = verifyFidelity(
    '先看一段示例代码，用来确认代码块不参与正文的逐句比对。\n\n```js\nconst value = 1\n```',
    '先看一段示例代码，用来确认代码块不参与正文的逐句比对。\n\n```js\nconst value = 2\n```',
  )
  if (code.codeDiff !== 1) fails.push(`保真：代码块改动应记 1 处，实际 ${code.codeDiff}`)
  if (!code.ok) fails.push('保真：代码块改动只提示，不应阻断')

  // 11. :::stats 里编造数字
  checks += 1
  const stats = verifyFidelity(
    '这次活动一共来了五十位读者，其中二十位是第一次参加我们的线下活动。',
    '这次活动一共来了五十位读者，其中二十位是第一次参加我们的线下活动。\n\n:::stats\n97 | 参与人数\n:::',
  )
  if (!stats.fabricatedNumbers.includes('97')) {
    fails.push('保真：:::stats 里编造的数字没被抓到')
  }

  // 12. 图片 id 丢失
  checks += 1
  const image = verifyFidelity(
    '这段文字用来配一张图片，图片必须原样保留不能被删掉。\n\n![现场照片](wx-img:keep-1)',
    '这段文字用来配一张图片，图片必须原样保留不能被删掉。',
  )
  if (!image.missingImages.includes('keep-1')) {
    fails.push('保真：丢失的图片 id 没被抓到')
  }

  // 13. 未闭合 :::heading：产生 issue，标题文字进 added（不会被当成合法标题放过）
  checks += 2
  const unclosedSource = `:::heading\n新的小标题\n\n${base}`
  if (!parseBlocks(unclosedSource).issues.length) {
    fails.push('保真：未闭合的 :::heading 应产生 issue')
  }
  if (!verifyFidelity(base, unclosedSource).added.length) {
    fails.push('保真：未闭合 :::heading 的标题文字应进 added')
  }

  // 14. 图注搬进图片 alt 不算丢字。
  //     协议允许改写方括号里的描述，模型常把图片下方那行图注并进 alt，
  //     清理管线连图带字一起抹掉 —— 不豁免的话每张配图都凭空多两句「缺失」，
  //     用户第一次用看到的就会是确认框。
  checks += 3
  const captionSource = `第一段正文放这里，一共两句话。第二句在这里。

![现场](wx-img:pic-1)  
*上图：青山碧水间，渔舟轻泛；下图：纸船载人，喻我即创造者*

正文第二段，也要保留。`
  const captionOutput = `:::intro
第一段正文放这里，一共两句话。
:::

第一段正文放这里，一共两句话。第二句在这里。

![上图：青山碧水间，渔舟轻泛；下图：纸船载人，喻我即创造者](wx-img:pic-1)

正文第二段，也要保留。`
  const caption = verifyFidelity(captionSource, captionOutput)
  if (caption.missing.length) {
    fails.push(`保真：图注搬进图片 alt 后不应判缺失（${caption.missing.join('/')}）`)
  }
  if (!caption.ok) {
    fails.push(`保真：图注搬进图片 alt 后应整体通过（新增 ${caption.added.join('/')}）`)
  }
  if (!verifyFidelity(captionSource, captionOutput.replace('正文第二段，也要保留。', '')).missing.length) {
    fails.push('保真：图注豁免不能连正文一起放过')
  }

  // 15. 标题序号：`## 一、长大` → `:::heading 长大` 不算丢字。
  //     协议让模型别自己写编号，序号由渲染层生成，所以「一、」消失是预期行为。
  checks += 2
  const headingSeq = verifyFidelity(
    '## 一、生命的艺术在于长大\n\n这一段正文需要被原样保留下来。',
    ':::heading\n生命的艺术在于长大\n:::\n\n这一段正文需要被原样保留下来。',
  )
  if (headingSeq.missing.length || headingSeq.added.length) {
    fails.push(
      `保真：标题换 heading 块并去掉序号后应通过（缺失 ${headingSeq.missing.join('/')} 新增 ${headingSeq.added.join('/')}）`,
    )
  }
  if (headingSeq.headingsAdded.length) {
    fails.push('保真：标题只是换了写法，不该算「新增标题」')
  }

  // 16. 引言卡里模型自写的导语：单独报告，不阻断。
  //     硬拦会让每次排版都弹确认框，用户很快学会无脑点「仍然应用」。
  checks += 2
  const introReport = verifyFidelity(
    '这是文章的开头一句，用来做引言。后面还有一段正文要保留。',
    `:::intro
生命是一场缓慢的显影。
:::

这是文章的开头一句，用来做引言。后面还有一段正文要保留。`,
  )
  if (!introReport.ok) {
    fails.push(
      `保真：引言卡自写导语不应阻断（缺失 ${introReport.missing.join('/')} 新增 ${introReport.added.join('/')}）`,
    )
  }
  if (introReport.introAdded.length !== 1) {
    fails.push(`保真：引言卡自写导语应记入 introAdded，实际 ${introReport.introAdded.length}`)
  }

  // 17. 协议开关真的生效：结构模式给出组件语法，关闭模式明令禁止
  checks += 5
  if (!buildOutputProtocol({ structure: true }).includes(':::heading')) {
    fails.push('协议：结构模式下应包含 :::heading 语法')
  }
  if (buildOutputProtocol({ structure: false }).includes(':::heading')) {
    fails.push('协议：关闭结构模式后仍出现 :::heading')
  }
  // 版式目录只给结构重排技能；智能排版不该看到 <<<KIT:>>>，免得顺手改用户的呈现
  if (!buildOutputProtocol({ structure: true, recommendKit: true }).includes('<<<KIT:')) {
    fails.push('协议：recommendKit 模式下应包含 <<<KIT:>>> 输出段')
  }
  if (buildOutputProtocol({ structure: true }).includes('<<<KIT:')) {
    fails.push('协议：默认协议不应出现 <<<KIT:>>>（版式只由结构重排技能选）')
  }
  // 图注并进 alt 等于把作者写的说明弄丢（微信不显示 alt），协议必须点名禁止
  if (!getSkill('format').task.includes('不要把图注写进方括号')) {
    fails.push('协议：缺少「图注不要并进图片方括号」的约束')
  }

  // 18. 真实示例文章整体走一遍 AI 装配：图注并进 alt、标题换成 heading 块、
  //     引言卡补一句导语 —— 三件事都是协议鼓励的做法，校验必须放过。
  //     这条最接近用户实际看到的那一次，前面几条只是切片。
  checks += 3
  const aiLikeBody = SAMPLE_ARTICLE.replace(
    /^## [一二三四五六七八九十]+、(.+)$/gm,
    ':::heading\n$1\n:::',
  )
    .replace(/^## (.+)$/gm, ':::heading\n$1\n:::')
    .replace(/!\[[^\]]*\]\((wx-img:[\w-]+)\)[ \t]*\n\*([^*]+)\*/g, '![$2]($1)')
  const aiLike = `:::intro\n生命的艺术，是长大、诗意与和谐的总和。\n:::\n\n${aiLikeBody}`
  const aiLikeReport = verifyFidelity(SAMPLE_ARTICLE, aiLike)
  if (aiLikeReport.missing.length) {
    fails.push(`保真：真实文章装配后不应判缺失（${aiLikeReport.missing.slice(0, 2).join(' / ')}）`)
  }
  if (aiLikeReport.added.length) {
    fails.push(`保真：真实文章装配后不应判新增（${aiLikeReport.added.slice(0, 2).join(' / ')}）`)
  }
  if (aiLikeReport.introAdded.length !== 1) {
    fails.push(`保真：真实文章的引言导语应记 1 句，实际 ${aiLikeReport.introAdded.length}`)
  }

  // 19. 技能注册表：任务文本由版本控制，各技能共用同一份保真骨架
  checks += 6
  const formatSkill = getSkill('format')
  const restructureSkill = getSkill('restructure')
  const bareTask = formatSkill.task
  if (!bareTask.trim() || formatSkill.id !== 'format') {
    fails.push('技能：任务文本不应为空，且 id 应固定为 format')
  }
  // 结构能力由技能固定（「结构增强」开关已移除）：只有结构重排用 ::: 组件
  if (SKILLS.length !== 2 || !restructureSkill.usesStructure || formatSkill.usesStructure) {
    fails.push(`技能：注册表应恰有 2 条且只有结构重排用结构组件，实际 ${SKILLS.length} 条`)
  }
  // 保真约束必须留在任务文本里：它是「不改原文事实」的唯一来源
  if (!bareTask.includes('C1 保真') || !restructureSkill.task.includes('C1 保真')) {
    fails.push('技能：两个技能的任务文本都必须含保真约束 C1')
  }
  // 智能排版恒为纯 Markdown 模式：共用骨架但不提 :::heading（防止再出现两份平行文本）
  const commonHead = '你是资深微信公众号编辑'
  if (!bareTask.includes(commonHead) || !bareTask.includes('C1 保真') || bareTask.includes(':::heading')) {
    fails.push('技能：智能排版应共用骨架且不提 :::heading')
  }
  // 结构重排的编号前缀例外必须落在 C2/C8 上（verify 剥序号比对，不会误判）
  const restructureTask = restructureSkill.task
  if (!restructureTask.includes('「一、二、」式编号前缀')) {
    fails.push('技能：结构重排应允许章节标题带「一、二、」编号前缀')
  }
  if (!restructureTask.includes('C1 保真：原文每句话原样保留')) {
    fails.push('技能：结构重排缺少逐字保真约束')
  }

  // 20. 目录：普通 ## 标题也进目录；空目录不出节点；AI 不给 toc 权限
  checks += 4
  const tocParsed = parseBlocks('## 一、第一章节\n\n正文一段。\n\n## 二、第二章节\n\n正文两段。')
  if (tocParsed.headings.length !== 2) {
    fails.push(`目录：## 标题应进 headings，实际 ${tocParsed.headings.length}`)
  }
  if (tocParsed.headings[0]?.title !== '第一章节') {
    fails.push(`目录：标题自带序号应剥掉，实际「${tocParsed.headings[0]?.title}」`)
  }
  const emptyToc = renderArticle(
    ':::toc\n:::\n\n这里是一段正文，前面没有任何章节标题。',
    applyTweaks(getTheme('ink-purple'), defaultTweaks),
    { imageMap: {}, imagesPerRow: 1 },
  )
  if (emptyToc.html.includes('目录')) {
    fails.push('目录：空目录不应渲染节点，否则脚手架提示会跟着文章被复制出去')
  }
  if (BLOCK_CATALOG.toc !== null) {
    fails.push('协议：AI 组件目录里不应再有 toc（公众号里点不动，只会渲染成装饰）')
  }

  // 16. 真文自比对必须全部通过。
  //     这是整套校验的底线：AI 原样返回时若还报错，用户就会学会无视确认框，
  //     以后真出问题也没人看。
  const corpus = [
    { name: '示例文章', text: SAMPLE_ARTICLE },
    ...FIXTURES.map((item) => ({ name: item.name, text: item.markdown })),
  ]
  checks += corpus.length
  for (const item of corpus) {
    const self = verifyFidelity(item.text, item.text)
    if (!self.ok) {
      fails.push(
        `保真：${item.name} 自比对误报（缺失 ${self.missing.length} / 新增 ${self.added.length} / 编造 ${self.fabricatedNumbers.join('、') || '无'}）`,
      )
    }
  }

  // 21. 合规校验器（validate_gzh_html.py 移植版）烟测：
  //     禁用写法必须报 ERROR、渐变只提示、标准版无 leaf 不误报、
  //     Markdown 侧管多 H1 与结构块配对、半角标点只提示不阻断。
  checks += 6
  const badLint = lintRenderedHtml(
    '<div class="x"><section style="background:linear-gradient(#fff,#000)"><p>这是正文,带半角逗号。</p></section></div>',
  )
  if (!badLint.errors.some((line) => line.includes('<div>'))) {
    fails.push('校验：<div> 应报 ERROR')
  }
  if (!badLint.warnings.some((line) => line.includes('渐变'))) {
    fails.push('校验：渐变背景应报 WARNING')
  }
  const cleanLint = lintRenderedHtml('<section><p style="color:#222">规范的正文。</p></section>', {
    punctuation: false,
  })
  if (cleanLint.errors.length) {
    fails.push(`校验：规范 HTML 不应报 ERROR（${cleanLint.errors[0]}）`)
  }
  // auto 模式：标准版渲染没有 leaf 包裹，不能按 kit 管线的口径误报
  if (cleanLint.warnings.some((line) => line.includes('leaf'))) {
    fails.push('校验：无 leaf 的标准版不应报 leaf 警告')
  }
  const mdLint = lintMarkdownSource('# 标题一\n\n# 标题二\n\n正文,这是半角逗号。\n\n:::intro\n导语没关。')
  if (!mdLint.errors.some((line) => line.includes('一级标题'))) {
    fails.push('校验：多个 H1 应报 ERROR')
  }
  if (!mdLint.errors.some((line) => line.includes('没有关闭')) || !mdLint.warnings.some((line) => line.includes('半角'))) {
    fails.push('校验：未闭合 ::: 应报 ERROR、半角标点应报 WARNING')
  }

  // 22. 粘贴归一化（format-normalize 移植）：全角标点、硬断行合并、
  //     编号标题、富文本语义映射、代码/URL/图片引用保护区、剪存元信息剔除
  checks += 7
  if (normalizePunctuation('他说,好的!真的?') !== '他说，好的！真的？') {
    fails.push(`粘贴：半角标点应转全角，实际「${normalizePunctuation('他说,好的!真的?')}」`)
  }
  const protectedText = '```\nprint("a,b")\n```\n\n![说明](wx-img:demo)'
  if (normalizePunctuation(protectedText) !== protectedText) {
    fails.push('粘贴：代码/图片引用保护区不应被全角化')
  }
  const pastedPlain = normalizePlainText('一、开篇\n正文第一行\n继续同一段\n\n1. 要点一\n2. 要点二')
  if (!pastedPlain.includes('## 一、开篇') || !pastedPlain.includes('正文第一行继续同一段')) {
    fails.push(`粘贴：编号标题与硬断行合并不符预期，实际「${pastedPlain}」`)
  }
  if (!pastedPlain.includes('1. 要点一')) {
    fails.push('粘贴：数字编号行应整理为 Markdown 列表')
  }
  const pastedRich = extractRichText(
    '<h2>标题</h2><p><strong>加粗</strong>正文<img src="https://a.com/x.png"></p>',
  )
  if (!pastedRich.includes('## 标题') || !pastedRich.includes('**加粗**正文') || !pastedRich.includes('![](https://a.com/x.png)')) {
    fails.push(`粘贴：富文本语义映射不符预期，实际「${pastedRich}」`)
  }
  const pastedClip = normalizePlainText('正文一段。\n\n原文链接：https://x.com/a')
  if (pastedClip.includes('原文链接')) {
    fails.push('粘贴：剪存元信息行应剔除')
  }
  // 组件块内的行级数据（「标题 | 说明」）绝不能被断行合并毁掉——回归用例
  const blockSafe = normalizePlainText(':::steps\n准备 | 安装\n执行 | 运行\n:::')
  if (!blockSafe.includes('准备 | 安装\n执行 | 运行')) {
    fails.push(`粘贴：::: 组件块内的行不应被合并，实际「${blockSafe}」`)
  }

  // 23. 布局组件（steps/timeline/cards/tags，gzh-design-skill 布局组件移植）：
  //     解析无 issue、渲染不丢字、AI 目录与协议都已登记
  checks += 7
  const layoutDoc = [
    '# 标题',
    '',
    ':::steps',
    '准备 | 安装依赖',
    '执行 | 运行命令',
    ':::',
    '',
    ':::timeline',
    '年初 | 立项',
    '年中 | 上线',
    ':::',
    '',
    ':::cards',
    '方案一 | 自建',
    '方案二 | 采购',
    ':::',
    '',
    ':::tags',
    '关键词甲',
    '关键词乙',
    ':::',
  ].join('\n')
  const layoutParsed = parseBlocks(layoutDoc)
  if (layoutParsed.issues.length) {
    fails.push(`布局组件：解析不应报 issue（${layoutParsed.issues.map((i) => i.message).join('/')}）`)
  }
  const layoutHtml = renderArticle(layoutDoc, applyTweaks(getTheme('fresh-blue'), defaultTweaks), {
    imageMap: {},
    imagesPerRow: 1,
  }).html
  for (const marker of ['准备', '年初', '方案一', '关键词甲']) {
    if (!layoutHtml.includes(marker)) {
      fails.push(`布局组件：渲染结果缺少「${marker}」`)
    }
  }
  if (!BLOCK_CATALOG.steps || !BLOCK_CATALOG.timeline || !BLOCK_CATALOG.cards || !BLOCK_CATALOG.tags) {
    fails.push('布局组件：四个新组件都必须在 AI 目录里登记')
  }
  if (!buildOutputProtocol({ structure: true }).includes(':::steps')) {
    fails.push('布局组件：结构协议应包含 :::steps 语法')
  }

  // 24. 组件变体扩充（note/list 语义 + quote 形态变体 + kit variants 通道）：
  //     渲染不丢字、目录与协议已登记、kit 提取含变体片段
  checks += 7
  const variantDoc = [
    '# 标题',
    '',
    ':::note warn',
    '这是风险提示。',
    ':::',
    '',
    ':::quote oneliner',
    '这是核心亮点。',
    ':::',
    '',
    ':::list',
    '要点甲',
    '要点乙 | 乙的说明',
    ':::',
  ].join('\n')
  const variantHtml = renderArticle(variantDoc, applyTweaks(getTheme('fresh-blue'), defaultTweaks), {
    imageMap: {},
    imagesPerRow: 1,
  }).html
  for (const marker of ['这是风险提示。', '这是核心亮点。', '要点甲', '乙的说明']) {
    if (!variantHtml.includes(marker)) {
      fails.push(`变体组件：渲染结果缺少「${marker}」`)
    }
  }
  if (!BLOCK_CATALOG.note || !BLOCK_CATALOG.list) {
    fails.push('变体组件：note/list 必须在 AI 目录里登记')
  }
  if (!buildOutputProtocol({ structure: true }).includes(':::note')) {
    fails.push('变体组件：结构协议应包含 :::note 语法')
  }
  if (!kitMoyuGreen.variants?.['quote.oneliner'] || !kitMoyuGreen.variants?.['note.tip']) {
    fails.push('变体组件：moyu-green 的 quote.oneliner / note.tip 变体片段应已提取')
  }

  // 25. 主色家族映射回归：红白的「主色调浅/极浅/背景」必须映射到 accentSoft，
  // 不能被前缀规则卷进 accent——浅粉底变主题强色后，深色字压上去整段看不见
  checks += 2
  if (!kitRedWhite.map.toc?.html?.includes('{{t.accentSoft}}')) {
    fails.push('色值映射：red-white 浅底角色应映射到 accentSoft（主色家族误映射回归）')
  }
  if (kitRedWhite.map.toc?.html?.includes('#FEE2E2') || kitRedWhite.map.toc?.html?.includes('#FEF2F2')) {
    fails.push('色值映射：red-white 浅底色应被 token 化，不应残留库原值')
  }

  // 26. 版式原色优先：colorTokens 固化角色决议；无 kit 片段的组件退回
  //     标准渲染（长相在、颜色走版式色板），而不是降级成纯文本段落
  checks += 4
  const redWhite = KITS.find((k) => k.id === 'red-white')
  const redWhiteTokens = redWhite?.colorTokens ?? {}
  if (redWhiteTokens.accent !== '#DC2626' || !redWhiteTokens.accentSoft?.startsWith('#FE')) {
    fails.push(`版式原色：red-white colorTokens 决议不对（${JSON.stringify(redWhiteTokens)}）`)
  }
  if (redWhiteTokens.border !== '#E5E7EB') {
    fails.push('版式原色：red-white 缺 border token（分割线色——注意「分割」不是「分隔」）')
  }
  const ownDoc = '# 标题\n\n:::steps\n步骤一 | 说明一\n:::'
  const ownTheme = applyTweaks(getTheme('fresh-blue'), defaultTweaks)
  const ownHtml = renderKitArticle(
    ownDoc,
    ownTheme,
    redWhite ?? KITS[0],
    {
      tokens: getTokens(ownTheme) as unknown as Record<string, string>,
      useOwnColors: true,
      imageMap: {},
      wantAnchors: false,
    },
    parseBlocks(ownDoc),
  ).html
  if (!ownHtml.includes('#DC2626')) {
    fails.push('版式原色：降级组件（steps）应使用版式色系 #DC2626')
  }
  if (ownHtml.includes('|')) {
    fails.push('版式原色：steps 应渲染成组件卡而非纯文本段落（不应残留竖线原文）')
  }

  return checks
}

/**
 * kit 版式审计：验证 6 套版式能加载、结构互不相同、缺组件时降级不丢字、
 * 颜色随配色变、票据不出目录、票据与橄榄不出封面。
 */
function runKitAudit(fails: string[], notes: string[]): number {
  let checks = 0
  const theme = applyTweaks(getTheme('fresh-blue'), defaultTweaks)
  const tokens = getTokens(theme) as unknown as Record<string, string>
  const doc = `# 标题：成长的组成

:::intro
成长从来不是一条直线，而是不断向外的扩展。
:::

:::heading
第一个维度
:::

正文第一段，讲的是如何面对变化，包含一些具体的细节。

:::quote
成长的本质，是与不确定性共处。
:::

:::heading
第二个维度
:::

正文第二段，延续前文的讨论，给出可操作的建议。

:::stats
3 | 三个关键维度
7 | 七个实践步骤
:::

![示例插图](wx-img:photo-1)
`
  const parsed = parseBlocks(doc)

  // 1. 各套数据字段齐全。
  // `recipes` 只是「推荐组合」的编辑元数据，运行时并不读取，极简两套可以不写，
  // 所以这里只校验真正参与渲染的 id / skeleton / map 映射数量。
  for (const kit of KITS) {
    checks += 1
    const mapped = Object.values(kit.map).filter(Boolean).length
    if (!kit.id || !kit.skeleton.length || mapped < 5) {
      fails.push(`kit：${kit.id} 字段不全（映射 ${mapped} / 槽位 ${kit.skeleton.length}）`)
    }
  }

  // 2. 同一篇在 6 套下 HTML 顶层结构指纹互不相同
  const fingerprints = new Map<string, string>()
  const outputs = KITS.map((kit) => {
    const result = renderKitArticle(doc, theme, kit, {
      tokens, useOwnColors: true, imageMap: IMAGE_MAP, wantAnchors: false,
    }, parsed)
    const fp = result.html
      .replace(/style="[^"]*"/g, '')
      .replace(/>[^<]*</g, '><')
      .replace(/\s+/g, '')
    fingerprints.set(kit.id, fp)
    return { kit, result }
  })
  const unique = new Set(fingerprints.values())
  checks += 1
  if (unique.size !== KITS.length) {
    fails.push(`kit：6 套版式只有 ${unique.size} 种不同结构（应有 6 种）`)
  }

  // 3. 每套都产出内容，且目录/封面按骨架决定是否出现
  for (const { kit, result } of outputs) {
    checks += 2
    if (result.html.length < 200) fails.push(`kit：${kit.id} 产出 HTML 过短`)
    if (!result.plain.includes('成长的本质')) fails.push(`kit：${kit.id} 丢了金句正文`)
  }

  // 4. dialogue 降级不丢字（六套都无 dialogue，必须降级为正文）
  const dialogueDoc = ':::dialogue\n左 | 你觉得难吗？\n右 | 其实不难。\n:::'
  const dialogueParsed = parseBlocks(dialogueDoc)
  for (const kit of KITS) {
    checks += 1
    const out = renderKitArticle(dialogueDoc, theme, kit, {
      tokens, useOwnColors: false, imageMap: {}, wantAnchors: false,
    }, dialogueParsed)
    if (!out.plain.includes('你觉得难吗')) fails.push(`kit：${kit.id} dialogue 降级丢了文字`)
  }

  // 5. 画廊与分割线在每套版式下都必须画出来
  //
  // 库里的画廊模板是「一张图 + 图注」的单图卡（摸鱼绿那套甚至只剩注释），
  // 硬套会只剩一张图或整块消失；分割线块没有正文，套上靠 {{文字}} 撑的模板
  // 也只会得到空白条。这条守住「退回标准组件」的兜底不被改回去。
  const mediaDoc = [
    ':::divider dots',
    ':::',
    '',
    ':::gallery',
    '![图注一](wx-img:slot-1)',
    '![图注二](wx-img:slot-2)',
    ':::',
  ].join('\n')
  const mediaParsed = parseBlocks(mediaDoc)

  /**
   * 单独渲染一条分割线再判断，避免用整篇 HTML 匹配时误把画廊/其它块当成线。
   * 点阵版式认 `●`，线型版式认 1–2px 实线或上边框（不同版式高度不同）。
   */
  const dividerDoc = ':::divider dots\n:::'
  const dividerParsed = parseBlocks(dividerDoc)
  const dividerOnly = (kit: KitTheme): boolean => {
    const out = renderKitArticle(dividerDoc, theme, kit, {
      tokens, useOwnColors: false, imageMap: {}, wantAnchors: false,
    }, dividerParsed)
    return (
      out.html.includes('●') ||
      /height:\s*[12]px/.test(out.html) ||
      /border-(top|bottom):\s*1px/.test(out.html)
    )
  }
  for (const kit of KITS) {
    checks += 2
    const out = renderKitArticle(mediaDoc, theme, kit, {
      tokens, useOwnColors: false, imageMap: {}, wantAnchors: false,
    }, mediaParsed)
    const shown = (out.html.match(/图片占位/g) ?? []).length
    if (shown < 2) fails.push(`kit：${kit.id} 画廊只画出 ${shown} 张占位（应有 2 张）`)
    const hasDivider = dividerOnly(kit)
    if (!hasDivider) fails.push(`kit：${kit.id} 分割线没有渲染`)
  }

  // 5. 票据不出目录
  const ticket = outputs.find((o) => o.kit.id === 'moyu-ticket')!
  checks += 1
  if (ticket.result.plain.includes('目录')) fails.push('kit：票据版式不应有目录')

  // 6. 红白/石墨/禅意不出封面
  for (const id of ['red-white', 'graphite-minimal', 'zen-whitespace']) {
    const out = outputs.find((o) => o.kit.id === id)!
    checks += 1
    if (out.result.html.includes('data-kit-cover')) fails.push(`kit：${id} 不应有封面`)
  }

  // 7. 颜色注入：换配色后 accent 色值变化
  const darkTheme = getTheme('dark-night')
  const darkTokens = getTokens(darkTheme) as unknown as Record<string, string>
  const lightOut = outputs.find((o) => o.kit.id === 'moyu-green')!.result
  const darkOut = renderKitArticle(doc, darkTheme, KITS[0], {
    tokens: darkTokens, useOwnColors: false, imageMap: IMAGE_MAP, wantAnchors: false,
  }, parsed)
  checks += 1
  if (lightOut.html === darkOut.html) fails.push('kit：换配色后 HTML 没变化（颜色未注入）')

  // 8. 组件块 anchor 带 data-wx-jump，段落 anchor 带真实行号
  const anchored = renderKitArticle(doc, theme, KITS[0], {
    tokens, useOwnColors: false, imageMap: IMAGE_MAP, wantAnchors: true,
  }, parsed)
  checks += 2
  if (anchored.anchors.some((a) => a.kind === 'block' && !/^\d+$/.test(String(a.startLine)))) {
    fails.push('kit：组件锚点缺少跳转行号')
  }
  if (anchored.anchors.some((a) => a.startLine < 1)) {
    fails.push('kit：锚点行号非法')
  }

  // 9. 同一篇 Markdown 切版式不产生 issues（语法层面无副作用）
  for (const { kit, result } of outputs) {
    checks += 1
    if (result.issues.length) fails.push(`kit：${kit.id} 产生了 ${result.issues.length} 处语法问题`)
  }

  // 10. 缺 kit 片段的降级组件必须是 block 锚点，且能按行区间幂等回写。
  //     当成 md 锚点只会存块内正文，anchorMatches 拿它比带 ::: 围栏的整块
  //     源码必然失败，预览里保存时报「这一块在别处被改过了」。
  const fallbackDoc = [
    ':::timeline',
    '2024 年初 | 立项，完成需求调研。',
    '2024 年中 | 上线第一个可用版本。',
    '现在 | 覆盖主要使用场景。',
    ':::',
  ].join('\n')
  const fallbackParsed = parseBlocks(fallbackDoc)
  for (const kit of KITS) {
    checks += 4
    const out = renderKitArticle(fallbackDoc, theme, kit, {
      tokens, useOwnColors: false, imageMap: {}, wantAnchors: true,
    }, fallbackParsed)
    const anchor = out.anchors.find((item) => item.name === 'timeline')
    if (!anchor || anchor.kind !== 'block') {
      fails.push(`kit：${kit.id} 的 timeline 降级锚点不是 block`)
      continue
    }
    if (!anchorMatches(fallbackDoc, anchor)) {
      fails.push(`kit：${kit.id} 的 timeline 锚点校验失败（保存会误报被别处改过）`)
    }
    const next = replaceLineRange(
      fallbackDoc,
      anchor.startLine,
      anchor.endLine,
      composeSegment(anchor, anchor.arg ?? '', bodyOf(anchor)),
    )
    if (next !== fallbackDoc) fails.push(`kit：${kit.id} 的 timeline 锚点回写后源码变了`)
    if (!out.html.includes('data-wx-seg="s1"') || out.html.includes('data-wx-jump="1"')) {
      fails.push(`kit：${kit.id} 的 timeline 降级块应挂 data-wx-seg 而不是 data-wx-jump`)
    }
  }

  notes.push(`kit 版式：${KITS.length} 套 / ${unique.size} 种结构指纹 / dialogue 降级全通过`)
  return checks
}

function runAudit() {
  const sources = [
    { id: 'sample', name: '示例文章', text: SAMPLE_ARTICLE },
    ...FIXTURES.map((item) => ({ id: item.id, name: item.name, text: item.markdown })),
  ]
  const THEMES = ['fresh-blue', 'moyu-green']
  const fails: string[] = []
  const notes: string[] = []
  let checks = 0
  let anchorCount = 0

  for (const source of sources) {
    const normalized = normalizeWithLines(source.text).text
    if (!normalized.trim()) continue
    const totalLines = normalized.split('\n').length

    for (const themeId of THEMES) {
      const theme = applyTweaks(getTheme(themeId), defaultTweaks)
      const plain = renderArticle(source.text, theme, { imageMap: IMAGE_MAP, imagesPerRow: 1 })
      const anchored = renderArticle(source.text, theme, {
        imageMap: IMAGE_MAP,
        imagesPerRow: 1,
        anchors: true,
      })

      checks += 1
      const stripped = anchored.html.replace(/ data-wx-seg="[^"]*"/g, '')
      if (stripped !== plain.html) {
        fails.push(`${source.name}/${themeId}：去掉标记后 HTML 与不开启锚点时不一致`)
      }

      checks += 1
      if (!anchored.anchors.length) fails.push(`${source.name}/${themeId}：一个锚点都没生成`)
      anchorCount += anchored.anchors.length

      for (const anchor of anchored.anchors) {
        const lineText = normalized.split('\n')
        checks += 1
        if (anchor.startLine < 1 || anchor.endLine < anchor.startLine || anchor.endLine > totalLines) {
          fails.push(
            `${source.name}：锚点 ${anchor.id} 行号越界 ${anchor.startLine}-${anchor.endLine} / 共 ${totalLines} 行`,
          )
          continue
        }

        checks += 1
        const next = replaceLineRange(
          normalized,
          anchor.startLine,
          anchor.endLine,
          composeSegment(anchor, anchor.arg ?? '', bodyOf(anchor)),
        )
        if (next !== normalized) {
          fails.push(`${source.name}：锚点 ${anchor.id}（${anchor.label}）回写后源码变了`)
        }

        // 写前校验：同一份正文里，锚点必须对得上；正文被插了一行就必须对不上
        checks += 2
        if (!anchorMatches(normalized, anchor)) {
          fails.push(`${source.name}：锚点 ${anchor.id}（${anchor.label}）在原文里校验失败`)
        }
        if (anchorMatches(`新插入的一行\n${normalized}`, anchor)) {
          fails.push(`${source.name}：锚点 ${anchor.id} 在正文顶部插行后仍被判为匹配`)
        }

        if (anchor.kind === 'block') {
          checks += 2
          const slice = lineText.slice(anchor.startLine - 1, anchor.endLine)
          const head = slice[0] ?? ''
          if (!new RegExp(`^ {0,3}:{3}[ \\t]*${anchor.name}`).test(head)) {
            fails.push(`${source.name}：锚点 ${anchor.id} 首行不是 :::${anchor.name}（实际「${head}」）`)
          }
          const last = slice[slice.length - 1] ?? ''
          if (slice.length > 1 && !/^ {0,3}:{3}[ \t]*$/.test(last)) {
            fails.push(`${source.name}：锚点 ${anchor.id} 末行不是 :::（实际「${last}」）`)
          }
        }
      }
    }

    const anchored = renderArticle(source.text, applyTweaks(getTheme('moyu-green'), defaultTweaks), {
      imageMap: IMAGE_MAP,
      imagesPerRow: 1,
      anchors: true,
    })
    notes.push(
      `${source.name}：${anchored.anchors.length} 个锚点 / ${totalLines} 行 · ${anchored.anchors
        .map((a) => `${a.label}@${a.startLine}-${a.endLine}`)
        .join('，')}`,
    )
  }

  checks += runSlotAudit(fails)
  checks += runVerifyAudit(fails)
  checks += runKitAudit(fails, notes)

  return { fails, notes, checks, anchorCount }
}
function Audit() {
  const report = useMemo(() => runAudit(), [])
  return (
    <div style={{ padding: 16, fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
      <h2 style={{ fontFamily: 'system-ui', margin: '0 0 8px' }}>
        自检：{report.checks} 项断言 / {report.anchorCount} 个锚点
      </h2>
      <p
        style={{
          fontFamily: 'system-ui',
          fontWeight: 600,
          color: report.fails.length ? '#c0392b' : '#1e8449',
        }}
      >
        {report.fails.length ? `失败 ${report.fails.length} 项` : '全部通过'}
      </p>
      <ul style={{ color: '#c0392b', lineHeight: 1.8 }}>
        {report.fails.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      <h3 style={{ fontFamily: 'system-ui' }}>锚点分布</h3>
      <ul style={{ color: '#44506b', lineHeight: 1.8 }}>
        {report.notes.map((note, index) => (
          <li key={index}>{note}</li>
        ))}
      </ul>
    </div>
  )
}

function Probe() {
  const params = new URLSearchParams(location.search)
  const [themeId, setThemeId] = useState(params.get('theme') ?? 'moyu-green')
  const [fixtureId, setFixtureId] = useState(params.get('fixture') ?? 'showcase')
  const [docx, setDocx] = useState('未测试')

  const fixture = FIXTURES.find((item) => item.id === fixtureId) ?? FIXTURES[0]
  const markdown = fixture.id === 'showcase' ? SHOWCASE : fixture.markdown

  const theme = useMemo(() => applyTweaks(getTheme(themeId), defaultTweaks), [themeId])
  const result = useMemo(
    () => renderArticle(markdown, theme, { imageMap: IMAGE_MAP, imagesPerRow: 1 }),
    [markdown, theme],
  )

  useEffect(() => {
    window.scrollTo(0, Number(params.get('y') ?? 0))
    if (params.get('docx') !== '1') return
    setDocx('生成中…')
    buildDocx(result.html)
      .then((blob) => setDocx(`docx ${(blob.size / 1024).toFixed(1)} KB`))
      .catch((error) => setDocx(`失败：${String(error)}`))
  }, [themeId, fixtureId])

  return (
    <div style={{ padding: 16, fontFamily: 'system-ui, sans-serif', background: '#eef1f6' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {PRESET_THEMES.map((id) => (
          <button
            key={id}
            onClick={() => setThemeId(id)}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              border: '1px solid #c8d1e0',
              background: themeId === id ? '#2f6ef0' : '#fff',
              color: themeId === id ? '#fff' : '#33415c',
              cursor: 'pointer',
            }}
          >
            {getTheme(id).name}
          </button>
        ))}
        <span style={{ alignSelf: 'center', color: '#6b7789', fontSize: 12 }}>
          共 {themes.length} 套主题
        </span>
        <button
          onClick={async () => {
            setDocx('生成中…')
            try {
              const blob = await buildDocx(result.html)
              setDocx(`docx ${(blob.size / 1024).toFixed(1)} KB`)
            } catch (error) {
              setDocx(`失败：${String(error)}`)
            }
          }}
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid #c8d1e0',
            background: '#fff',
            cursor: 'pointer',
          }}
        >
          导出 docx 自检
        </button>
        <span style={{ alignSelf: 'center', fontSize: 12, color: '#a04b22' }}>{docx}</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {FIXTURES.map((item) => (
          <button
            key={item.id}
            onClick={() => setFixtureId(item.id)}
            style={{
              padding: '3px 8px',
              borderRadius: 6,
              border: '1px solid #c8d1e0',
              background: fixtureId === item.id ? '#33415c' : '#fff',
              color: fixtureId === item.id ? '#fff' : '#33415c',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div style={{ marginBottom: 10, fontSize: 12, color: '#6b7789' }}>
        {fixture.note} · issues: {result.issues.length}
        {result.issues.map((issue) => ` · 第${issue.line}行 ${issue.message}`).join('')}
      </div>

      <div
        style={{ width: 375, background: theme.surface, padding: '0 16px', borderRadius: 8 }}
        dangerouslySetInnerHTML={{ __html: result.html }}
      />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).get('audit') === '1' ? <Audit /> : <Probe />,
)
