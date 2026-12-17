import { editionPosts, findEdition } from '../../shared/editions'
import { original, byAuthor, lastSnap, inRange, median, multiple, sum } from '../../shared/analytics'
import { HOUR, dateKey, dayAt, same, streak } from '../../shared/types'
import type { Workshop, Post } from '../../shared/types'
import { diagnostics } from '../../shared/health'
import { fmt, times, integer } from '../core'
export const cardNames: Record<string, string> = {
  milestone: '粉丝里程碑',
  month: '月度数据',
  week: '本周战报',
  best: '最好的一条',
  chart: '账号命盘',
  orbit: 'X 互动朋友圈',
  duel: '双人合盘 PK',
  persona: '创作者人设卡',
  valuation: '账号身价估值单',
  hits: '生涯代表作名片',
  invite: '邀请海报',
  award: '上榜证书',
  health: '体检全部正常',
  streak: '连续签到',
}
export const cardAction: Record<string, string> = {
  chart: '立即生成命盘',
  orbit: '生成星轨图',
  duel: '开始合盘 PK',
  persona: '抽取人设卡',
  valuation: '测算账号身价',
  hits: '生成代表作卡',
}
export function measures(posts: Post[], at: number) {
  const recent = posts.filter((p) => inRange(p, at, 30)),
    views = recent.flatMap((p) => (p.views == null ? [] : [p.views]))
  const medianViews = median(views),
    peak = Math.max(0, ...views),
    pace = recent.length / 30
  const events = sum(
      recent,
      (p) => (p.likes ?? 0) + (p.bookmarks ?? 0) + (p.replies ?? 0) + (p.quotes ?? 0) + (p.reposts ?? 0),
    ),
    reach = sum(recent, (p) => p.views)
  const frequency = Object.groupBy(recent, (p) => Math.floor((p.at + 8 * HOUR) / HOUR) % 24)
  const hours = Array.from({ length: 24 }, (_, i) => frequency[i]?.length || 0)
  const late = sum(hours.slice(0, 6), (v) => v) / Math.max(1, recent.length),
    mult = peak / Math.max(200, medianViews),
    er = (events / Math.max(1, reach)) * 100
  const scores = [
    Math.min(100, pace * 25),
    Math.min(100, Math.log10(1 + medianViews) * 23),
    Math.min(100, Math.sqrt(mult) * 18),
    Math.min(100, Math.sqrt(er) * 34),
    late * 100,
  ].map(Math.round)
  return { medianViews, peak, pace, reach, mult, er, hours, late, scores }
}
export function cardModel(w: Workshop, kind: string, opponent = '', postId = '') {
  const me = w.me,
    at = w.dataAt,
    person = w.people.find((p) => same(p.handle, me.handle))
  const all = byAuthor(w.posts, me.handle),
    mine = all.filter(original),
    week = mine.filter((p) => inRange(p, at, 7))
  const snap = lastSnap(person),
    followers = snap?.followers,
    stats = measures(mine, at),
    other = byAuthor(w.posts, opponent).filter(original),
    vs = measures(other, at)
  const matches = new Map<string, number>()
  for (const p of all) {
    const people = [
      ...(p.mentions || []),
      ...Array.from(p.text.matchAll(/@([A-Za-z0-9_]{1,15})\b/g), (m) => m[1]),
    ]
    for (const h of new Set(people))
      if (!same(h, me.handle))
        matches.set(h, (matches.get(h) || 0) + (p.type === '引用' ? 3 : p.type === '回复' ? 2 : 1))
  }
  const friends = [...matches.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18)
  const high = [...mine].sort((a, b) => (b.views || 0) - (a.views || 0))
  const best = mine.find((p) => p.id === postId) || high[0]
  const hits = [
    ...new Map(
      [
        ...high.slice(0, 2),
        ...[...high].sort((a, b) => (b.bookmarks || 0) - (a.bookmarks || 0)).slice(0, 3),
        ...high,
      ].map((p) => [p.id, p]),
    ).values(),
  ].slice(0, 6)
  const tests = diagnostics(w, w.prefs.healthGoal),
    checked = tests.filter((c) => c.status !== '数据不够'),
    passed = checked.filter((c) => c.status === '正常').length
  const axes = ['火力', '触达', '爆发', '共鸣', '夜间活跃']
  const compatibility = Math.round(
    100 - stats.scores.reduce((s, x, i) => s + Math.abs(x - vs.scores[i]), 0) / 5,
  )
  const meta = {
    kind,
    title: cardNames[kind],
    name: me.name,
    handle: me.handle,
    at,
    friends,
    hits,
    best,
    stats,
    vs,
    opponent,
    axes,
    compatibility,
  }
  const previous = dateKey(dayAt(dateKey(at).slice(0, 7) + '-01') - 1).slice(0, 7)
  const tier = stats.peak > 100000 ? 'SSR' : stats.mult >= 8 ? 'SR' : 'R'
  const persona =
    stats.late > 0.3
      ? '深夜观察家'
      : stats.pace >= 2
        ? '日更永动机'
        : stats.er > 5
          ? '共鸣捕手'
          : stats.mult >= 8
            ? '爆点发现者'
            : '耐心记录者'
  const streaks = streak(w.checkins)
  const name = kind === 'month' ? previous : kind === 'week' ? '最近 7 天' : '近 30 天'
  const range =
    kind === 'month'
      ? mine.filter((p) => dateKey(p.at).startsWith(previous))
      : kind === 'week'
        ? week
        : mine.filter((p) => inRange(p, at, 30))
  let hero = name,
    desc = range.length + ' 条作品',
    note = '按工作区实际收录数据统计',
    lock = ''
  let values: [string, string][] = [
    ['发布', range.length + ' 条'],
    ['总曝光', integer(sum(range, (p) => p.views))],
    ['收到点赞', integer(sum(range, (p) => p.likes))],
    ['收藏', integer(sum(range, (p) => p.bookmarks))],
    ['回复', integer(sum(range, (p) => p.replies))],
    ['转发', integer(sum(range, (p) => p.reposts))],
  ]
  switch (kind) {
    case 'milestone': {
      const step = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 500000, 1000000]
        .filter((n) => n <= (followers || 0))
        .pop()
      if (!step) lock = '达到 100 粉后可生成'
      hero = integer(followers)
      desc = '突破 ' + integer(step) + ' 粉'
      note = '每一次关注，都值得认真回应。'
      break
    }
    case 'best':
      hero = fmt(best?.views) + ' 浏览'
      desc = times(best && multiple(best, at, false)) + ' 倍于平时'
      if (!best) lock = '需要至少一条帖子'
      if (best)
        values = [
          ['点赞', fmt(best.likes)],
          ['收藏', fmt(best.bookmarks)],
          ['回复', fmt(best.replies)],
          ['转发', fmt(best.reposts)],
        ]
      break
    case 'chart':
      hero = '五行画像'
      desc = '发帖节奏、爆发与互动'
      note = '根据可用维度绘制 · 仅供娱乐'
      meta.axes = ['火 · 节奏', '土 · 触达', '金 · 爆发', '水 · 共鸣', '木 · 健康']
      meta.stats.scores[4] = Math.round((passed / Math.max(1, checked.length)) * 100)
      if (mine.length < 5) lock = '至少需要 5 条有数据的帖子'
      break
    case 'orbit':
      hero = friends.length + ' 位朋友'
      desc = '星轨 ' + friends.length + ' 位好友'
      note = '按引用、回复、提及加权排列 · 同一个人只出现一次'
      if (!friends.length) lock = '需要有回复、提及或引用对象的帖子'
      break
    case 'duel':
      hero = '契合度 ' + compatibility + '%'
      desc = '与 @' + opponent + ' · 契合 ' + compatibility + '%'
      note = '五项标准化表现的平均差值 · 娱乐参考'
      if (!other.length || same(opponent, me.handle)) lock = '请先选择另一个有公开帖子的账号'
      break
    case 'persona':
      hero = persona
      desc = tier + ' · ' + persona
      note = '按发帖时间与表现生成 · 非心理测量'
      values = [
        ['稀有度', tier],
        ['高峰时段', stats.hours.indexOf(Math.max(...stats.hours)) + ':00'],
        ['中位浏览', fmt(stats.medianViews)],
        ['互动率', stats.er.toFixed(1) + '%'],
      ]
      if (mine.length < 5) lock = '需要至少 5 条帖子'
      break
    case 'valuation': {
      const base = Math.max(1, (stats.medianViews / 1000) * (12 + stats.er * 2))
      hero = '$' + Math.floor(base * 0.75) + ' – $' + Math.ceil(base * 1.25)
      desc = '单帖参考报价 · USD'
      note = '仅按样本触达与互动试算，不代表真实报价'
      values = [
        ['中位触达', fmt(stats.medianViews)],
        ['收藏率', ((sum(range, (p) => p.bookmarks) / Math.max(stats.reach, 1)) * 100).toFixed(2) + '%'],
        ['互动率', stats.er.toFixed(1) + '%'],
        ['体检正常', passed + ' / ' + checked.length],
      ]
      if (mine.length < 5) lock = '需要至少 5 条帖子'
      break
    }
    case 'hits':
      hero = hits.length + ' 篇代表作'
      desc = '精选 ' + hits.length + ' 篇高光帖'
      if (hits.length < 3) lock = '需要至少 3 条代表作'
      break
    case 'invite':
      hero = '一起做创作者'
      desc = '邀请码 ' + me.code
      values = [
        ['邀请人', '@' + me.handle],
        ['接入奖励', '各 20 点'],
      ]
      note = '用同一个本机服务打开邀请链接'
      break
    case 'award': {
      let rank = 0,
        day = ''
      for (const key of new Set(mine.map((p) => dateKey(p.at)))) {
        if (!findEdition(w.editions, key)) continue
        const i = editionPosts(w, key).findIndex((p) => same(p.handle, me.handle))
        if (i >= 0 && i < 10 && (!rank || i + 1 < rank)) {
          day = key
          rank = i + 1
        }
      }
      if (!rank) lock = '进入已结束的本地日榜前 10 名后可生成'
      hero = '第 ' + rank + ' 名'
      desc = day + ' · 本地帖子日榜'
      note = '本地 08:00 定格名次'
      break
    }
    case 'health':
      hero = '全部正常'
      desc = passed + ' 项通过'
      if (passed !== tests.length) lock = '体检全部正常后可生成'
      break
    case 'streak':
      hero = streaks.n + ' 天'
      desc = '连续签到'
      if (!streaks.done) lock = '今天签到后可生成'
      break
  }
  if ((kind === 'week' || kind === 'month') && !range.length) lock = '该周期暂无已收录帖子'
  return { ...meta, hero, desc, note, values, lock }
}
export type CardModel = ReturnType<typeof cardModel>
