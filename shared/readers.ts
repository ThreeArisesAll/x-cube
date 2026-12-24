import { same, type Post, type Workshop } from './types.ts'
import { authorOf } from './creator.ts'
import { relatedWords } from './radar.ts'
import type { Idea } from './ideas.ts'
import type { Conversation } from './engagement.ts'

export const readerLabels = ['自动识别', '新读者', '长期读者', '同行', '潜在客户', '客户'] as const
export type ReaderNote = {
  handle: string
  label: (typeof readerLabels)[number]
  tags: string[]
  memo: string
  updated: number
}
export type ReaderMessage = Pick<
  Post,
  'id' | 'handle' | 'text' | 'url' | 'at' | 'type' | 'relation' | 'quoted'
>
export type ReaderLine = ReaderMessage & {
  root: string
  own: boolean
  answered: boolean
  intents: string[]
  record?: Conversation
}
const rules = [
  ['费用', '成本与收费明细', /多少[钱元]|成本|价格|收费|免费|[费价]用|预算|how much|price|cost/i],
  [
    '环境',
    '支持的系统与设备',
    /能.{0,10}(运行|用吗)|支持.{0,16}(吗|不|么)|兼容|mac(os)?\b|windows|linux|手机端|配置要求/i,
  ],
  ['源码', '源码与同类开源工具', /源码|开源|代码地址|github|repo\b|source code/i],
  [
    '资料',
    '下载入口与资料清单',
    /求.{0,5}(链接|地址|资料|模板|清单|文档)|在哪.{0,4}(下载|找)|发[个一下].{0,6}(链接|地址)|link\?|download/i,
  ],
  [
    '教程',
    '从安装到使用的实操教程',
    /(?:怎么|如何)(?!收费|计费|购买|买|联系|比较)|步骤|教程|部署|安装|上手|how (to|can|do)|tutorial/i,
  ],
  ['比较', '相同条件下的对比测试', /比较|区别|对比|和.{1,15}哪个|差别|相比|\bvs\b|compared/i],
  [
    '困难',
    '常见故障和解决方法',
    /报错|失败|崩溃|不能用|无效|打不开|卡住|缺点|太慢|不稳定|问题是|error|broken|doesn.t work/i,
  ],
  ['质疑', '补充证据与复现实验', /不对|不准|质疑|不信|证据|依据|凭什么|确定吗|真的吗|prove|evidence/i],
  ['咨询', '服务范围与合作方式', /求购|能买|想买|能否合作|咨询|合作|有偿|联系你|怎么买|where to buy/i],
] as const
const question = /[?？]|请问|求助|求[一份个]|有没有|能否|能不能|[吗么呢]$/
export function intents(text: string) {
  const s = text.replace(/https?:\/\/\S+|@\w+/g, ' ').trim()
  const matches: string[] = rules.filter(([, , re]) => re.test(s)).map(([name]) => name)
  if (!matches.length && question.test(s)) matches.push('提问')
  if (!question.test(s) && !/求|希望|能否|想要|想买|需要|请|谁有|哪里|how |wish|need|can you/i.test(s))
    return matches.filter((m) => ['困难', '质疑', '咨询'].includes(m))
  return matches
}
export function mentionsMe(p: Post, author: string) {
  return (
    !!author &&
    ((p.relation && same(p.relation.handle, author)) ||
      p.mentions?.some((h) => same(h, author)) ||
      (p.quoted && same(p.quoted.handle, author)) ||
      (p.text.match(/@[\w]{1,15}\b/g) || []).some((h) => same(h.slice(1), author)))
  )
}
export function readerReport(
  w: Pick<Workshop, 'me' | 'creator' | 'conversations' | 'readers'>,
  posts: ReaderMessage[],
) {
  const author = authorOf(w)
  const byId = new Map(posts.map((p) => [p.id, p]))
  const saved = new Map(w.conversations?.map((c) => [c.id, c]))
  const answered = new Set(
    posts.flatMap((p) =>
      same(p.handle, author) && p.type === '回复' && p.relation?.parent ? [p.relation.parent] : [],
    ),
  )
  function root(p: ReaderMessage) {
    let current = p
    const seen = new Set([p.id])
    while (current.relation?.parent || current.quoted) {
      if (same(current.handle, author) && current.type === '引用') break
      const ref = current.relation?.parent
        ? { id: current.relation.parent, handle: current.relation.handle }
        : current.quoted!
      if (seen.has(ref.id)) break
      seen.add(ref.id)
      const parent = byId.get(ref.id)
      if (!parent) return ref.id
      if (!same(ref.handle, parent.handle) || parent.at > current.at) break
      current = parent
    }
    return current.id
  }
  const lines: ReaderLine[] = Array.from(byId.values(), (p) => {
    const own = same(author, p.handle)
    const record = saved.get(p.id)
    return {
      ...p,
      root: root(p),
      own,
      record,
      answered: !!record?.repliedAt || record?.state === '已回复' || answered.has(p.id),
      intents: own || record?.state === '忽略' ? [] : intents(p.text),
    }
  }).sort((a, b) => a.at - b.at)
  const inbox = lines.filter((p) => !p.own && p.record?.state !== '忽略')
  const threads = Array.from(
    Map.groupBy(lines, (p) => p.root),
    ([id, messages]) => ({
      id,
      messages,
      last: messages.at(-1)!.at,
      pending: messages.filter((p) => p.intents.length && !p.answered).length,
    }),
  )
    .filter((g) => g.messages.some((m) => !m.own && m.record?.state !== '忽略'))
    .sort((a, b) => b.pending - a.pending || b.last - a.last)
  const people = Array.from(
    Map.groupBy(inbox, (p) => p.handle.toLowerCase()),
    ([handle, messages]) => {
      const profile = w.readers?.find((r) => same(r.handle, handle))
      const visits = new Set(messages.map((m) => m.root)).size
      const label =
        profile && profile.label !== '自动识别' ? profile.label : visits >= 2 ? '长期读者' : '新读者'
      return {
        handle,
        profile,
        label,
        visits,
        messages,
        pending: messages.filter((p) => p.intents.length && !p.answered).length,
      }
    },
  ).sort(
    (a, b) =>
      b.visits - a.visits ||
      b.messages.length - a.messages.length ||
      b.messages.at(-1)!.at - a.messages.at(-1)!.at,
  )
  const groups = new Map<string, ReaderLine[]>()
  const words = new Map<string, number>()
  for (const row of inbox) {
    for (const word of relatedWords(row.text.replace(/https?:\/\/\S+|@\w+/g, ''))) {
      if (
        /^(这个|那个|可以|什么|还是|怎么|确实|就是|感觉|如果|但是|一个|这样|没有|请问|现在|自己|the|for|can|how|you|it|and|to|is|of)$/.test(
          word,
        )
      )
        continue
      words.set(word, (words.get(word) || 0) + 1)
    }
    for (const label of row.intents) {
      const key = row.root + ':' + label
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(row)
    }
  }
  const demands = Array.from(groups, ([key, rows]) => {
    const [id, kind] = key.split(':')
    const parent = byId.get(id)
    const topic = (parent?.text || rows[0].text)
      .replace(/@\w+|https?:\/\/\S+/g, '')
      .trim()
      .slice(0, 36)
    const title = (topic ? topic + ' · ' : '') + (rules.find((r) => r[0] === kind)?.[1] || '回应读者的提问')
    const authors = new Set(rows.map((r) => r.handle.toLowerCase())).size
    const pending = rows.filter((r) => !r.answered).length
    return { key, kind, title, parent, authors, pending, rows }
  }).sort(
    (a, b) =>
      b.authors - a.authors ||
      b.pending - a.pending ||
      b.rows.length - a.rows.length ||
      b.rows.at(-1)!.at - a.rows.at(-1)!.at,
  )
  const keywords = [...words]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
  return {
    threads,
    people,
    keywords,
    demands,
    inbox,
    pending: inbox.filter((r) => !r.answered && r.intents.length > 0),
  }
}
export function demandIdea(d: ReturnType<typeof readerReport>['demands'][number]): Partial<Idea> {
  const sources = [...new Set([...(d.parent ? [d.parent.url] : []), ...d.rows.map((s) => s.url)])]
  return {
    title: d.title,
    topic: d.title,
    angle: '根据读者原话补充「' + d.kind + '」的证据和可复用步骤',
    kind: '选题',
    goal: d.kind === '咨询' ? 'leads' : 'replies',
    reason: d.authors + ' 位读者 · ' + d.rows.length + ' 条讨论 · ' + d.pending + ' 条待回应',
    links: sources.slice(0, 12),
    notes: d.rows
      .map((r) => '@' + r.handle + '　' + r.text)
      .join('\n')
      .slice(0, 5000),
  }
}
