import { createInterface } from 'node:readline/promises'
import { all, db, transaction, type UserData } from '../server/store.ts'
import { issueCode } from '../server/passwords.ts'
import { same, slug } from '../shared/types.ts'

async function run() {
  const named = transaction(() => all<UserData>('user').filter((u) => !u.me.browserOnly))
  if (!named.length) throw Error('没有具名工作区，请在登录页面新建。')
  let handle = process.argv[2]
  if (!handle && named.length === 1) handle = named[0].me.handle
  if (!handle) {
    const reader = createInterface({ input: process.stdin, output: process.stdout })
    try {
      handle = await reader.question('请输入要设置密码的 X 用户名：')
    } finally {
      reader.close()
    }
  }
  const target = named.find((u) => same(u.me.handle, slug(handle)))
  if (!target) throw Error('没有找到该具名工作区。')
  console.log('工作区 @' + target.me.handle + ' 的一次性设置码')
  console.log(issueCode(target.me.id))
  console.log('请在 X 工坊登录页选择「首次设置 / 忘记密码」。设置码 10 分钟内有效，请勿转发。')
}
try {
  await run()
} catch (error) {
  console.error(error instanceof Error ? error.message : '无法生成设置码')
  process.exitCode = 1
} finally {
  db.close()
}
