import { readScenes } from '../../shared/formats'
import { t } from '../core'
import { useEffect, useState } from 'react'
import { Film, Play, Download, Image, Sparkles, Clock } from 'lucide-react'
import { A, useApp, useLocal, request, useJob, dateKey, clock, notify } from '../core'
import { Box, Button, Tag, Meter, Fold, Segments } from '../components/ui'
import { ToolIntro, ToolFooter } from './Tools'
import { Controls } from './Writing'
import type { VideoInfo } from '../../shared/types'
const examples = [
  '一杯奶茶从小程序下单，到门店接单、制作、骑手配送，中间可能缺料退款、骑手超时。',
  '一个代码改动从提交到上线，怎样通过代码评审、自动化测试和分批发布？测试不通过时退回修复。',
  '博主接一单品牌合作，从需求沟通、报价签约、撰写文案、素材确认到发布复盘。',
]
const manualExample =
  '在线点单｜选口味，确认门店，提交订单，支付成功\n门店制作｜核对库存，缺货先退款，制作饮品，封口打包\n骑手配送｜接单取餐，配送途中，送达核验，完成订单'
export default function Video({ id }: { id: string }) {
  const { w, reload } = useApp(),
    [items, set] = useState<VideoInfo[]>(w.videos),
    [text, edit] = useLocal('clip.' + w.me.id, ''),
    [lines, change] = useState(manualExample)
  const [mode, choose] = useState('ai'),
    [ratio, size] = useState('3:4 竖版')
  const { run, error, busy } = useJob(),
    pending = items.some((v) => ['rendering', 'queued'].includes(v.state))
  async function refresh() {
    const rows = await request<VideoInfo[]>('videos')
    set(rows)
    if (pending && !rows.some((v) => v.state === 'rendering' || v.state === 'queued')) await reload()
  }
  useEffect(() => {
    if (!pending) return
    const interval = setInterval(() => refresh().catch((e) => notify(e.message)), 3500)
    return () => clearInterval(interval)
  }, [pending])
  function submit() {
    run(async () => {
      const scenes = mode === 'manual' ? readScenes(lines) : undefined
      await request('videos', {
        text: text.trim() || scenes?.[0]?.title,
        ratio: ratio.split(' ')[0],
        scenes,
      })
      await refresh()
      notify('已加入本机生成队列')
    })
  }
  return (
    <>
      <ToolIntro
        id={id}
        title={t('一句话，做一部会动的状态图短片')}
        sub={t(
          '写下你想讲清楚的事，拆成几张蜡笔海报。卡片一格格亮起，箭头跟着出现。成片可在线预览、下载 MP4 和每章海报。',
        )}
        category={t('格物 · 蜡笔状态图 · 无声短片')}
      />
      <div className="cols-2 start">
        <Box title={t('你想讲清楚什么？')} icon={Film}>
          <div className="stack">
            <Segments value={mode} items={{ ai: 'AI 拆分流程', manual: '手写章节' }} onChange={choose} />
            <textarea
              maxLength={600}
              rows={6}
              placeholder={t(
                '例：一杯奶茶从小程序下单，到门店接单、做茶、骑手配送，中间可能缺料退款、骑手超时……',
              )}
              value={text}
              onChange={(e) => edit(e.target.value)}
            />
            <div className="actions small">
              <b>{t('试试')}</b>
              {examples.map((example, i) => (
                <button className="link" onClick={() => edit(example)} key={i}>
                  {['一杯奶茶从小程序下单', '一个代码改动从提交到上线', '博主接一单品牌合作'][i]}
                </button>
              ))}
              <span className="subtle">{text.length} / 600</span>
            </div>
            {mode === 'manual' && (
              <label className="field">
                {t('每行一章，标题和步骤之间用「｜」分隔，步骤用逗号分隔')}
                <textarea value={lines} maxLength={1400} onChange={(e) => change(e.target.value)} />
              </label>
            )}
            <Controls label={t('时长')} choices={['约 1 分钟']} value="约 1 分钟" choose={() => {}} />
            <Controls
              label={t('比例')}
              choices={['3:4 竖版', '9:16 全屏', '1:1 方形']}
              value={ratio}
              choose={size}
            />
            <ul className="small muted">
              <li>{t('无声版（没有配音），本机绘制并用 FFmpeg 编码')}</li>
              <li>
                {mode === 'ai'
                  ? t('脚本由 SuperGrok 按文字说明编写，使用订阅内额度。')
                  : t('按你写的步骤绘制，不调用 AI。')}
              </li>
              <li>{t('排队时可离开本页，未关联短片保留 24 小时，已关联短片随稿保留。')}</li>
            </ul>
            <Button
              size="big"
              tone="primary"
              busy={busy}
              disabled={pending || !w.providers.video || (mode === 'ai' && !text.trim())}
              onClick={submit}
            >
              <Sparkles />
              {pending ? t('正在生成…') : w.providers.video ? '生成短片' : '未安装 FFmpeg'}
            </Button>
            {error && <span className="bad">{error}</span>}
          </div>
        </Box>
        <Box title={t('成片画面示例')} extra={<Tag>3:4 · 1:00</Tag>} icon={Play}>
          <video
            className="full"
            style={{ maxHeight: 580, background: '#fff8e9', borderRadius: 6 }}
            controls
            playsInline
            preload="metadata"
            poster="/samples/chapter.png"
            src="/samples/demo.mp4"
          />
        </Box>
      </div>
      <div className="stack-lg" style={{ marginTop: 24 }}>
        <Box
          icon={Clock}
          title={t('短片与已关联视频')}
          extra={
            <button className="small link" onClick={refresh}>
              {t('刷新')}
            </button>
          }
        >
          {!items.length ? (
            <div className="empty">{t('还没有生成过短片。')}</div>
          ) : (
            items.map((v) => {
              const base = '/api/videos/' + v.id + '/'
              return (
                <article className="list-row stack" key={v.id}>
                  <div className="between">
                    <h2>{v.title}</h2>
                    <div className="line">
                      <span className="muted">
                        {v.ratio} · {dateKey(v.at)} {clock(v.at)}
                      </span>
                      <Tag tone={v.state === 'failed' ? 'bad' : v.state === 'done' ? 'good' : ''}>
                        {
                          {
                            queued: '排队中',
                            rendering: '正在生成 ' + v.progress + '%',
                            done: '已完成',
                            failed: '生成失败',
                          }[v.state]
                        }
                      </Tag>
                    </div>
                  </div>
                  {v.state === 'done' ? (
                    <div className="cols-2">
                      <video
                        controls
                        playsInline
                        className="full"
                        style={{ maxHeight: 470 }}
                        preload="metadata"
                        src={base + 'video.mp4'}
                      />
                      <div className="stack">
                        <a className="btn primary" download href={base + 'video.mp4?download=1'}>
                          <Download />
                          {t('下载 MP4')}
                        </a>
                        {w.drafts.some((d) => d.parts?.some((p) => p.video === v.id)) ? (
                          w.drafts
                            .filter((d) => d.parts?.some((p) => p.video === v.id))
                            .map((d) => (
                              <A key={d.id} className="link small" to={'/drafts?draft=' + d.id}>
                                {t('已关联')} · {d.text.slice(0, 36)} ↗
                              </A>
                            ))
                        ) : (
                          <Button
                            tone="danger"
                            size="sm"
                            onClick={() =>
                              window.confirm(t('删除这条未关联的视频？')) &&
                              run(async () => {
                                await request('videos/remove', { id: v.id })
                                await refresh()
                                await reload()
                              })
                            }
                          >
                            删除视频
                          </Button>
                        )}
                        {v.chapters.map((title, i) => (
                          <a key={i} download className="btn" href={base + (i + 1) + '.png?download=1'}>
                            <Image />
                            {t('第')} {i + 1} {t('章 ·')} {title}
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : v.state === 'failed' ? (
                    <p className="bad">{v.error}</p>
                  ) : (
                    <>
                      <Meter value={v.progress} />
                      <small className="muted">
                        {v.chapters.length ? v.chapters.join(' → ') : t('正在准备剧本…')}
                      </small>
                    </>
                  )}
                </article>
              )
            })
          )}
        </Box>
        <Fold title={t('制作说明')}>
          {t(
            '每章由几个离散状态组成，按顺序出现。支持正常流程、分支说明和异常处理，适合在 X 上配合正文说明一项服务或系统的运转方式。',
          )}
        </Fold>
      </div>
      <ToolFooter />
    </>
  )
}
