import { useState, useEffect } from 'react'
import {
  Images,
  Gamepad2,
  Globe,
  Video,
  Sparkles,
  Heart,
  Search,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from 'lucide-react'
import { useApp, useLocal, useTitle, t, notify } from '../core'
import type { PromptItem } from '../../shared/types'
import { Modal, Button, CopyButton } from '../components/ui'
import { photos } from '../tools/photos'
import './prompts.css'
const categories = [
  ['图片', Images],
  ['视频', Video],
  ['游戏', Gamepad2],
  ['网站', Globe],
  ['其他作品', Sparkles],
] as const
const styles = [
  [
    '不对称放大海报',
    '识别最有记忆点的一件物体，将其放大到占画面三分之一。让画中人物或环境与它形成轻巧的互动，以大块留白平衡重心。',
  ],
  [
    '磨砂玻璃拼贴',
    '采用半透明块面叠色和柔和的漫反射。把明暗关系拆成几何切片，让橙色日光穿过玻璃边缘，保留背景的朦胧细节。',
  ],
  [
    '明亮的平面插画',
    '从原图提取明度最高的三个色块，搭配一处深色焦点。用块面统一物体细节，让视线沿着构图方向移动。',
  ],
  [
    '几根线的极简速写',
    '提取最有表现力的六到十条线，让线条在转角自然中断。纸面大面积留白，焦点位置只上一笔颜色。',
  ],
  [
    '厚涂油画',
    '保留主体体积和透视，用不同角度的油画刀堆出厚薄变化。远景压低反差，近景保留刮刀的短促痕迹。',
  ],
  ['纸雕立体画', '将场景拆成四层叠放的手工纸。沿物体轮廓裁出前后关系，边缘露出细密的纸纤维。'],
  [
    '旧电影旅行海报',
    '使用褪色的蓝绿、奶油白和一小块朱红。用远处的地平线划分空间，画面像旅行途中收集的旧明信片。',
  ],
  ['复古木刻版画', '用深色平行排线呈现质感，体积转折处调整线距。保留木纹、墨色不均和细小的边缘缺口。'],
  ['柔彩手账', '画成随手记录的水彩小稿。铅笔痕和颜料自然渗开，局部贴一条米色胶带，留一角写日期。'],
  ['像素艺术', '使用有限的 16 色色板和清晰的像素块。通过两三档明度建立空间关系，避免平滑渐变。'],
  ['蓝晒图', '以深普鲁士蓝和纸白为主，强化物体几何结构，弱化环境噪声。纸面保留手工冲洗留下的色差。'],
  ['黑白纪实摄影', '用有细节的黑白层次刻画主体，光源来自真实环境。保留负空间和轻微胶片颗粒，让动作自然。'],
  ['蜡笔与色纸', '把景物分解为粗糙色纸的拼贴形状，用干蜡笔补画关键细节。保留不规则边缘和纸张质感。'],
  ['日系复古漫画', '用克制的手绘墨线与低密度网点表现光影，镜头位置接近主体，留出环境叙事空间。'],
  ['砂纸颗粒插画', '使用粉彩色块与有方向的细颗粒表现材质，把细节集中在画面中心，四周稍作留白。'],
  ['丝网印刷', '局限在两到三种专色，以网点密度表现明度。色层连接处轻微错位，构图保留原图辨识度。'],
  [
    '低多边形拼接',
    '沿着原图主要明暗边界划分多边形，保留准确轮廓与尺度。大面建立方向，小面只在视觉中心聚集。',
  ],
  ['针织挂毯', '用不同粗细的羊毛线和针脚还原原图的色彩层次。留出不齐的织物边缘，表现柔软的手工质感。'],
  ['新艺术风格装饰画', '以弧形植物纹样和低饱和色块组织画面，装饰围绕主物体延伸，保持疏密变化。'],
]
const layout = [
  '把画面定为竖版 3:4。保留一个清晰的主视觉，顶部留出呼吸空间。',
  '采用方形封面构图。把主体放在三分线交点上，另一侧用环境色块呼应。',
  '横版 16:9，明确前、中、远景，让主体与画面边缘保持足够距离。',
  '竖版 4:5，近景占据下半页，远景逐渐淡出，留出标题空间。',
]
const extras = [
  [
    '游戏',
    '从场景到可探索的小游戏',
    '以照片里的地形为舞台，设计一个原创的解谜小游戏。给出操控方式、可交互物件、三层递进谜题、成功反馈与重置机制。用几何图形和原创角色，保证键盘和触屏都能操作。',
  ],
  [
    '网站',
    '把情绪板变成响应式网站',
    '以参考图的色板、取景和留白为设计线索，为摄影师制作一页作品集。从代表作开始，跟随三个项目故事和一个联系入口。提供桌面与手机布局、键盘导航、图片加载和空状态。',
  ],
  [
    '视频',
    '一镜到底的短片分镜',
    '写出一段 8 秒的无声分镜。以参考图为首帧，描述前 2 秒的构图、随后 4 秒的镜头运动和最后 2 秒的落点。保持光线方向、物体数量、几何结构和景深连续。',
  ],
  [
    '其他作品',
    '配色与品牌视觉提案',
    '分析参考图的主色、材质和视觉重心，为一间独立工作室提出三套原创的纸品设计。分别说明纸张、印刷工艺、字体搭配、留白比例和样张检查标准。',
  ],
]
const builtin: PromptItem[] = photos.map(([id, subject, author, url], i) => {
  const [style, detail] = styles[i % styles.length]
  const [category, title, prompt] = extras[(i - 76 + 4 * 30) % extras.length]
  return {
    id: 'photo-' + id,
    category: i < 76 ? '图片' : category,
    name: i < 76 ? subject + ' · ' + style : subject + ' · ' + title,
    author,
    likes: 0,
    images: [
      '/inspiration/' + id + '.jpg',
      ...(i % 8 === 1 ? ['/inspiration/' + photos[(i + 24) % 76][0] + '.jpg'] : []),
    ],
    url,
    text:
      i < 76
        ? '参考上传照片中的「' +
          subject +
          '」，创作一张' +
          style +
          '。\n\n' +
          layout[Math.floor(i / styles.length) % 4] +
          '\n\n' +
          detail +
          '\n\n保持原场景中人物、物体的相对位置和主要光线方向。只保留能说明场景的细节，不额外添加文字、水印、商标或无关元素。输出一张完整作品。'
        : '围绕「' + subject + '」创作。\n\n' + prompt,
  }
})
function Add({ category, close }: { category: string; close: () => void }) {
  const { act } = useApp()
  const [name, setName] = useState(''),
    [text, setText] = useState(''),
    [images, pics] = useState<string[]>([]),
    [url, setUrl] = useState(''),
    [cat, choose] = useState(category),
    [author, by] = useState('')
  async function files(list: FileList | null) {
    if (!list?.length) return
    if (
      list.length > 6 ||
      Array.from(list).some(
        (f) => f.size > 1400000 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type),
      )
    )
      return notify('请选择不超过 6 张、每张小于 1.4 MB 的 JPG、PNG 或 WebP 图片')
    pics(
      await Promise.all(
        Array.from(
          list,
          (f) =>
            new Promise<string>((ok, no) => {
              const r = new FileReader()
              r.onload = () => ok(String(r.result))
              r.onerror = no
              r.readAsDataURL(f)
            }),
        ),
      ),
    )
  }
  return (
    <Modal title={t('收集提示词')} close={close}>
      <form
        className="stack-sm"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await act(
            'prompt',
            { name, category: cat, author: author || '我', url, text, images },
            '已加入灵感库',
          )
          if (r !== undefined) close()
        }}
      >
        <label className="field">
          {t('作品名称')}
          <input required maxLength={90} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="cols-2">
          <label className="field">
            {t('分类')}
            <select value={cat} onChange={(e) => choose(e.target.value)}>
              {categories.map(([v]) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="field">
            {t('作者')}
            <input value={author} onChange={(e) => by(e.target.value)} />
          </label>
        </div>
        <label className="field">
          {t('作品图片（最多 6 张）')}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(e) => files(e.target.files)}
          />
        </label>
        <label className="field">
          {t('来源链接（选填）')}
          <input type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="field">
          {t('完整提示词')}
          <textarea required value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <Button type="submit" tone="primary">
          {t('保存')}
        </Button>
      </form>
    </Modal>
  )
}
export default function Prompts() {
  useTitle('提示词收集')
  const { w, act } = useApp(),
    [cat, set] = useState('图片'),
    [q, find] = useState(''),
    [active, open] = useState<PromptItem>(),
    [i, slide] = useState(0),
    [adding, add] = useState(false)
  const [saved, save] = useLocal<string[]>('liked.' + w.me.id, []),
    [only, filter] = useState(false)
  const items = [...w.prompts, ...builtin],
    inCat = items.filter((p) => p.category === cat),
    results = inCat.filter(
      (p) =>
        (!only || saved.includes(p.id)) &&
        (p.name + p.author + p.text).toLowerCase().includes(q.trim().toLowerCase()),
    )
  const photo = active?.id.startsWith('photo-')
    ? photos.find(([n]) => active.images[i] === '/inspiration/' + n + '.jpg')
    : undefined
  const toggle = (id: string) => save(saved.includes(id) ? saved.filter((h) => h !== id) : [...saved, id])
  useEffect(() => {
    if (!active) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') slide((p) => Math.max(0, p - 1))
      if (e.key === 'ArrowRight') slide((p) => Math.min(active.images.length - 1, p + 1))
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active])
  return (
    <div className="prompts">
      <div className="between">
        <span className="prompt-eye">{t('创作者灵感库 · 精选实战提示词')}</span>
        <button
          className="link small"
          onClick={() => {
            if (!w.me.id) {
              location.href = '/zh-CN/login?next=/prompts'
              return
            }
            add(true)
          }}
        >
          <Plus size={15} />
          {t('收集提示词')}
        </button>
      </div>
      <h1>{t('提示词收集')}</h1>
      <p className="muted">
        {t('按作品形态分类沉淀实战提示词。点击图片即可看大图、查看来源并复制完整提示词。')}
      </p>
      <div className="prompt-bar between">
        <nav className="actions">
          {categories.map(([label, I]) => (
            <Button
              key={label}
              size="sm"
              className="pill"
              tone={cat === label ? 'primary' : ''}
              onClick={() => {
                set(label)
                find('')
                filter(false)
              }}
            >
              <I />
              {t(label)}
              {cat === label && <b>{inCat.length}</b>}
            </Button>
          ))}
        </nav>
        <label className="prompt-search">
          <Search size={14} />
          <input
            type="search"
            value={q}
            onChange={(e) => find(e.target.value)}
            placeholder={t('搜索风格关键词、场景或提示词内容…')}
          />
        </label>
      </div>
      <div className="between small muted prompt-info">
        <span>
          {results.length} {t('组作品')}
        </span>
        <button aria-pressed={only} onClick={() => filter(!only)}>
          <Heart size={14} fill={only ? 'currentColor' : 'none'} />
          {t('我的收藏')} {saved.length}
        </button>
      </div>
      <div className="prompt-grid">
        {results.map((p) => (
          <button
            key={p.id}
            className="prompt"
            onClick={() => {
              open(p)
              slide(0)
            }}
          >
            {p.images.length ? (
              <img loading="lazy" src={p.images[0]} alt={p.name} />
            ) : (
              <p>{p.text.slice(0, 80)}</p>
            )}
            {p.images.length > 1 && (
              <span className="multi-count">
                <Images size={13} /> {p.images.length}
              </span>
            )}
            <span className="prompt-caption">
              <b className="clamp">{p.name}</b>
              <span className="between">
                <span className="line gap4">
                  <Heart size={13} fill={saved.includes(p.id) ? 'currentColor' : 'none'} />
                  {saved.includes(p.id) ? t('已收藏') : p.author}
                </span>
                <span className="prompt-cta">Prompt →</span>
              </span>
            </span>
          </button>
        ))}
      </div>
      {!results.length && (
        <div className="empty">
          {t('没有匹配的提示词')}
          <Button
            onClick={() => {
              filter(false)
              find('')
            }}
          >
            {t('清空筛选')}
          </Button>
        </div>
      )}
      <p className="muted small" style={{ marginTop: 28 }}>
        {t('内置图片为 Unsplash 摄影参考，提示词由本地版独立编写，图片不是这些提示词的生成效果。')}
      </p>
      {adding && <Add category={cat} close={() => add(false)} />}
      {active && (
        <Modal wide title={active.name} close={() => open(undefined)} className="prompt-modal">
          <div className="prompt-detail">
            <div className="prompt-image">
              {active.images.length > 0 && <img src={active.images[i]} alt={active.name} />}
              {active.images.length > 1 && (
                <div className="image-pager">
                  <Button
                    size="sm"
                    disabled={i === 0}
                    onClick={() => slide(i - 1)}
                    aria-label={t('上一张')}
                  >
                    <ChevronLeft />
                  </Button>
                  <span>
                    {i + 1} / {active.images.length}
                  </span>
                  <Button
                    size="sm"
                    disabled={i + 1 === active.images.length}
                    onClick={() => slide(i + 1)}
                    aria-label={t('下一张')}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              )}
            </div>
            <div className="prompt-right stack">
              <div className="actions small muted">
                <button className="pink" onClick={() => toggle(active.id)}>
                  <Heart size={15} fill={saved.includes(active.id) ? 'currentColor' : 'none'} />
                  {saved.includes(active.id) ? t('已收藏') : t('收藏')}
                </button>
                <span>
                  {t('来源 ·')} {photo?.[2] || active.author}
                </span>
                {active.url && (
                  <a className="link" target="_blank" rel="noreferrer" href={photo?.[3] || active.url}>
                    {t('查看原作 ↗')}
                  </a>
                )}
              </div>
              <div className="between">
                <b className="small">{t('完整提示词（Prompt）')}</b>
                <CopyButton value={active.text} label={t('复制提示词')} className="primary pill" />
              </div>
              <p className="inset pre">{active.text}</p>
              {w.prompts.some((p) => p.id === active.id) && (
                <Button
                  tone="danger"
                  onClick={async () => {
                    if (confirm('从本地移除这条提示词？')) {
                      await act('prompt', { id: active.id, remove: true })
                      open(undefined)
                    }
                  }}
                >
                  <Trash2 />
                  {t('移除')}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
