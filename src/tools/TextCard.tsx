import { t } from '../core'
import { A, useTitle, intent } from '../core'
import { ToolIcon, ToolFooter } from './Tools'
import { catalog } from './catalog'
import { Check, LayoutGrid, ChevronRight } from 'lucide-react'
import { Sample } from './Paper'
import { templates } from './templates'
import './textcard.css'
export default function TextCard() {
  useTitle('文字卡片')
  return (
    <div className="text-landing">
      <section className="text-hero">
        <div className="stack">
          <div className="line small muted">
            <A to="/tools">{t('运营工具')}</A>
            <ChevronRight size={14} />
            {t('文字卡片 · 免费')}
          </div>
          <div className="line gap12">
            <ToolIcon item={catalog[8]} />
            <h1>
              {t('一个字一个字地排，做')}
              <br />
              {t('一张自己满意的文字卡片')}
            </h1>
          </div>
          <p>
            {t(
              '选中几个字，就能单独换字体、颜色和高亮。最多 6 页一组，导出当前页 PNG，或整组 ZIP、PDF。内容只存在你的浏览器里。',
            )}
          </p>
        </div>
        <div className="text-stack">
          {[1, 2, 6].map((i) => (
            <div key={i}>
              <Sample template={templates[i][0]} ratio="3:4" palette={templates[i][5]} />
            </div>
          ))}
        </div>
      </section>
      <div className="cols-2">
        <section className="stack">
          <b className="line good">
            <Check size={16} />
            {t('免费 · 本机保存')}
          </b>
          {[
            '字符级字体、字号、颜色、加粗、下划线、高亮和字间距',
            '17 个模板、10 套配色，小红书、Instagram、公众号封面等常用尺寸',
            '最多 6 页一组，导出 PNG（1×/2×/4×）、整组 ZIP 或 PDF',
            '草稿自动存在本机浏览器，刷新不丢',
          ].map((s) => (
            <p className="line" key={s}>
              <Check size={15} />
              {s}
            </p>
          ))}
          <div className="actions">
            <A className="btn primary pill" to="/textcard/editor/">
              {t('打开编辑器')}
            </A>
            <A className="btn pill" to="/textcard/templates/">
              <LayoutGrid />
              {t('先看模板')}
            </A>
          </div>
          <div className="actions small">
            <a href={intent()} className="link" target="_blank" rel="noreferrer">
              {t('去 X 发布 ↗')}
            </a>
            <A className="link" to="/drafts">
              {t('发完回草稿箱登记 →')}
            </A>
          </div>
        </section>
        <section className="stack">
          <h2>{t('和「图文排版」有什么不同')}</h2>
          <b>{t('图文排版')}</b>
          <p>{t('贴入一篇文章，按主题排成长图、多张卡片或公众号富文本。')}</p>
          <b>{t('文字卡片')}</b>
          <p>{t('自己逐字精排。适合金句、封面、知识卡片和需要反复调整的几页图。')}</p>
          <A className="link" to="/tools/article-to-image">
            {t('图文排版 →')}
          </A>
        </section>
      </div>
      <ToolFooter />
    </div>
  )
}
