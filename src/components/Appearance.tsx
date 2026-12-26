import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Rows2, Rows4, Check, Palette } from 'lucide-react'
import { lang, t, useLocal } from '../core'
import { Modal, Segments } from './ui'
import '../styles/folio.css'
import '../styles/klein.css'
const themes = [
  { name: '开场', light: 'light', dark: 'night', swatch: 'opening-swatch' },
  { name: '花期校样', light: 'folio', dark: 'folio-night', swatch: 'folio-swatch' },
  { name: '烈焰克莱因', light: 'klein', dark: 'klein-night', swatch: 'klein-swatch' },
] as const

function usePreferences() {
  const [selection, setSelection] = useLocal('theme', 'light')
  const theme = themes.find((item) => item.light === selection || item.dark === selection) ?? themes[0]
  const dark = selection === theme.dark
  const setTheme = (next: (typeof themes)[number]) => setSelection(dark ? next.dark : next.light)
  const setDark = (value: boolean) => setSelection(value ? theme.dark : theme.light)
  const [density, setDensity] = useLocal('density', 'comfort')
  const [surface, setSurface] = useLocal('surface', 'glass')
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = dark ? theme.dark : theme.light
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
    <div className="stack-lg">
      <div className="stack-sm">
        <b>{t('主题')}</b>
        <div className="theme-picker" role="group" aria-label={t('主题')}>
          {themes.map((item) => (
            <button
              type="button"
              key={item.name}
              aria-pressed={theme === item}
              onClick={() => setTheme(item)}
            >
              <span aria-hidden="true" className={item.swatch} />
              {t(item.name)}
              {theme === item && <Check size={16} />}
            </button>
          ))}
        </div>
      </div>
      <div className="between">
        <b>{t('明暗外观')}</b>
        <Segments
          label={t('明暗外观')}
          value={dark ? 'dark' : 'light'}
          items={{ light: '浅色', dark: '深色' }}
          onChange={(mode) => setDark(mode === 'dark')}
        />
      </div>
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
