import { coverageByPillar } from '../../shared/ideas'
import { useState } from 'react'
import { BookOpen, Fingerprint, UserRound } from 'lucide-react'
import { A, t, useApp, clock, useJob, request } from '../core'
import { Box, Button, Tag } from '../components/ui'
import { authorOf, emptyCreator, ownExamples } from '../../shared/creator'
import { Habits } from './Habits'

const fields = [
  ['positioning', '账号定位', '擅长什么，能给读者带来什么'],
  ['audience', '目标读者', '他们正在做什么，遇到了什么困难'],
  ['pillars', '长期选题', '每行一个关键词，可写计划占比，如 开源工具 40%'],
  ['tone', '说话方式', '比如先讲结果，用短句，保留原始数字'],
  ['rules', '写作偏好', '偏好的开头、常用术语、结尾和论证方式'],
  ['avoid', '禁用表达', '用逗号或换行分开，发前检查会逐个标记'],
] as const
export function CreatorPage() {
  const { w, toast, reload } = useApp()
  const [form, set] = useState(w.creator || emptyCreator)
  const { busy, run, error } = useJob()
  const sample = ownExamples(w.posts, authorOf(w), { ...form, usePosts: true })
  const directions = coverageByPillar(
    form.pillars,
    w.posts.filter((p) => p.handle.toLowerCase() === authorOf(w).toLowerCase()),
    w.dataAt,
  )
  const [query, search] = useState('')
  const filtered = sample
    .filter((p) => form.examples.includes(p.id) || p.text.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 30)
  const save = (learn = false) =>
    run(async () => {
      const { result } = await request<{ result: typeof form }>('action/creator', { ...form, learn })
      set(result)
      await reload()
      toast(learn ? '已重新提炼，并保留你的规则' : '已保存创作者档案')
    })
  return (
    <div className="studio-grid creator-layout">
      <div className="stack-lg">
        <Box
          title="写作偏好"
          icon={UserRound}
          sub="手填偏好优先于提炼的文风。"
          extra={form.version > 0 && <Tag>v{form.version}</Tag>}
        >
          <div className="stack">
            {w.me.browserOnly && (
              <label className="field">
                {t('关联公开账号（选填）')}
                <input
                  value={form.publicHandle}
                  placeholder="@username"
                  maxLength={300}
                  onChange={(e) => set({ ...form, publicHandle: e.target.value })}
                />
                <small className="muted">
                  {t(
                    '保存后按该作者推荐、核对链接和复盘。只使用本机已有数据，不登录、不合并其他工作区。更换账号将清除旧的文风样本。',
                  )}
                </small>
              </label>
            )}
            <div className="creator-fields">
              {fields.map(([key, label, example]) => (
                <label className="field" key={key}>
                  {t(label)}
                  <textarea
                    className="short-copy"
                    placeholder={t(example)}
                    maxLength={1500}
                    rows={2}
                    value={form[key]}
                    onChange={(e) => set({ ...form, [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <div className="actions">
              <Button tone="primary" busy={busy} onClick={() => save()}>
                保存档案
              </Button>
            </div>
            <small className="muted">
              {t(
                '本地提炼不消耗模型额度。主动请求 AI 写作、改语气或写评论时，会同时使用档案中的写作要求。',
              )}
            </small>
            {error && <span className="bad">{error}</span>}
          </div>
        </Box>
        <Habits
          value={form.habits || []}
          change={(habits) => set({ ...form, habits })}
          save={() => save()}
          saving={busy}
        />
      </div>
      <div className="stack-lg">
        <Box title="从作品和改稿中学习" icon={Fingerprint} sub="仅分析自己的原创和修改记录。">
          <div className="stack-sm">
            <label className="line">
              <input
                type="checkbox"
                checked={form.usePosts}
                onChange={(e) => set({ ...form, usePosts: e.target.checked })}
              />
              {t('用本人的原创样本和提炼结果辅助写作')}
            </label>
            {form.usePosts && form.learned ? (
              <>
                <div className="pre inset">{form.learned.summary}</div>
                <small>
                  {clock(form.learned.at)} · {form.learned.count} {t('条原创')}
                </small>
              </>
            ) : (
              <p className="muted">
                {t(
                  form.usePosts
                    ? '保存并提炼后可查看常用开头、结构和反复出现的改稿习惯。'
                    : '保存后将清空样本选择和提炼结果，保留手填偏好。',
                )}
              </p>
            )}
            <div className="actions">
              <Button disabled={!form.usePosts} busy={busy} onClick={() => save(true)}>
                保存并提炼
              </Button>
            </div>
            {error && <span className="bad">{error}</span>}
          </div>
        </Box>
        {!!directions.length && (
          <Box title="选题分布" sub="近 30 天本人原创与引用，可同时命中多个关键词。">
            <div className="stack-sm">
              {directions.map((row, i) => (
                <div key={i} className="stack-xs">
                  <div className="between">
                    <b>{row.name}</b>
                    <small className="muted">
                      {row.count} / {row.total} ·{' '}
                      {row.actual == null ? '—' : Math.round(row.actual * 100) + '%'}{' '}
                      {row.target != null && ' / ' + t('计划') + ' ' + row.target + '%'}
                    </small>
                  </div>
                  <div className="pillar-bar">
                    <span style={{ width: (row.actual || 0) * 100 + '%' }} />
                    {row.target != null && <i style={{ left: row.target + '%' }} />}
                  </div>
                </div>
              ))}
            </div>
          </Box>
        )}
        {form.usePosts && (
          <Box
            title="代表作品"
            icon={BookOpen}
            extra={<Tag>{form.examples.length} / 6</Tag>}
            sub="优先使用所选作品，空位按收藏和曝光补足。摘要、引用和他人作品不参与。"
          >
            <div className="stack-sm">
              {sample.length ? (
                <>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    placeholder={t('搜索本人原创')}
                  />
                  <div className="voice-samples stack-sm">
                    {filtered.map((p) => (
                      <label className="line start" key={p.id}>
                        <input
                          type="checkbox"
                          checked={form.examples.includes(p.id)}
                          disabled={!form.examples.includes(p.id) && form.examples.length >= 6}
                          onChange={(e) =>
                            set({
                              ...form,
                              examples: e.target.checked
                                ? [...form.examples, p.id]
                                : form.examples.filter((id) => id !== p.id),
                            })
                          }
                        />
                        <span className="grow">
                          <span className="clamp">{p.text}</span>
                          <small className="muted">
                            {clock(p.at)} · {p.bookmarks ?? '—'} {t('收藏')}
                          </small>
                        </span>
                      </label>
                    ))}
                    {!filtered.length && <span className="muted">{t('没有匹配的作品')}</span>}
                  </div>
                  <div>
                    <Button busy={busy} onClick={() => save()}>
                      保存所选样本
                    </Button>
                  </div>
                </>
              ) : (
                <p className="muted">
                  {t('暂无可用的原创作品。可先关联账号并导入帖子。')}{' '}
                  <A to="/settings#data" className="link">
                    导入数据
                  </A>
                </p>
              )}
            </div>
          </Box>
        )}
      </div>
    </div>
  )
}
