import { useState } from 'react'
import { ArrowRight, Clock3, Library, NotebookPen, Paperclip, Pencil, PenLine, Plus } from 'lucide-react'
import { A, t, message, useApp, useQuery, relative } from '../core'
import { Button, Header, Segments, Tag } from '../components/ui'
import { goalFor } from '../../shared/creator'
import type { Idea } from '../../shared/ideas'
import { ideaChannels } from '../../shared/autoIdeas'
import { IdeaForm } from './IdeaForm'
import { imageUrl } from './MediaShelf'
import { AutoIdeas } from './AutoIdeas'
import { IdeaDetails, ideaLink } from './IdeaDetails'

function Cover({ item, show }: { item: Idea; show: () => void }) {
  const [failed, fail] = useState(false)
  const quote = [item.notes, item.reason, item.auto?.reader, item.angle, item.topic].find(
    (v) => v && v !== item.title,
  )
  if (!quote && (!item.images.length || failed)) return null
  return (
    <button className="idea-cover" onClick={show} aria-label={t('查看依据') + ' · ' + item.title}>
      {item.images.length && !failed ? (
        <img
          className="photo"
          src={imageUrl(item.images[0])}
          loading="lazy"
          alt={item.title}
          onError={() => fail(true)}
        />
      ) : (
        <span className="quote-sample">
          <NotebookPen size={19} />
          <span className="clamp">{quote}</span>
        </span>
      )}
    </button>
  )
}

export function IdeaLibrary() {
  const { w } = useApp()
  const [q, patch] = useQuery()
  const p = w.posts.find((p) => p.id === q.get('ref'))
  const [initial, open] = useState<Partial<Idea> | null>(
    p ? { title: p.text.slice(0, 80), topic: p.topic || p.analysis?.subject || '', links: [p.url] } : null,
  )
  const [search, set] = useState('')
  const [kind, filter] = useState(q.get('kind') === 'materials' ? '素材' : '全部')
  const [sort, order] = useState('最近编辑')
  const goal = goalFor(q.get('goal') || w.prefs.goal)
  const batch = q.get('batch')
  const [detail, show] = useState<Idea>()
  const item = detail || w.ideas?.find((i) => i.id === q.get('item'))
  function close() {
    show(undefined)
    if (q.has('item')) patch({ item: null }, true)
  }
  const rows = (w.ideas || [])
    .filter(
      (i) =>
        (!batch || i.auto?.run === batch) &&
        (kind === '全部' || kind === i.kind || (kind === 'AI 选题' && !!i.auto)) &&
        [i.title, i.angle, i.topic, i.notes, i.links.join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (sort === 'AI 评分'
          ? (b.auto?.score || 0) - (a.auto?.score || 0)
          : sort === '优先级'
            ? '高中低'.indexOf(a.priority) - '高中低'.indexOf(b.priority)
            : sort === '计划时间'
              ? (a.due ?? Infinity) - (b.due ?? Infinity)
              : 0) || b.updated - a.updated,
    )

  return (
    <div className="idea-page">
      <Header
        title="选题与素材"
        side={
          <>
            <a className="btn" href="#auto" aria-label={t('每日 AI 选题')}>
              <Clock3 />
              <span>{t('每日 AI 选题')}</span>
            </a>
            <Button onClick={() => open({ kind: '素材' })} aria-label={t('添加素材')}>
              <Paperclip />
              <span>{t('添加素材')}</span>
            </Button>
            <Button tone="primary" onClick={() => open({ goal })} aria-label={t('新建选题')}>
              <Plus />
              <span>{t('新建选题')}</span>
            </Button>
          </>
        }
      />
      <section id="library" className="idea-collection porcelain paper-body">
        <div className="between">
          {batch ? (
            <div className="line wrap">
              <Tag>
                {t('本批 AI 选题')} · {rows.length}
              </Tag>
              <A className="link small" to="/studio?tab=ideas#library">
                查看全部选题
              </A>
            </div>
          ) : (
            <Segments
              items={{ 全部: '全部', 选题: '选题', 素材: '素材', 'AI 选题': 'AI 选题' }}
              value={kind}
              onChange={filter}
            />
          )}
          <div className="line studio-search">
            <input
              type="search"
              aria-label={t('搜索选题、笔记或来源')}
              value={search}
              onChange={(e) => set(e.target.value)}
              placeholder={t('搜索选题、笔记或来源')}
            />
            <select aria-label={t('排序')} value={sort} onChange={(e) => order(e.target.value)}>
              {['优先级', 'AI 评分', '最近编辑', '计划时间'].map((v) => (
                <option value={v} key={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="between">
          <h2>
            {t('创作库')} <small className="muted">{message('{0} 条', rows.length)}</small>
          </h2>
          <div className="actions">
            <A className="link line" to={'/studio?tab=today&goal=' + goal}>
              {t('今日选题')}
              <ArrowRight size={16} />
            </A>
            <A className="link line" to="/studio?tab=knowledge">
              {t('个人知识库')}
              <ArrowRight size={16} />
            </A>
          </div>
        </div>
        {!rows.length && (
          <div className="empty">
            <Library />
            <b>{t(!w.ideas?.length ? '还没有选题和素材' : '暂无匹配的选题或素材。')}</b>
            {!w.ideas?.length ? (
              <Button tone="primary" onClick={() => open({ kind: '素材' })}>
                添加素材
              </Button>
            ) : (
              <Button
                onClick={() => {
                  set('')
                  filter('全部')
                  patch({ batch: null, kind: null })
                }}
              >
                清除筛选
              </Button>
            )}
          </div>
        )}
        <div className="idea-grid">
          {rows.map((i) => (
            <article className="idea-item" key={i.id}>
              <Cover item={i} show={() => show(i)} />
              <div className="meta line muted">
                <Tag>{t(i.kind)}</Tag>
                <span className="ellipsis">
                  {i.auto
                    ? [...new Set(i.auto.origins.map((o) => t(ideaChannels[o.kind])))].join(' · ')
                    : i.topic && i.topic !== i.title
                      ? i.topic
                      : i.kind === '选题'
                        ? t(i.stage)
                        : relative(i.updated)}
                </span>
                {i.auto ? (
                  <span className="accent">
                    AI · {i.auto.score} {t('分')}
                  </span>
                ) : i.due ? (
                  <span>{new Date(i.due).toLocaleDateString()}</span>
                ) : (
                  i.priority === '高' && <span className="warn">{t('高优先级')}</span>
                )}
              </div>
              <button className="idea-title" onClick={() => show(i)}>
                {i.title}
              </button>
              {i.angle && i.angle !== i.title && (i.images.length || i.notes || i.reason) && (
                <p className="clamp muted">{i.angle}</p>
              )}
              <div className="actions">
                <A className="btn light sm" to={ideaLink(i)}>
                  <PenLine />
                  {t('带入起草')}
                </A>
                <Button size="sm" tone="ghost" onClick={() => show(i)}>
                  {t(i.kind === '素材' ? '查看素材' : '查看依据')}
                </Button>
                <button className="icon" aria-label={t('编辑') + ' · ' + i.title} onClick={() => open(i)}>
                  <Pencil size={17} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <div id="auto" className="mt">
        <AutoIdeas />
      </div>
      {item && (
        <IdeaDetails
          item={item}
          close={close}
          edit={(i) => {
            close()
            open(i)
          }}
        />
      )}
      {initial && (
        <IdeaForm
          initial={initial}
          close={() => {
            open(null)
            if (q.has('ref')) patch({ ref: null }, true)
          }}
        />
      )}
    </div>
  )
}
