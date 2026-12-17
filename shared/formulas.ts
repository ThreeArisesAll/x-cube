import { promotional, aboveBaseline, examplesByAuthor } from './radar.ts'
import type { Post, FormulaCopy } from './types.ts'
import { trackedOriginal, inRange, multiple } from './analytics.ts'

const library = [
  [
    'h6d4yk',
    '断言对比逐条反证',
    '对比',
    '先给结论→列出差异→换算收益→反问收尾',
    '把对象放进一个具体场景，告诉读者你为什么改了主意。',
    '以前我选〔A〕，用它做了〔任务〕以后，我换成了〔B〕。\n1. 〔步骤〕从〔原成本〕降到〔新成本〕。\n2. 〔操作差异〕让我少做了〔重复工作〕。\n3. 但在〔例外情况〕，我还是选〔A〕。\n如果是你，你更看重哪一点？',
  ],
  [
    '13xvl3v',
    '自曝踩坑逐条拆解',
    '观点加论据',
    '晒出代价→回看原因→给出证据→说下次怎么做',
    '从最贵或最意外的一次失误讲起。',
    '做〔任务〕时，我在〔环节〕绕了远路。\n当时以为〔判断〕，结果〔后果〕。\n后来我对照了〔证据〕，才发现〔原因〕。\n下次我会先〔具体操作〕。',
  ],
  [
    'vdjsf4',
    '大胆断言算账论证',
    '观点加论据',
    '抛出判断→列出成本→逐笔计算→提问',
    '选一笔读者也能复算的账，把口径先讲明白。',
    '〔选择〕到底值不值？我按〔周期〕算了一次。\n每次需要〔时间〕，每周〔次数〕次，再加上〔隐藏成本〕。\n如果换成〔办法〕，能省〔差值〕。\n你的分界线是多少？',
  ],
  [
    'scene',
    '场景反转给模板',
    '提示词或模板',
    '描述场景→说出误区→展示改法→附模板',
    '还原用户第一次失败的情形。',
    '遇到〔场景〕，我原本会〔习惯操作〕。换成下面这段，〔问题〕就好处理了。\n〔模板正文〕\n记得把〔变量〕换成自己的。',
  ],
  [
    'review',
    '同题对比逐点评',
    '对比',
    '同题测试→结果并排→解释差异→适用人群',
    '用一致输入降低比较门槛。',
    '给〔对象A〕和〔对象B〕同一个任务。规则只有〔条件〕。\nA 的结果是〔结果〕。B 的结果是〔结果〕。\n需要〔目标〕时，我会选〔选择〕。',
  ],
  [
    'check',
    '一个动作解决一件事',
    '步骤教程',
    '给出结果→准备材料→执行步骤→验收',
    '先让读者看到最后能拿到什么。',
    '做出〔成品〕用到这几步。\n1. 准备〔材料〕。\n2. 完成〔动作〕。\n3. 用〔标准〕验收。\n如果遇到〔异常〕，先查〔位置〕。',
  ],
  [
    'show',
    '作品先行附参数',
    '作品展示',
    '展示结果→说明工具→补参数→留问题',
    '从作品最难做的一个细节切入。',
    '这段〔作品〕最难做的是〔细节〕。\n工具用的是〔工具〕，改了〔参数〕才稳定。\n还缺〔未解决问题〕，下一版我想试试〔办法〕。',
  ],
  [
    'list',
    '清单按成本排序',
    '清单',
    '明确受众→列出选项→标注成本→给出顺序',
    '在开头把清单的使用对象说清楚。',
    '准备开始〔目标〕的朋友，可以按这个顺序试。\n① 〔选项〕，成本〔数字〕。\n② 〔选项〕，适合〔人群〕。\n③ 〔选项〕，注意〔限制〕。',
  ],
  [
    'diary',
    '进展复盘带下一步',
    '进展汇报',
    '交代周期→公开变化→解释原因→预告计划',
    '说清楚跟上一次相比有哪些变化。',
    '这〔时间段〕，我在〔项目〕上做了〔变化〕。\n最有效的是〔做法〕，证据是〔事实〕。\n最没用的是〔尝试〕。下一步只验证〔目标〕。',
  ],
  [
    'story',
    '三句对话留反转',
    '故事',
    '提出请求→遇到意外→补充对话→结尾反转',
    '省掉背景，先说一句发生过的对话。',
    '我问〔对象〕：“〔问题〕？”\n对方说：“〔回答〕。”\n我以为〔猜测〕，追问了一句。\n结果〔意外的解释〕。',
  ],
  [
    'one',
    '一句判断配一个例子',
    '一句话',
    '直接判断→具体细节→收束',
    '写下一条可以被观察和检验的判断。',
    '〔观点〕。今天我在〔场景〕里看到的〔细节〕，让我更相信这一点。',
  ],
  [
    'ask',
    '直接提问引共鸣',
    '故事',
    '先提问→讲故事→给选择→请读者回答',
    '从读者很可能经历过的难题开始。',
    '你有没有遇过〔困境〕？\n我上次〔场景〕，一边是〔选项A〕，另一边是〔选项B〕。\n最后选了〔选择〕，因为〔理由〕。你会怎么选？',
  ],
]
type WritingShape = {
  id: string
  name: string
  structure: string
  flow: string
  opening: string
  template: string
  matches: Post[]
  live: boolean
}

