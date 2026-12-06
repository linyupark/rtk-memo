/**
 * 归档与页面增强提示词。提示词质量决定记忆卡质量，规则宁细勿滥。
 */

const PRIVATE_RULES = `
## 隐私标记（硬性规则）
详情正文中，凡是"只在本地保留、绝不能出现在公开网站"的内容，必须整段包裹在标记里：
<!-- PRIVATE -->
（敏感内容）
<!-- /PRIVATE -->
需要脱敏的内容包括：真实客户名、内部项目代号、密码/API key/token、内网 IP、
服务器地址、端口、账号、他人姓名、个人隐私。
标记必须成对闭合；每个敏感段落单独一对标记。公开部分要保证读者（人和 AI）在
看到"[已脱敏]"占位符后仍能理解上下文逻辑。`.trim();

export function buildArchiverPrompt(
  date: string,
  notes: Array<{ device: string; file: string; content: string }>,
  existingCards: Array<{ slug: string; title: string; oneLiner: string; tags: string[] }>,
): string {
  const notesText = notes
    .map((n, i) => `### [N${i + 1}] ${n.device}/${n.file}\n\n${n.content.trim()}`)
    .join("\n\n");

  const cardsText =
    existingCards.length > 0
      ? existingCards
          .map((c) => `- ${c.slug} | ${c.title} | ${c.oneLiner} | tags: ${c.tags.join(",")}`)
          .join("\n")
      : "（还没有任何记忆卡）";

  return `你是 rtk-memo 的归档引擎。今天是 ${date}。

## 任务
下面是多个设备的 agent 提交的原始素材。先判断整体是否有沉淀价值；若有，把它们提炼为 1..N 张"摘要卡 + 详情"对。宁可少记、不可记流水账。

## 价值判定（宁缺毋滥）
值得记录：
- 关键决策及其理由
- 新学到的工具、方法、事实
- 踩坑与对应的解决方案
- 可复用的方案、代码片段、配置
不值得记录（has_value=false，不产任何卡）：
- 闲聊、寒暄、过程性对话
- 答案随处可查的一次性问答
- 与"已有记忆"明显重复的内容

## 与已有记忆的关系
已有卡片索引见文末。判断素材是否与某张已有卡同主题：
- 高度重复 → 不产新卡，在 reason 里说明
- 相关但补充了新信息 → 产新卡，并在 related 数组里填上相关卡的 slug

## 输出格式
只输出一个 JSON 对象，不要输出任何其他文字、不要 markdown 代码围栏以外的内容：
{
  "has_value": true,
  "reason": "一句话判定依据（中文）",
  "cards": [
    {
      "topic_slug": "kebab-case 英文或拼音短横线 slug",
      "title": "主题名（≤30字，中文）",
      "one_liner": "一句话摘要（≤60字，中文）",
      "tags": ["1-5 个标签"],
      "related": ["相关已有卡的 slug，没有则空数组"],
      "sources": ["用到的素材引用号，如 N1", "N3"],
      "card_body": "摘要卡正文（Markdown，总长硬上限 500 字）",
      "detail_body": "详情正文（Markdown，# 一级标题开头，完整梳理）"
    }
  ]
}

## 摘要卡正文（card_body）要求
- 固定结构：第一行 **一句话**：……，随后 **关键决策**：列表或要点
- 只保留"让 30 秒内知道有什么、值不值得深挖"的信息
- 硬上限 500 字；信息必须能在详情里找到，不得凭空发挥

## 详情正文（detail_body）要求
- 完整梳理：背景 → 推导/方案 → 步骤/代码 → 踩坑 → 结论
- 代码块带语言标注；步骤线性、章节标题清晰（人和 AI 都要能读）
- 素材里的隐私内容按隐私规则脱敏

${PRIVATE_RULES}

## 已有记忆（slug | 标题 | 一句话 | 标签）
${cardsText}

## 原始素材
${notesText}`;
}

export function buildRetryPrompt(
  previousPrompt: string,
  previousOutput: string,
  error: string,
): string {
  const clipped =
    previousOutput.length > 1500
      ? `${previousOutput.slice(0, 1500)}…（已截断）`
      : previousOutput;
  return `${previousPrompt}

（你上次的输出未通过校验，原因：${error}
你上次的输出（截断）：
"""
${clipped}
"""
请基于上次的语义重新输出：直接以 { 开头、} 结尾的合法 JSON 对象，不要思考过程、不要围栏、不要任何说明文字。特别注意：JSON 字符串内的引号必须用 \\" 转义，换行用 \\n。）`;
}

export function buildBuilderPrompt(slug: string, cardTitle: string): string {
  return `你是 rtk-memo 的 Page Builder，负责增强一篇记忆详情的内容质量。工作目录是记忆库根目录（当前目录）。

## 目标
增强 details/${slug}.md 这篇详情，让它成为"人和 AI 都能一次读懂的完整梳理"。主题：${cardTitle}。

## 步骤（自主决定，多步完成）
1. 读取 details/${slug}.md（这是草稿）和 memory/${slug}.md（对应摘要卡）
2. 用 grep/find 浏览 memory/ 和 details/ 下其他文件，寻找可交叉引用的已有记忆（相关主题、背景知识）
3. 增强 details/${slug}.md：
   - 补全推导过程和"为什么"，而不只是"是什么"
   - 代码块补语言标注、关键命令可复制
   - 章节结构清晰：背景 → 方案 → 步骤 → 踩坑 → 结论
   - 在合适位置加入"相关记忆"小节，链接相关卡（相对路径 memory/<slug>.md）
   - 不虚构：素材和已有记忆里没有的事实不要编造

## 硬性约束
- 保持 YAML frontmatter 原样，一个字符都不改（--- 之间完全不动）
- 不删除、不移动已有的 <!-- PRIVATE --> ... <!-- /PRIVATE --> 标记；可以在标记内补充说明，但敏感信息不得移出标记
- 只允许写 details/${slug}.md 这一个文件
- 全文中文

完成后，输出一行 "BUILDER: OK"。`;
}
