import { authorOf, goalFor } from '../shared/creator.ts'
import {
  blankKnowledge,
  writingDetails,
  type Entry,
  type Trace,
  type KnowledgeInput,
} from '../shared/knowledge.ts'
import { criteria, goalForTrial, trialReport } from '../shared/trials.ts'
import { same, type Post } from '../shared/types.ts'
import { goalReading } from '../shared/feedback.ts'
import { editSuggestions } from './knowledgeEdits.ts'
import { get, hash, type UserData } from './store.ts'

type Source = Omit<Trace, 'stamp'>
export type Seed = Entry & { trace: Trace; problem?: string }
function seed(
  id: string,
  updated: number,
  fields: Pick<KnowledgeInput, 'layer' | 'title' | 'body'> & Partial<KnowledgeInput>,
  source: Source,
  problem?: string,
): Seed {
  const data = { ...blankKnowledge(fields.layer), ...fields }
  const stamp = hash(JSON.stringify([data, source, problem]))
  return {
    ...data,
    id,
    updated,
    version: 0,
    status: 'pending',
    reason: '',
    trace: { ...source, stamp },
    problem,
  }
}

export function knowledgeSources(u: UserData, now: number) {
  const author = authorOf(u)
  const entries: Seed[] = []
  for (const i of u.ideas || []) {
    const notes = [i.notes, i.angle, i.reason].filter(Boolean).join('\n\n') || i.title
    const reader = i.angle?.startsWith('根据读者原话') && i.reason?.includes('位读者')
    entries.push(
      seed(
        'idea:' + i.id,
        i.updated,
        {
          layer: 'material',
          title: i.title,
          topic: i.topic,
          body: notes,
          links: i.links,
          role: reader ? '读者提问' : '个人笔记',
        },
        {
          label: i.auto ? 'AI 选题' : reader ? '读者需求' : i.kind,
          idea: i.id,
          title: i.title,
          links: i.links,
          quote: notes,
        },
      ),
    )
  }
  const facts = new Set<string>()
  const claims = new Set<string>()
  for (const d of u.drafts) {
    if (d.status === '归档') continue
    if (d.publication && author && !same(d.publication.handle, author)) continue
    const { measure, claim, question } = writingDetails(d)
    const title = d.brief?.topic || d.derivation?.title || d.text.slice(0, 80)
    const topic = d.brief?.topic || ''
    const base = { draft: d.id, idea: d.brief?.ideaId }
    if (measure && !facts.has(d.group + '|' + measure) && !d.derivation) {
      facts.add(d.group + '|' + measure)
      entries.push(
        seed(
          'measure:' + d.id,
          d.updated,
          { layer: 'material', title, body: measure, role: '本人实测', topic },
          { ...base, label: '我的实测数据', quote: measure },
        ),
      )
    }
    const judgment = JSON.stringify([d.group, claim, question])
    if ((claim || question) && !claims.has(judgment) && !d.derivation) {
      claims.add(judgment)
      entries.push(
        seed(
          'draft:' + d.id,
          d.updated,
          { layer: 'insight', title, body: claim || '', topic, question },
          { ...base, label: claim ? '我的判断和限制' : '未回答的问题', quote: d.brief!.details! },
        ),
      )
    }
    if (d.selected && d.selected !== '已选用') {
      entries.push(
        seed(
          'pick:' + d.id,
          d.updated,
          { layer: 'voice', title, body: d.selected, topic },
          { ...base, label: '选用理由', quote: (d.selectedHistory?.text || d.text).slice(0, 500) },
        ),
      )
    }
    if ((d.review || d.citations?.length) && d.url && d.status === '已发布') {
      const goal = goalFor(d.brief?.goal)
      const post = get<Post>('post', d.url.split('/').at(-1)!)
      const { label, value: result } = goalReading(d, post, u.results, now)
      if (!d.review && result == null) continue
      const value = result == null ? '暂无可比读数' : label + ' ' + Number(result.toFixed(2))
      const quote = [d.brief?.experiment, d.review?.note, d.review?.lesson, value]
        .filter(Boolean)
        .join('\n')
      entries.push(
        seed(
          'review:' + d.id,
          d.review?.at || d.updated,
          {
            layer: 'review',
            title,
            topic,
            body: d.review?.lesson || d.review?.note || value,
            goal,
            links: [d.url],
            scope: '单篇观察，需继续验证',
          },
          { ...base, account: author, label: '发布复盘', quote },
        ),
      )
    }
  }
  if (u.creator?.usePosts !== false) {
    for (const { rule, samples, count } of editSuggestions(u.drafts)) {
      const updated = u.drafts.find((d) => d.id === samples[0].draft)!.updated
      entries.push(
        seed(
          'edit:' + hash(rule).slice(0, 20),
          updated,
          { layer: 'voice', title: rule, body: rule },
          { label: '重复改稿', account: author, quote: count + ' 组稿件中有相同改动', samples },
        ),
      )
    }
  }
  for (const trial of u.trials || []) {
    const decision = trial.decision
    if (!decision || !same(trial.author, author)) continue
    const ids = new Set([...decision.evidence.map((r) => r.id), ...Object.keys(trial.samples)])
    for (const d of u.drafts) if (d.brief?.trial === trial.id && d.url) ids.add(d.url.split('/').at(-1)!)
    const posts = [...ids].flatMap((id) => get<Post>('post', id) || [])
    const report = trialReport({ ...u, posts }, trial, now)
    const group = (arm: 'A' | 'B') =>
      arm +
      ' · ' +
      trial[arm] +
      ' · ' +
      report[arm].n +
      ' 篇 · ' +
      (report[arm].median == null ? '暂无中位数' : Number(report[arm].median!.toFixed(2)))
    const quote = [
      criteria[trial.metric],
      group('A'),
      group('B'),
      '结案时 ' + decision.verdict,
      '当前 ' + report.verdict,
      trial.factors,
      trial.note,
    ]
      .filter(Boolean)
      .join('\n')
    const problem = !decision.adopted
      ? '实验尚未纳入策略'
      : report.verdict !== '支持假设'
        ? '当前读数已不支持原结论，请复测'
        : undefined
    entries.push(
      seed(
        'trial:' + trial.id,
        trial.updated,
        {
          layer: 'review',
          title: trial.title,
          topic: '',
          goal: goalForTrial(trial.metric),
          body: decision.lesson || trial.title,
          scope: criteria[trial.metric],
          limits: trial.factors,
        },
        { label: '创作实验', trial: trial.id, account: author, quote },
        problem,
      ),
    )
  }
  return entries
}
