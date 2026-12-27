import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { KeyRound, LockKeyhole, Eye, EyeOff } from 'lucide-react'
import { passwordIssue } from '../../shared/password'
import { appName, local, notify, request, t, useApp, useJob, sessionChanged } from '../core'
import { Input, Box, Button, Header, Segments } from './ui'
import { Topbar } from './Shell'
import './workspace-password.css'

type Mode = 'login' | 'register' | 'setup' | 'change' | 'protect'
const commands = {
  login: '登录',
  register: '创建工作区',
  setup: '设置密码并登录',
  change: '更新密码',
  protect: '保护当前工作区',
}
function PasswordField({
  label,
  name,
  existing = false,
}: {
  label: string
  name: string
  existing?: boolean
}) {
  const [visible, show] = useState(false)
  const icon = visible ? <EyeOff size={16} /> : <Eye size={16} />
  return (
    <div className="field">
      <label htmlFor={name}>{t(label)}</label>
      <div className="secret-field">
        <Input
          id={name}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={existing ? 'current-password' : 'new-password'}
          required
          maxLength={256}
        />
        <button
          type="button"
          className="icon"
          aria-label={t(visible ? '隐藏密码' : '显示密码') + ' · ' + t(label)}
          aria-pressed={visible}
          onClick={() => show(!visible)}
        >
          {icon}
        </button>
      </div>
    </div>
  )
}

function PasswordForm({
  mode,
  handle = '',
  next = '/studio',
  onSaved,
}: {
  mode: Mode
  handle?: string
  next?: string
  onSaved?: () => void
}) {
  const { busy, error, run } = useJob()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password'))
    void run(async () => {
      if (mode !== 'login') {
        const problem = passwordIssue(password)
        if (problem) throw Error(problem)
        if (password !== data.get('repeat')) throw Error('两次输入的密码不一致。')
      }
      await request('session', {
        action: mode,
        handle: data.get('handle') || undefined,
        name: data.get('name') || undefined,
        password,
        currentPassword: data.get('currentPassword') || undefined,
        code: data.get('code') || undefined,
      })
      sessionChanged()
      if (onSaved) onSaved()
      else location.replace(local(next))
    })
  }
  return (
    <form className="stack workspace-password" onSubmit={submit}>
      {mode !== 'change' ? (
        <label className="field">
          {t('X 用户名')}
          <Input
            name="handle"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="@username"
            defaultValue={handle}
            required
            maxLength={300}
          />
        </label>
      ) : (
        <input name="handle" type="hidden" autoComplete="username" value={handle} />
      )}
      {mode === 'register' && (
        <label className="field">
          {t('显示名称（选填）')}
          <Input name="name" autoComplete="nickname" maxLength={60} />
        </label>
      )}
      {mode === 'setup' && (
        <label className="field">
          {t('一次性设置码')}
          <Input
            name="code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={128}
          />
          <small className="muted">
            {t('在本机项目目录双击「获取工作区设置码.command」，输入终端显示的设置码，10 分钟内有效。')}
          </small>
        </label>
      )}
      {mode === 'change' && <PasswordField name="currentPassword" label="当前密码" existing />}
      <PasswordField
        name="password"
        label={mode === 'login' ? '工作区密码' : '新密码'}
        existing={mode === 'login'}
      />
      {mode !== 'login' && (
        <>
          <small className="muted">{t('密码需为 15 至 128 个字符，可以使用一句容易记住的话。')}</small>
          <PasswordField name="repeat" label="确认新密码" />
        </>
      )}
      {error && (
        <div className="bad" role="alert">
          {t(error)}
        </div>
      )}
      <Button type="submit" tone="primary" size="big" busy={busy}>
        {t(commands[mode])}
      </Button>
    </form>
  )
}

export function Login({ setupRequired, locked }: { setupRequired: boolean; locked: boolean }) {
  const loc = useLocation()
  const query = new URLSearchParams(loc.search)
  const [mode, select] = useState<'login' | 'register' | 'setup'>(
    setupRequired || query.get('mode') === 'setup' ? 'setup' : 'login',
  )
  const next = query.get('next') || ''
  const { busy, run, error } = useJob()
  const anonymous = () =>
    run(async () => {
      await request('session', { action: 'logout' })
      sessionChanged()
      location.replace(local('/studio'))
    })
  return (
    <>
      <Topbar guest />
      <main id="main" className="page access-page">
        <Header title={appName} sub={t('工作区密码仅用于本机。请勿使用 X 平台的登录密码。')} />
        <Box title={t(mode === 'setup' ? '首次设置 / 忘记密码' : '打开本地工作区')} icon={LockKeyhole}>
          <div className="stack">
            {mode === 'setup' ? (
              <p className="small muted">{t('已有资料会保留。设置新密码后，其他浏览器需要重新登录。')}</p>
            ) : (
              <Segments<'login' | 'register'>
                value={mode}
                label={t('账号操作')}
                items={{ login: '登录', register: '新建工作区' }}
                onChange={select}
              />
            )}
            {locked && mode === 'login' && (
              <div className="small muted" role="status">
                {t('登录已失效，请重新登录。')}
              </div>
            )}
            <PasswordForm mode={mode} key={mode} next={/^\/[a-z]/.test(next) ? next : '/studio'} />
            <div className="between wrap">
              <button className="link small" onClick={() => select(mode === 'setup' ? 'login' : 'setup')}>
                {t(mode === 'setup' ? '返回登录' : '首次设置 / 忘记密码')}
              </button>
              <button className="link small" disabled={busy} onClick={anonymous}>
                {t('使用匿名工作区')}
              </button>
            </div>
            {error && (
              <div className="bad" role="alert">
                {t(error)}
              </div>
            )}
          </div>
        </Box>
      </main>
    </>
  )
}

export function PasswordSettings() {
  const { w, reload } = useApp()
  const [open, set] = useState(false)
  const guest = !!w.me.browserOnly
  return (
    <Box
      title={t('密码保护')}
      icon={KeyRound}
      id="password"
      extra={
        <Button size="sm" aria-expanded={open} onClick={() => set(!open)}>
          {t(open ? '取消' : guest ? '设置密码' : '修改密码')}
        </Button>
      }
    >
      <div className="stack">
        <p className="muted small">
          {t(
            guest
              ? '当前匿名工作区可以直接打开。设置密码需使用尚未注册的 X 用户名，草稿和素材会保留在原处。'
              : '登录最长有效 12 小时。修改密码后，其他浏览器需要重新登录。已授权的 API 密钥需在 MCP / CLI 中单独撤销。',
          )}
        </p>
        {open && (
          <>
            <p className="small">{t('工作区密码仅用于本机。请勿使用 X 平台的登录密码。')}</p>
            <PasswordForm
              mode={guest ? 'protect' : 'change'}
              handle={guest ? w.creator?.publicHandle : w.me.handle}
              onSaved={() => {
                set(false)
                notify(guest ? '当前工作区已启用密码保护。' : '密码已更新，其他会话已退出。')
                if (guest) void reload().catch(() => location.reload())
              }}
            />
          </>
        )}
      </div>
    </Box>
  )
}
