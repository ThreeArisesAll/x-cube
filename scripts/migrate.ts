import { prepareStorage } from '../server/migration.ts'
import { rootDir } from '../server/storage.ts'

process.umask(0o077)
const report = await prepareStorage(rootDir())
console.log(report ? JSON.stringify(report, null, 2) : '无需迁移')
