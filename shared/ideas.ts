import { DAY, HOUR, same } from './types.ts'
import type { Post, Workshop } from './types.ts'
import { authorOf } from './creator.ts'
import type { Goal } from './creator.ts'
import { inRange, original, pace, median } from './analytics.ts'
import { promotional, topicOf, topics, examplesByAuthor } from './radar.ts'

export const ideaStages = ['灵感', '待研究', '待创作'] as const
export type Idea = {
  auto?: import('./autoIdeas.ts').AutoTopic
  id: string
  title: string
  topic: string
  angle: string
  reason: string
  notes: string
  kind: '选题' | '素材'
  priority: '高' | '中' | '低'
  stage: (typeof ideaStages)[number]
  goal: Goal
  links: string[]
  images: string[]
  due?: number
  created: number
  updated: number
}
export type Media = { id: string; name: string; at: number; type: 'image/png' | 'image/jpeg' }
export type Suggestion = {
  topic: string
  materialId?: string
  signal: string
  highlight: string
  sources: Pick<Post, 'id' | 'url' | 'handle' | 'text' | 'at' | 'bookmarks' | 'replies' | 'views'>[]
  score: number
  reasons: string[]
  angle: string
  need: string
  cost: string
  authors: number
  count: number
  latest: number
  rising: boolean
  priorAuthors: number
}
export function keywords(input = '') {
  return [
    ...new Set(
      input
        .split(/[\n,，;；、]+/)
        .map((s) =>
          s
            .replace(/\s*\d+[%％]\s*$/, '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    ),
  ]
}
export function pillars(input = '') {
  return input
    .split(/[\n,，;；、]+/)
    .flatMap((row) => {
      const name = keywords(row)[0]
      const target = row.match(/(\d+)[%％]\s*$/)
      return name ? [{ name, target: target ? Math.min(100, Number(target[1])) : undefined }] : []
    })
    .slice(0, 24)
}
export const mentionsTopic = (p: Pick<Post, 'text' | 'topic'>, key: string) =>
  ((p.topic || '') + ' ' + p.text.slice(0, 400)).toLowerCase().includes(key.toLowerCase())
function response(p: Post, goal: Goal) {
  if (goal === 'leads') return /\?|？|求助|请教|怎么选|有没有/.test(p.text) ? 1 : 0
  const n = p[goal]
  return n != null && p.views != null && p.views > 0 ? n / Math.max(p.views, 200) : null
}
const cap = (n: number) => Math.max(0, Math.min(1, n))
const recent = (p: Post, at: number) => original(p) && !p.unavailableAt && inRange(p, at, 30)
type Scope = Pick<Workshop, 'me' | 'creator' | 'drafts' | 'ideas' | 'watched' | 'dataAt'>
export function coverageByPillar(input: string, own: Post[], at: number) {
  const mine = own.filter((p) => recent(p, at))
  return pillars(input).map((p) => {
    const count = mine.filter((m) => mentionsTopic(m, p.name)).length
    return { ...p, count, total: mine.length, actual: mine.length ? count / mine.length : null }
  })
}

// A question is a writing lead, never a claim that the cited post is true.
function pitch(name: string, examples: Post[], goal: Goal, material?: Idea) {
  const s = '「' + name + '」'
  const evidence = examples
    .map((p) => p.text.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' '))
    .join('\n')
  const question = evidence.match(/[^。！？!?\n]{6,65}[?？]/)?.[0]?.trim()
  const project = examples
    .map((p) => p.text.match(/github\.com\/[\w.-]+\/([\w.-]+)/i)?.[1])
    .find((x) => x?.toLowerCase() === name.toLowerCase())
  const proof = evidence.match(/\d+(?:\.\d+)?\s*(?:%|％|小时|秒|分钟|元|倍|毫秒|美元|GB|MB)/i)?.[0]
  const devices = evidence.match(
    /(?:树莓派|安卓|iPhone|macOS|Windows|Linux|显卡|摄像头|WiFi|传感器|开发板|浏览器|手机|硬盘|主板|笔记本|芯片)/i,
  )?.[0]
  let angle = '',
    need = ''
  if (material) {
    angle = '从自己的「' + material.title.slice(0, 48) + '」出发，用一次实际经历检验' + s + '的说法。'
    need = '核对日期、原始数据和适用范围'
  } else if (goal === 'leads' && question) {
    angle = '把读者的问题拆成预算、前置条件和可交付结果。围绕' + s + '列出什么情况值得花钱解决。'
    need = '写出不适合购买的情形'
  } else if (/(?:隐私|个人信息|盗用|授权|声音克隆|换脸|人脸)/.test(evidence)) {
    angle = '讨论' + s + '时，列出哪些数据会离开设备、谁能访问、如何撤回授权。'
    need = '核对权限清单与隐私说明'
  } else if (question && goal === 'replies') {
    angle = '先复述一个具体限制，再请有不同经历的读者回答参考帖里的问题。'
    need = '确认提问者的语境和时间'
  } else if (/(?:配置|显存|部署|本地运行|安装)/.test(evidence) && devices) {
    angle = '把' + s + '在' + devices + '上的最低配置列出来，区分能启动和能稳定使用。'
    need = '记录运行时长、资源占用和异常'
  } else if (proof && /(?:元|美元|%|％|倍|GB|MB)$/i.test(proof)) {
    angle = '参考帖提到“' + proof + '”。用原始来源核对这个数字，再算一次更换使用条件后的结果。'
    need = '原始数据、分母与适用条件'
  } else if (/学习|教育|课程|老师|考试|学生|课堂/.test(evidence)) {
    angle = '用同一份学习材料做对照，记录引入' + s + '后，哪些问题可以独立回答。'
    need = '选一道具体问题并保留前后答案'
  } else if (project) {
    angle = '从零开始重跑 ' + project + '，对照项目说明与实际步骤，写出还缺的依赖。'
    need = '记录项目版本和复现成本'
  } else if (devices && /演示|复现|实现|实测|体验/.test(evidence)) {
    angle = '只用现有' + devices + '能不能复现' + s + '的演示？从第一步卡住的地方写起。'
    need = '记录设备型号、设置与失败条件'
  } else if (proof) {
    angle = '核对参考帖中“' + proof + '”的口径。换一个基准，再看' + s + '的结论是否成立。'
    need = '补上分母、时间区间与对照数据'
  } else if (/费用|订阅|付费|成本|免费|月费/.test(evidence)) {
    angle = '把' + s + '的入门成本拆成订阅、耗材和人工时间。做一次与长期使用各要多少？'
    need = '价格来源、使用频次和计算过程'
  } else if (/视频|镜头|照片|图片|画面|动画|视觉/.test(evidence)) {
    angle = '同一份素材用' + s + '处理两次，每次只改一个参数，把差异并排展示。'
    need = '原始输入、两组参数和局部对照图'
  } else if (question) {
    angle = '从参考帖里的问题入手，给出' + s + '的两条可选路径和各自的限制。'
    need = '核对问题原文，补充选择条件'
  } else if (goal === 'replies') {
    angle = '针对' + s + '提出一个能被反例推翻的判断，邀请读者补充条件。'
    need = '补一个反例和可验证的条件'
  } else {
    angle = '用一个真实任务比较采用和不用' + s + '的做法，写出哪些人可以跳过这一步。'
    need = '补一组实测或过程截图'
  }
  if (goal === 'replies' && !angle.includes('邀请读者')) angle += ' 结尾请读者提供一个不同结果。'
  if (goal === 'leads' && !question) angle += ' 说明哪些读者可以自己解决，何时需要协助。'
  const first = examples[0].text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const idx = first.toLowerCase().indexOf(name.toLowerCase())
  const begin = idx > 40 ? idx - 24 : 0
  const highlight =
    (begin ? '…' : '') + first.slice(begin, begin + 82) + (first.length > begin + 82 ? '…' : '')
  return {
    angle,
    need,
    signal: question || '',
    highlight,
    cost: material ? '低' : project || devices ? '较高' : '中',
  }
}
// Rank only local observations. Questions are a proxy for a useful discussion, never a lead count.
export function recommend(w: Scope, pool: Post[], own: Post[], goal: Goal, limit = 8): Suggestion[] {
  const at = w.dataAt,
    handle = authorOf(w)
  const mine = own.filter((p) => same(p.handle, handle) && recent(p, at))
  const used = new Set(w.drafts.flatMap((d) => [d.source, ...(d.brief?.references || [])]))
  for (const idea of w.ideas || [])
    for (const link of idea.links) used.add(link.match(/\/status\/(\d+)/)?.[1])
  const saved = new Set(w.ideas?.filter((i) => i.kind === '选题').map((i) => i.topic.toLowerCase()) || [])
  const tracks = coverageByPillar(w.creator?.pillars || '', mine, at)
  const materials = (w.ideas || []).filter((i) => i.kind === '素材')
  const history = Object.groupBy(mine, topicOf)
  const watched = new Set(w.watched.map((h) => h.toLowerCase()))
  const rows = pool.filter(
    (p) => !same(p.handle, handle) && !p.unavailableAt && !promotional(p) && !!p.text.trim(),
  )
  const groups = topics(rows, at, 1)
  const out: Suggestion[] = []
  for (const group of groups) {
    if (saved.has(group.name.toLowerCase()) || group.authors < 2) continue
    const available = group.rows.filter((p) => !used.has(p.id))
    if (!available.length) continue
    const mineHere = history[group.name] || []
    const head = available.slice(0, 12)
    const track =
      tracks.find((t) => group.name.toLowerCase().includes(t.name)) ||
      tracks.find((t) => head.some((p) => mentionsTopic(p, t.name)))
    const relevant = track ? available.filter((p) => mentionsTopic(p, track.name)) : []
    const material = materials.find(
      (i) => i.topic === group.name || i.title.toLowerCase().includes(group.name.toLowerCase()),
    )
    const watchedHere = available.some((p) => watched.has(p.handle.toLowerCase()))
    const reasons: string[] = []
    const rank = (p: Post) =>
      (track && mentionsTopic(p, track.name) ? 5 : 0) +
      Math.log1p(1000 * (response(p, goal) || 0)) +
      cap(1 - (at - p.at) / DAY) +
      Number(watched.has(p.handle.toLowerCase()))
    const examples = examplesByAuthor(
      available
        .map((p) => ({ p, rank: rank(p) }))
        .sort((a, b) => b.rank - a.rank)
        .map((x) => x.p),
    )
    const first = examples[0]
    const hours = (at - group.latest) / HOUR
    const speed = pace(first, at)
    const match = track
      ? 0.6 + (0.4 * relevant.length) / available.length
      : mineHere.length
        ? 0.7
        : watchedHere
          ? 0.5
          : 0
    const freshness = cap(1 - hours / 24)
    const trend = cap(
      Math.log2(group.authors) / 8 +
        Number(group.rising) * 0.3 +
        (speed && !speed.estimated && speed.value > 0 ? 0.2 : 0),
    )
    const scarcity = cap(group.authors / group.count) * cap(1 - Math.log10(group.count) / 5)
    const diversity = new Set(
      group.rows
        .slice(0, 30)
        .map((p) => p.structure || p.analysis?.structure)
        .filter(Boolean),
    ).size
    const opportunity = diversity === 0 ? 0.4 : 1 / Math.sqrt(diversity)
    const m = mineHere.filter((p) => p.at < at - DAY && p.baseline && p.views != null)
    const wins = m.filter((p) => p.views! > p.baseline!).length
    const historyScore = m.length >= 3 ? wins / m.length : 0.5
    const interests = examples.flatMap((p) => response(p, goal) ?? [])
    const goalFit = cap(median(interests) * (goal === 'leads' ? 1 : 100))
    const under = track?.target != null && track.actual != null && track.target > track.actual * 100
    const score = Math.round(
      25 * match +
        15 * trend +
        10 * freshness +
        10 * scarcity +
        8 * opportunity +
        10 * historyScore +
        12 * goalFit +
        (material ? 6 : 0) +
        (under ? 4 : 0),
    )
    if (track) reasons.push('匹配「' + track.name + '」' + (under ? '，近 30 天占比低于计划' : ''))
    if (watchedHere) reasons.push('观察名单中的作者正在讨论')
    if (material) reasons.push('可用素材「' + material.title.slice(0, 35) + '」')
    if (group.rising) reasons.push('参与作者比前一天增加 ' + group.growth + ' 位')
    if (speed && !speed.estimated && speed.value > 0)
      reasons.push('首条参考实测每小时增加 ' + speed.value + ' 次曝光')
    if (m.length >= 3) reasons.push('本人同题成熟样本中 ' + wins + '/' + m.length + ' 高于平时曝光')
    if (group.count >= group.authors * 2) reasons.push('同题重复发帖较多，建议补充独立证据')
    if (goal === 'leads' && interests.includes(1)) reasons.push('参考帖出现具体提问，可用来了解需求')
    out.push({
      topic: group.name,
      score,
      reasons,
      ...pitch(group.name, examples, goal, material),
      materialId: material?.id,
      authors: group.authors,
      count: group.count,
      latest: group.latest,
      rising: group.rising,
      priorAuthors: group.priorAuthors,
      sources: examples.map(({ id, url, handle, text, at, views, bookmarks, replies }) => ({
        id,
        url,
        handle,
        text: text.slice(0, 220),
        at,
        views,
        bookmarks,
        replies,
      })),
    })
  }
  return out
    .sort((a, b) => b.score - a.score || b.latest - a.latest || a.topic.localeCompare(b.topic))
    .slice(0, limit)
}
