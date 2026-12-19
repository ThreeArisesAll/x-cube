import { byAuthor, original, inRange, multiple, performance, median, sum } from './analytics.ts'
import type { Post, Workshop } from './types.ts'
import { dateKey, DAY } from './types.ts'
export type CheckStatus = '正常' | '可以更好' | '提醒' | '数据不够'
export type HealthCheck = {
  group: string
  name: string
  status: CheckStatus
  detail: string
  why: string
  advice: string
  refs: string[]
}
export const groups = ['发帖节奏', '长文', '可见性', '风险操作', '内容与账号基础']
export function diagnostics(w: Workshop, goal = '垂直粉丝') {
  const at = w.dataAt,
    mine = byAuthor(w.posts, w.me.handle),
    posts = mine.filter(original),
    week = posts.filter((p) => inRange(p, at, 7)),
    replies = mine.filter((p) => p.type === '回复' && inRange(p, at, 7))
  const articles = posts.filter((p) => p.form === '长文'),
    visibility = w.prefs.visibility,
    checks: HealthCheck[] = []
  function add(
    i: number,
    name: string,
    status: CheckStatus,
    detail: string,
    why: string,
    advice: string,
    list: Post[] = [],
  ) {
    checks.push({
      group: groups[i],
      name,
      status,
      detail,
      why,
      advice,
      refs: list.slice(0, 4).map((p) => p.id),
    })
  }
  const not = '数据不够',
    good = '正常',
    warn = '提醒',
    improve = '可以更好'
  const gaps = week.slice(1).map((p, i) => (week[i].at - p.at) / 60000)
  const quick = week.filter((_, i) => gaps[i] != null && gaps[i] < 15)
  const days = new Set(week.map((p) => dateKey(p.at))).size
  const max = Math.max(
    0,
    ...Object.values(Object.groupBy(week, (p) => dateKey(p.at))).map((a) => a!.length),
  )
  const fastReplies = replies.filter((p, i) => i > 0 && replies[i - 1].at - p.at < 60000)
  add(
    0,
    '发帖间隔',
    !gaps.length ? not : quick.length >= 4 ? warn : quick.length ? improve : good,
    '近 7 天有 ' + quick.length + ' 组相邻帖子间隔不到 15 分钟。',
    '相邻内容可能争夺相同读者的注意力。',
    '对照同类帖表现，尝试把重要内容错开发。',
    quick,
  )
  add(
    0,
    '每天发帖量',
    week.length === 0 ? not : max > (goal === '流量分成' ? 15 : 10) ? improve : good,
    '近 7 天单日最多 ' + max + ' 条原创或引用。',
    '密集发布可能影响单帖被看见的机会。',
    '优先保证最重要的一条有独立的观察时间。',
  )
  add(
    0,
    '回复节奏',
    !replies.length ? not : fastReplies.length >= 5 ? warn : good,
    '采到 ' + replies.length + ' 条回复，其中 ' + fastReplies.length + ' 条相隔不足一分钟。',
    '公开样本可能没有覆盖所有回复。',
    '避免重复粘贴，针对原帖补充具体信息。',
    fastReplies,
  )
  add(
    0,
    '发帖天数',
    days >= 3 ? good : improve,
    '近一周有 ' + days + ' 天发布了原创或引用。',
    '持续输出更容易看清哪些内容适合自己。',
    '从一周三个固定时段开始，稳定后再增加频次。',
  )
  const long = week.filter((p) => p.form === '长文')
  add(
    1,
    '长文节奏',
    long.length === 0 || long.length > 10 ? improve : good,
    '过去一周收录了 ' + long.length + ' 篇长文。',
    '长文需要更久的阅读和反馈时间。',
    '把最有把握的实例写完整，避免同一天集中发布。',
    long,
  )
  const rates = articles.filter((p) => p.views && p.bookmarks != null).map((p) => p.bookmarks! / p.views!)
  add(
    1,
    '长文质量分',
    articles.length < 3 ? not : median(rates) < 0.002 ? improve : good,
    '根据 ' +
      rates.length +
      ' 篇有阅读与收藏数据的长文估计，中位收藏率 ' +
      (median(rates) * 100).toFixed(2) +
      '%。',
    '收藏能反映读者是否愿意回来再看。',
    '对照长文榜中的实例，检查证据是否便于复用。',
    articles,
  )
  const texts = articles.filter((p) => p.article && p.article.length >= 300)
  const problems = texts.filter((p) => styleCheck(p.article!).score >= 35)
  add(
    1,
    '长文 AI 味',
    !texts.length ? not : problems.length ? improve : good,
    '已收录至少 300 字正文的长文有 ' + texts.length + ' 篇，发现较多模板表达 ' + problems.length + ' 篇。',
    '基于本地文风特征，无法据此判断作者身份。',
    '到我的长文粘贴原稿，复查被标出的句子。',
    problems,
  )
  add(
    1,
    '长文收藏与转发',
    !articles.length ? not : articles.every((p) => !p.bookmarks && !p.reposts) ? improve : good,
    '共 ' + sum(articles, (p) => p.bookmarks) + ' 收藏、' + sum(articles, (p) => p.reposts) + ' 转发。',
    '可操作内容常能带来回访。',
    '补充关键步骤、适用条件和局限。',
    articles,
  )
  for (const name of ['搜索可见性', '人物搜索', '回复可见性', '账号和帖子的标记', '公开主页可见性']) {
    const result = visibility && Date.now() - visibility.at <= 7 * DAY ? visibility.checks[name] : null
    add(
      2,
      name,
      !result || result === '无法判断' ? not : result === '可见' ? good : warn,
      result ? '最近一次核对结果为「' + result + '」。' : '未提供 7 天内的有效证据。',
      'X 的搜索结果受语言、区域和登录状态影响，一次没搜到不能认定受限。',
      '使用另一浏览器窗口核对公开页面，把结果和时间记下来。',
    )
  }
  const slow = posts.slice(0, 5).filter((p) => (multiple(p, at) ?? 1) < 0.5)
  add(
    2,
    '最近的表现',
    posts.length < 5 || !posts[0].baseline ? not : slow.length >= 4 ? warn : good,
    '最近 5 条中有 ' + slow.length + ' 条低于同龄水平的 0.5 倍。',
    '连续多条一起下滑比某一条波动更值得查。',
    '对比发帖时间与内容类型，并单独核对搜索结果。',
    slow,
  )
  const risk = quick.filter((p) => inRange(p, at, 2))
  add(
    3,
    '最近的操作',
    risk.length ? warn : good,
    '最近 48 小时有 ' + risk.length + ' 组密集发布。未接入的资料变更不计入。',
    '只能看到已采集到的发帖，不能推断 X 的处置。',
    '先检查短时间内的相邻内容，避免机械重复操作。',
    risk,
  )
  const pct = week.filter((p) => p.type === '原创').length / Math.max(week.length, 1),
    perf = performance(posts.slice(0, 20), at)
  add(
    4,
    '原创占比',
    week.length === 0 ? not : pct < (goal === '流量分成' ? 0.6 : 0.35) ? improve : good,
    '近一周原创占比 ' + Math.round(pct * 100) + '%。',
    '原创与引用的触达路径不同。',
    '选一条引用帖，独立说明观点、证据和边界。',
  )
  add(
    4,
    '近期表现',
    perf.median === null ? not : perf.median < 0.65 ? improve : good,
    '最近 ' + perf.total + ' 条可计算帖子中位倍数为 ' + (perf.median?.toFixed(1) || '—') + '。',
    '与自己在相同帖龄的历史表现对比。',
    '保留最有效的结构，换成最近的真实例子。',
  )
  const n = posts.filter((p) => inRange(p, at, 30) && at - p.at >= DAY && p.views != null).length
  add(
    4,
    '可比的帖子',
    n < 10 ? not : good,
    '有效基线样本 ' + n + ' 条。',
    '需要至少 10 条发布满 24 小时且不超过 30 天的原创或引用帖。',
    '导入 X 统计导出文件，补齐最近一个月的数据。',
  )
  return checks
}
const features = [
  ['模板开场', '在当今|随着.{1,15}不断发展|在这个.{1,12}时代'],
  ['空泛强调', '值得一提的是|不难发现|毋庸置疑|显而易见'],
  ['套话收束', '综上所述|总而言之|总的来说|让我们携手'],
  ['机械分点', '首先[，,]|其次[，,]|最后[，,]'],
  ['夸张转折', '不仅仅是|更是|这意味着什么'],
  ['抽象术语', '赋能|闭环|底层逻辑|抓手|颗粒度|降维打击'],
  ['模糊量词', '大量的|很多人都|无数人|绝大多数人'],
  ['引导反问', '你有没有想过|有没有一种可能|难道不是吗'],
  ['过度承诺', '颠覆一切|彻底改变|前所未有|史无前例'],
  ['无据引述', '有研究表明|据相关数据显示|专家指出'],
  ['固定对照', '不是.{1,18}而是|从.{1,12}到.{1,12}再到'],
  ['促销口吻', '错过再等|赶快行动|点击下方|手慢无'],
  ['空泛建议', '保持开放的心态|拥抱变化|持续学习|抓住机遇'],
]
export function styleCheck(text: string) {
  const flags = features.map(([label, pattern]) => ({
    label,
    hits: [...text.matchAll(new RegExp(pattern, 'gu'))].map((m) => m[0]),
  }))
  const hits = flags.reduce((s, f) => s + f.hits.length, 0)
  const score = Math.min(100, Math.round((hits * 100) / Math.max(5, text.length / 110)))
  return { flags, hits, score, level: score < 25 ? '低' : score < 55 ? '中' : '高' }
}
