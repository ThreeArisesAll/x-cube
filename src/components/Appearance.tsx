import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Rows2, Rows4, Check } from 'lucide-react'
import { lang, t, useLocal } from '../core'
import { Segments } from './ui'
const themes = [
  ['light', '简约浅色', '#075c53'],
  ['night', '夜幕', '#96e1c7'],
  ['slate', '雾蓝', '#455e83'],
  ['forest', '护眼', '#476545'],
  ['white', '极简白', '#27292b'],
] as const

function usePreferences() {
  const [selection, setTheme] = useLocal('theme', 'light')
  const theme = themes.find(([id]) => id === selection)?.[0] ?? 'light'
  const [density, setDensity] = useLocal('density', 'comfort')
  const [surface, setSurface] = useLocal('surface', 'glass')
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.density = density
    root.dataset.surface = surface
  }, [theme, density, surface])
  return { theme, setTheme, density, setDensity, surface, setSurface }
}

const DisplayContext = createContext<ReturnType<typeof usePreferences>>(null!)
export function DisplayProvider({ children }: { children: ReactNode }) {
  const value = usePreferences()
  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>
}
export const useDisplay = () => useContext(DisplayContext)
export function Appearance() {
  const display = useDisplay()
  const { theme, setTheme, density, setDensity, surface, setSurface } = display
  const loc = useLocation()
  return (
    <div className="stack-lg appearance">
      <div className="stack-sm">
        <b>{t('主题')}</b>
        <div className="theme-picker" role="group" aria-label={t('主题')}>
          {themes.map(([id, name, color]) => (
            <button key={id} className="line" aria-pressed={theme === id} onClick={() => setTheme(id)}>
              <span style={{ backgroundColor: color }} />
              {t(name)}
              {theme === id && <Check size={16} />}
            </button>
          ))}
        </div>
      </div>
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