function measuredShape(shape: WritingShape, at: number) {
  const { matches, ...meta } = shape
  const rows = matches.filter((p) => inRange(p, at, 7))
  const measured = rows.filter((p) => p.views != null && p.baseline)
  const winning = measured.filter(aboveBaseline)
  const previous = matches.filter((p) => !inRange(p, at, 7) && aboveBaseline(p)).length
  const examples = examplesByAuthor(
    winning
      .filter((p) => (p.views ?? 0) >= 1000)
      .sort((a, b) => {
        const preferred = (p: Post) => {
          const n = multiple(p, at, false)!
          return Number(n >= 3 && n <= 20)
        }
        return (
          preferred(b) - preferred(a) ||
          (b.bookmarks ?? 0) - (a.bookmarks ?? 0) ||
          (b.views ?? 0) - (a.views ?? 0)
        )
      }),
  )
  const delta = winning.length - previous
  const authors = new Set(winning.map((p) => p.handle.toLowerCase())).size
  const winners = winning.length
  return {
    ...meta,
    examples,
    authors,
    count: rows.length,
    delta,
    winners,
    measured: measured.length,
    win: measured.length ? Math.round((100 * winners) / measured.length) : null,
    score: Math.log1p(authors) * 3 + Math.log1p(winners) * 2 + delta / Math.max(1, winners + previous),
  }
}

// Live patterns depend on repeated observations from distinct authors. The writing
// examples below are starters only, never evidence for the strength of a pattern.
export function formulas(posts: Post[], at: number, copies: FormulaCopy[] = []) {
  const valid = posts.filter((p) => trackedOriginal(p) && !promotional(p) && inRange(p, at, 14))
  const groups = Object.groupBy(
    valid.filter((p) => p.opening && p.opening !== '未识别' && p.structure && p.structure !== '未识别'),
    (p) => [p.structure, p.opening, p.form].join('·'),
  )
  const live = Object.entries(groups)
    .flatMap(([key, list]) => {
      const [structure, hook, form] = key.split('·')
      const rows = list!.filter((p) => inRange(p, at, 7) && aboveBaseline(p))
      if (new Set(rows.map((p) => p.handle.toLowerCase())).size < 2) return []
      const endings = Object.entries(
        Object.groupBy(
          rows.filter((p) => p.closing && p.closing !== '未识别'),
          (p) => p.closing!,
        ),
      ).sort((a, b) => b[1]!.length - a[1]!.length)
      const end = endings[0]?.[0]
      const format =
        form === '图片'
          ? '附上对照图'
          : form === '视频'
            ? '放实际演示'
            : form === '长文'
              ? '分节举证'
              : '补充可验证的细节'
      const source = library.find((f) => f[2] === structure)
      const templates: Record<string, string> = {
        直接提问: '〔读者〕遇到〔具体场景〕，怎么做才有用？',
        具体成果开头: '做完〔具体任务〕，我得到〔可核对的结果〕。',
        故事或场景: '〔某个时间〕，〔具体的人〕碰到了〔具体问题〕。',
        直说要教什么: '这次讲清楚如何用〔方法〕完成〔目标〕。',
        直接抛观点: '我对〔问题〕的判断是〔观点〕，有一条关键证据。',
        展示作品: '这是用〔工具〕完成的〔作品〕，最难的是〔细节〕。',
      }
      const last = end && end !== '没有收尾' ? end : '交代适用边界'
      const body = source ? source[5].split('\n').slice(1, -1).join('\n') : ''
      const example = measuredShape(
        {
          id:
            'live-' +
            Array.from(key)
              .map((c) => c.codePointAt(0)!.toString(36))
              .join('-'),
          name: hook + ' · ' + structure + ' · ' + form,
          structure,
          live: true,
          flow: hook + '→' + structure + '→' + format + '→' + last,
          opening:
            '这一组用「' +
            hook +
            '」切入。可从「' +
            rows[0].text.replace(/\s+/g, ' ').slice(0, 46) +
            '」观察它如何引出下文。',
          template: [
            templates[hook] || '〔开头句〕',
            body || '〔关键步骤或证据〕',
            form === '纯文字' ? '〔可核实的细节〕' : '〔' + format + '〕',
            last === '提问' ? '你在〔具体场景〕会怎么选？' : '〔' + last + '〕',
          ].join('\n'),
          matches: list!,
        },
        at,
      )
      return example.examples.length ? [example] : []
    })
    .sort((a, b) => b.score - a.score || b.authors - a.authors || a.id.localeCompare(b.id))
    .slice(0, 12)
  const fixed = library.map(([id, name, structure, flow, opening, template]) =>
    measuredShape(
      {
        id,
        name,
        structure,
        flow,
        opening,
        template,
        live: false,
        matches: valid.filter((p) => p.structure === structure),
      },
      at,
    ),
  )
  return [...live, ...fixed].map((f) => {
    const copy = copies.find((c) => c.id === f.id && f.examples.some((p) => c.postIds.includes(p.id)))
    return copy
      ? {
          ...f,
          generatedAt: copy.at,
          name: copy.name,
          opening: copy.opening,
          template: copy.template,
          flow: copy.flow,
        }
      : { ...f, generatedAt: undefined }
  })
}

export function formulaUrl(f: ReturnType<typeof formulas>[number]) {
  return (
    '/studio?' +
    new URLSearchParams({
      structure: f.structure,
      formula: f.id,
      ...(f.examples.length ? { ref: f.examples[0].id } : {}),
      start: 'radar_formula',
    })
  )
}
