import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Rows2, Rows4, Check, Palette } from 'lucide-react'
import { lang, t, useLocal } from '../core'
import { Modal, Segments } from './ui'
import '../styles/folio.css'
const themes = [
  ['light', '简约浅色', '#075c53'],
  ['night', '夜幕', '#96e1c7'],
  ['folio', '花期校样', '#bc1351'],
  ['slate', '雾蓝', '#455e83'],
  ['forest', '护眼', '#476545'],
  ['white', '极简白', '#27292b'],
] as const

function usePreferences() {
  const [selection, setTheme] = useLocal('theme', 'light')
  const theme =
    selection === 'folio-night' ? 'folio' : (themes.find(([id]) => id === selection)?.[0] ?? 'light')
  const dark = selection === 'night' || selection === 'folio-night'
  function setDark(value: boolean) {
    if (theme === 'folio') setTheme(value ? 'folio-night' : 'folio')
    else setTheme(value ? 'night' : 'light')
  }
  const [density, setDensity] = useLocal('density', 'comfort')
  const [surface, setSurface] = useLocal('surface', 'glass')
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme === 'folio' && dark ? 'folio-night' : theme
    root.dataset.density = density
    root.dataset.surface = surface
  }, [theme, dark, density, surface])
  return { theme, setTheme, dark, setDark, density, setDensity, surface, setSurface }
}

const DisplayContext = createContext<ReturnType<typeof usePreferences>>(null!)
export function DisplayProvider({ children }: { children: ReactNode }) {
  const value = usePreferences()
  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>
}
export const useDisplay = () => useContext(DisplayContext)
function ThemePicker() {
  const { theme, setTheme, dark, setDark } = useDisplay()
  return (
    <div className="stack-sm">
      <b>{t('主题')}</b>
      <div className="theme-picker" role="group" aria-label={t('主题')}>
        {themes.map(([id, name, color]) => (
          <button
            key={id}
            className="line"
            aria-pressed={theme === id}
            onClick={() => setTheme(id === 'folio' && dark ? 'folio-night' : id)}
          >
            <span
              aria-hidden="true"
              className={id === 'folio' ? 'folio-swatch' : undefined}
              style={{ backgroundColor: color }}
            />
            {t(name)}
            {theme === id && <Check size={16} />}
          </button>
        ))}
      </div>
      {theme === 'folio' && (
        <div className="between">
          <b>{t('明暗外观')}</b>
          <Segments
            label={t('明暗外观')}
            value={dark ? 'night' : 'light'}
            items={{ light: '浅色', night: '深色' }}
            onChange={(mode) => setDark(mode === 'night')}
          />
        </div>
      )}
    </div>
  )
}

export function ThemeButton() {
  const [open, show] = useState(false)
  return (
    <>
      <button
        type="button"
        className="icon theme-button"
        title={t('切换主题')}
        aria-label={t('切换主题')}
        aria-haspopup="dialog"
        onClick={() => show(true)}
      >
        <Palette size={17} />
      </button>
      {open && (
        <Modal title="切换主题" close={() => show(false)}>
          <ThemePicker />
        </Modal>
      )}
    </>
  )
}

export function Appearance() {
  const { density, setDensity, surface, setSurface } = useDisplay()
  const loc = useLocation()
  return (
    <div className="stack-lg appearance">
      <ThemePicker />
      <div className="between">
        <b>{t('密度')}</b>
        <div className="segments" role="group" aria-label={t('密度')}>
          {(
            [
              ['compact', '紧凑', '一屏看更多条目', Rows4],
              ['comfort', '舒适', '间距更松、正文多一行', Rows2],
            ] as const
          ).map(([id, name, help, Icon]) => (
            <button key={id} aria-pressed={density === id} title={t(help)} onClick={() => setDensity(id)}>
              <Icon size={16} />
              {t(name)}
            </button>
          ))}
        </div>
      </div>
      <div className="between">
        <b>{t('材质')}</b>
        <Segments
          label={t('材质')}
          value={surface}
          onChange={setSurface}
          items={{ glass: '磨砂', solid: '实色' }}
        />
      </div>
      <div className="between">
        <b>{t('语言')}</b>
        <div className="segments" role="group" aria-label={t('语言')}>
          {Object.entries({ 'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English' }).map(
            ([code, name]) => (
              <button
                key={code}
                lang={code}
                aria-pressed={code === lang}
                onClick={() => {
                  if (code !== lang)
                    location.href =
                      '/' + code + loc.pathname.replace(/^\/(?:zh-CN|zh-TW|en)/, '') + loc.search + loc.hash
                }}
              >
                {name}
              </button>
            ),
          )}
        </div>
      </div>
    </div>
  )
}
