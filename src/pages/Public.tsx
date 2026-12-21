import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { A, request, fmt, notify, download, useTitle, t, relative } from '../core'
import { Button, Tag, Box, Next, Busy, Avatar, CopyButton } from '../components/ui'
import { Topbar } from '../components/Shell'
import { ArrowRight, Eye, Lock, Sparkles, Trophy, Download } from 'lucide-react'
import type { Post } from '../../shared/types'
import { catalog, toolUrl } from '../tools/catalog'
import './public.css'
export function Guest() {
  const [data, set] = useState<{ posts: Post[]; count: number; at: number }>()
  useEffect(() => {
    request<typeof data>('preview')
      .then(set)
      .catch((e) => notify(e.message))
  }, [])
  useTitle('X 创意工坊')
  return (
    <>
      <Topbar guest />
      <main className="public-wrap">
        <div className="public-hero">
          <section className="stack-lg">
            <div className="line">
              <img src="/mark.svg" width="30" height="30" alt="" />
              <b>{t('X创意工坊 · XWorkMind')}</b>
            </div>
            <h1>
              {t('今天在 X 上')}
              <br />
              {t('写什么？')}
            </h1>
            <p className="lg muted">{t('从热帖找灵感，补上你的实测，明天回来对照表现。')}</p>
            <div className="actions">
              <A to="/rankings" className="btn primary big">
                {t('看今日选题')} <ArrowRight />
              </A>
              <A to="/account" className="btn big">
                {t('打开本地工作区')}
              </A>
            </div>
            <p className="line muted small">
              <Lock size={14} />
              {t('不保存 X 登录凭证，不会代发帖、点赞、关注或私信。')}
            </p>
            <Next to="/mcp">{t('通过 AI 助手或命令行查看数据简报')}</Next>
          </section>
          <Box
            title={t('赛道里正在涨的帖子')}
            icon={Trophy}
            flat
            sub={'本地公开样本 · ' + (data?.count || 0) + ' 位作者'}
          >
            {data?.posts.length ? (
              data.posts.map((p, i) => (
                <a className="list-row stack-xs" key={p.id} href={p.url} target="_blank" rel="noreferrer">
                  <div className="line">
                    <Tag>{i + 1}</Tag>
                    <Avatar name={p.name} src={p.avatar} />
                    <b>{p.name}</b>
                    <small className="muted">{relative(p.at, data.at)}</small>
                  </div>
                  <p className="clamp">{p.text}</p>
                  <small className="muted">
                    {fmt(p.views)} {t('浏览 ·')} {fmt(p.bookmarks)} {t('收藏')}
                  </small>
                </a>
              ))
            ) : (
              <div className="empty">{t('打开本地工作区，导入你的第一批样本。')}</div>
            )}
          </Box>
        </div>
        <div className="stack">
          <h2 className="lg">{t('从选题到复盘')}</h2>
          <div className="cols-3">
            {(
              [
                ['找选题', '在榜单和范式雷达里找真实的同类主题。', '/rankings', Trophy],
                ['写自己的内容', '把实测、观点和边界放进三版草稿。', '/studio', Sparkles],
                ['对照表现', '回填帖子链接，跟踪同龄表现和每周变化。', '/account', Eye],
              ] as const
            ).map(([name, sub, to, I]) => (
              <A key={name} className="box box-pad stack-sm" to={to}>
                <I size={20} className="accent" />
                <h2>{name}</h2>
                <p className="muted">{sub}</p>
              </A>
            ))}
          </div>
          <h2 className="lg">{t('运营工具')}</h2>
          <div className="actions">
            {catalog.map(([id, title]) => (
              <A className="btn" key={id} to={toolUrl(id)}>
                {title}
              </A>
            ))}
          </div>
        </div>
        <PublicFooter />
      </main>
    </>
  )
}

export function PublicFooter() {
  return (
    <nav className="public-footer actions">
      {[
        ['关于', 'about'],
        ['方法论', 'methodology'],
        ['运营指南', 'guides'],
        ['更新日志', 'changelog'],
        ['广告合作', 'ads'],
        ['隐私说明', 'privacy'],
        ['使用说明', 'terms'],
      ].map(([n, p]) => (
        <A key={n} to={'/' + p}>
          {n}
        </A>
      ))}
    </nav>
  )
}
export function Shared() {
  const { id } = useParams(),
    [card, set] = useState<{ image: string; name: string; title: string; handle: string; code: string }>(),
    [error, fail] = useState('')
  useEffect(() => {
    request<typeof card>('share/' + encodeURIComponent(id || ''))
      .then(set)
      .catch((e) => fail(e.message))
  }, [id])
  useTitle(card?.title || '分享卡片')
  return (
    <>
      <Topbar guest />
      <main className="public-wrap" style={{ maxWidth: 720 }}>
        {card ? (
          <div className="stack-lg">
            <h1>{card.title}</h1>
            <p>
              {card.name} · @{card.handle}
            </p>
            <img src={card.image} alt={card.title} style={{ maxHeight: '70vh', objectFit: 'contain' }} />
            <div className="actions">
              <Button onClick={() => download(card.image, card.title + '.png')}>
                <Download />
                {t('下载')}
              </Button>
              <CopyButton value={location.href} label={t('复制卡片链接')} />
              <a className="btn primary" href={'/i/' + card.code}>
                {t('制作我的卡片')}
              </a>
            </div>
          </div>
        ) : (
          error || <Busy />
        )}
      </main>
    </>
  )
}
export function InviteNote({ code }: { code: string }) {
  const [msg, set] = useState('正在核对邀请链接…')
  useEffect(() => {
    request<{ name: string; group?: { name: string } }>('invitation/' + encodeURIComponent(code))
      .then((r) =>
        set(
          r.group
            ? r.name + ' 邀请你加入「' + r.group.name + '」。选择账号后即可加入。'
            : r.name + ' 邀请你打开创意工坊。新工作区接入公开数据后双方各得 20 点。',
        ),
      )
      .catch((e) => set(e.message))
  }, [code])
  return <div className="inset">{msg}</div>
}
