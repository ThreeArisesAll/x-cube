import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { BookMarked, ChevronRight, Compass, Plus, BookmarkPlus } from 'lucide-react'
import { A, t, fmt, relative, useApp, useQuery, clock } from '../core'
import { Select, Box, Button, Segments, Tag, SearchField } from '../components/ui'
import { goals, goalFor } from '../../shared/creator'
import type { Idea, Suggestion } from '../../shared/ideas'
import { dateKey, HOUR } from '../../shared/types'
import { IdeaForm } from './IdeaForm'
import { Images } from './MediaShelf'
import { ExtractIdeas, EvidenceNote } from './ExtractIdeas'

export function IdeaLibrary() {
  const { w } = useApp()
  const [q, patch] = useQuery()
  const p = w.posts.find((p) => p.id === q.get('ref'))
  const [initial, open] = useState<Partial<Idea> | null>(
    p ? { title: p.text.slice(0, 80), topic: p.topic || p.analysis?.subject || '', links: [p.url] } : null,
  )
  const [search, set] = useState('')
  const term = search.trim().toLowerCase()
  const [kind, filter] = useState('全部')
  const [sort, order] = useState('优先级')
  const [material, extract] = useState<Idea>()
  const { hash } = useLocation()
  useEffect(() => {
    if (hash.startsWith('#material-')) {
      filter('全部')
      set('')
    }
  }, [hash])
  const goal = goalFor(q.get('goal') || w.prefs.goal)
  const suggestions = w.suggestions || []
  const rows = (w.ideas || [])
    .filter(
      (i) =>
        (kind === '全部' || kind === i.kind) &&
        (!term ||
          [i.title, i.angle, i.topic, i.notes, i.evidence?.quote, i.evidence?.title, i.links.join(' ')]
            .join(' ')
            .toLowerCase()
            .includes(term)),
    )
    .sort(
      (a, b) =>
        (sort === '优先级'
          ? '高中低'.indexOf(a.priority) - '高中低'.indexOf(b.priority)
          : sort === '计划时间'
            ? (a.due ?? Infinity) - (b.due ?? Infinity)
            : 0) || b.updated - a.updated,
    )
  function candidate(s: Suggestion) {
    const m = w.ideas?.find((i) => i.id === s.materialId)
    open({
      title: s.topic,
      topic: s.topic,
      angle: s.angle,
      reason: s.reasons.join('。'),
      notes: m?.notes || '',
      images: m?.images || [],
      links: [...new Set([...s.sources.map((p) => p.url), ...(m?.links || [])])].slice(0, 12),
      goal,
      stage: '待研究',
    })
  }
  return (
    <>
      <div className="between glass taskbar">
        <a href="#library" className="link">
          {t('查看创作库')} · {w.ideas?.length || 0} ↓
        </a>
        <div className="actions">
          <Button size="sm" onClick={() => open({ kind: '素材' })}>
            添加素材
          </Button>
          <Button size="sm" tone="primary" onClick={() => open({ goal })}>
            <Plus />
            {t('新建选题')}
          </Button>
        </div>
      </div>
      <Box
        title="今日选题"
        icon={Compass}
        sub={t('数据截至') + ' ' + dateKey(w.dataAt) + ' ' + clock(w.dataAt) + ' · ' + t('北京时间')}
        extra={
          <Segments
            label={t('创作目标')}
            items={goals}
            value={goal}
            onChange={(value) => patch({ goal: value, ref: null })}
          />
        }
      >
        <div className="stack">
          {Date.now() - w.dataAt > 3 * HOUR && (
            <div className="warn">
              {t('最近数据已超过 3 小时，以下是历史时点的推荐。')}{' '}
              <A className="link" to="/settings#collection">
                检查采集
              </A>
            </div>
          )}
          {suggestions.length ? (
            <>
              <div className="idea-deck">
                {suggestions.map((s, i) => (
                  <article key={s.topic} className="idea-entry stack-sm">
                    <div className="between">
                      <span className="line">
                        <b className="idea-index">{String(i + 1).padStart(2, '0')}</b>
                        <h3>{s.topic}</h3>
                      </span>
                      <Tag tone="good">
                        {s.score} {t('分')}
                      </Tag>
                    </div>
                    <p>{s.angle}</p>
                    {s.signal ? (
                      <small className="muted">
                        {t('参考帖中的问题')} · {s.signal}
                      </small>
                    ) : (
                      s.highlight && (
                        <a
                          className="pitch-evidence small clamp"
                          href={s.sources[0].url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          @{s.sources[0].handle} · {s.highlight}
                        </a>
                      )
                    )}
                    <div className="line wrap small muted">
                      {s.rising && <Tag tone="good">升温</Tag>}
                      {s.authors} {t('位作者')} · {s.count} {t('条帖子')} · {relative(s.latest, w.dataAt)}
                    </div>
                    {s.reasons.length > 0 && <p className="small">{s.reasons.join(' · ')}</p>}
                    <div className="muted small">
                      {t('准备成本')} · {t(s.cost)} · {t(s.need)}
                    </div>
                    <details className="small">
                      <summary className="accent">
                        {t('查看参考与依据')} ({s.sources.length})
                      </summary>
                      <div className="stack-sm mt">
                        {s.sources.map((row) => (
                          <div key={row.id} className="stack-xs">
                            <A className="link" to={'/insight/' + row.id}>
                              @{row.handle} · {fmt(row.views)} {t('曝光')} · {fmt(row.bookmarks)}{' '}
                              {t('收藏')} · {fmt(row.replies)} {t('回复')}
                            </A>
                            <p className="clamp">{row.text}</p>
                            <a className="link" href={row.url} target="_blank" rel="noreferrer">
                              {t('看原帖')} ↗
                            </a>
                          </div>
                        ))}
                      </div>
                    </details>
                    <div className="actions">
                      <Button size="sm" onClick={() => candidate(s)}>
                        <BookmarkPlus />
                        {t('存为选题')}
                      </Button>
                      <A
                        className="link"
                        to={
                          '/studio?topic=' + encodeURIComponent(s.topic) + '&goal=' + goal + '&start=pick'
                        }
                        state={{ pick: s }}
                      >
                        {t('直接起草')}
                        <ChevronRight size={15} />
                      </A>
                    </div>
                  </article>
                ))}
              </div>
              <details className="small muted">
                <summary>{t('推荐依据和局限')}</summary>
                <p className="mt">
                  {t(
                    '仅使用本地最近 24 小时至少两位作者参与的话题，与前 24 小时对比。跳过已存选题和已用参考。匹配 25 分，趋势 15 分，目标互动 12 分，时效、稀缺度、本人历史各 10 分，角度空间 8 分，已有素材及计划缺口 10 分。缺少成熟样本时，历史项取中性值。咨询只识别提问线索，不推断实际转化。',
                  )}
                </p>
              </details>
            </>
          ) : (
            <p className="muted">
              {t('暂无两位以上作者参与的新话题。')}{' '}
              <A className="link" to="/settings#data">
                导入数据
              </A>
            </p>
          )}
        </div>
      </Box>
      <Box title="创作库" id="library" icon={BookMarked}>
        <div className="stack">
          {!w.ideas?.length ? (
            <div className="stack-xs">
              <b>{t('还没有选题或素材')}</b>
              <p className="muted">{t('把采访、笔记或读者的问题放在手边。')}</p>
            </div>
          ) : (
            <div className="between">
              <Segments
                label={t('创作库')}
                items={{ 全部: '全部', 选题: '选题', 素材: '素材' }}
                value={kind}
                onChange={filter}
              />
              <div className="line studio-search">
                <SearchField
                  label="搜索选题、笔记或来源"
                  value={search}
                  onChange={(e) => set(e.target.value)}
                />
                <Select aria-label={t('排序')} value={sort} onChange={(e) => order(e.target.value)}>
                  {['优先级', '最近编辑', '计划时间'].map((v) => (
                    <option value={v} key={v}>
                      {t(v)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )}
          {!!w.ideas?.length && !rows.length && (
            <div className="between">
              <p role="status" className="muted">
                {t('暂无匹配的选题或素材。')}
              </p>
              <Button
                size="sm"
                onClick={() => {
                  set('')
                  filter('全部')
                }}
              >
                清除筛选
              </Button>
            </div>
          )}
          <div className="library-list">
            {rows.map((i) => (
              <div className="library-item" key={i.id} id={'material-' + i.id}>
                <div className="stack-xs">
                  <div className="line wrap">
                    <Tag tone={i.kind === '素材' ? 'warn' : ''}>{i.kind}</Tag>
                    {i.kind === '选题' && (
                      <>
                        <Tag>{i.stage}</Tag>
                        <span className="small">{t(i.priority + '优先级')}</span>
                      </>
                    )}
                    {i.due && <small>{new Date(i.due).toLocaleString()}</small>}
                  </div>
                  <b>{i.title}</b>
                  {i.angle && <p>{i.angle}</p>}
                  <EvidenceNote idea={i} />
                  {i.notes && i.notes !== i.evidence?.quote && <p className="clamp muted">{i.notes}</p>}
                  <Images ids={i.images} />
                  {!!i.links.length && (
                    <div className="line wrap">
                      {i.links.map((s, n) => (
                        <a href={s} key={s} target="_blank" rel="noreferrer" className="link small">
                          {t('来源')} {n + 1} ↗
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                <div className="actions">
                  <Button size="sm" onClick={() => open(i)}>
                    编辑
                  </Button>
                  {i.kind === '素材' && i.notes && (
                    <Button size="sm" onClick={() => extract(i)}>
                      提炼选题
                    </Button>
                  )}
                  <A className="btn light sm" to={'/studio?idea=' + i.id}>
                    带入起草
                  </A>
                  {w.drafts.some((d) => d.brief?.ideaId === i.id) && (
                    <A className="link" to={'/drafts?idea=' + i.id}>
                      查看关联草稿
                    </A>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Box>
      {material && <ExtractIdeas material={material} close={() => extract(undefined)} />}
      {initial && (
        <IdeaForm
          initial={initial}
          extract={extract}
          close={() => {
            open(null)
            if (q.has('ref')) patch({ ref: null }, true)
          }}
        />
      )}
    </>
  )
}
