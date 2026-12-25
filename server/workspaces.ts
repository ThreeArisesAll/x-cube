import { DatabaseSync } from 'node:sqlite'
import { existsSync, lstatSync } from 'node:fs'
import { createFolders, workspacePath, workspaceIds, workspaceSchema } from './storage.ts'
import { randomUUID } from 'node:crypto'

export function workspaceStore(db: DatabaseSync, root: string) {
  const pool = new Map<string, DatabaseSync>()
  const touched = new Map<string, DatabaseSync>()
  const cleanup: { commit?: () => void; rollback?: () => void }[] = []
  let token = ''
  const current = db.prepare('SELECT version FROM system.workspaces WHERE id=?')
  function recover(id: string, user: DatabaseSync) {
    const row = user.prepare('SELECT token FROM undo LIMIT 1').get()
    if (!row) return
    if (row.token !== current.get(id)?.version) {
      user.exec(`BEGIN IMMEDIATE;
        DELETE FROM docs WHERE (collection,id) IN (SELECT collection,id FROM undo);
        INSERT INTO docs(rowid,collection,id,value) SELECT oldRow,collection,id,value FROM undo WHERE oldRow IS NOT NULL;
        DELETE FROM undo; COMMIT`)
    } else user.exec('DELETE FROM undo')
  }
  function open(id: string, create = false) {
    const existing = pool.get(id)
    if (existing) return existing
    const path = workspacePath(root, id)
    const registered = current.get(id)
    if (!registered) {
      if (!create) throw Error('工作区不存在')
      if (existsSync(path)) throw Error('工作区文件已存在，拒绝覆盖')
      createFolders(root, id)
    } else if (!existsSync(path) || !lstatSync(path).isFile()) throw Error('工作区文件缺失，已停止读写')
    const user = new DatabaseSync(path, { timeout: 5000 })
    try {
      user.exec('PRAGMA journal_mode=WAL;' + workspaceSchema)
      if (registered) {
        recover(id, user)
        if (!user.prepare("SELECT 1 FROM docs WHERE collection='user' AND id=?").get(id))
          throw Error('工作区文件与账号不匹配')
      } else db.prepare('INSERT INTO system.workspaces(id) VALUES(?)').run(id)
    } catch (error) {
      user.close()
      throw error
    }
    pool.set(id, user)
    return user
  }
  function writing(id: string, kind: string, key: string) {
    const user = open(id, kind === 'user')
    if (token) {
      if (!touched.has(id)) {
        user.exec('BEGIN IMMEDIATE')
        touched.set(id, user)
        user.exec('DELETE FROM undo')
      }
      user
        .prepare(
          `INSERT OR IGNORE INTO undo(token,collection,id,oldRow,value)
        SELECT ?,?,?,d.rowid,d.value FROM (SELECT 1) LEFT JOIN docs d ON d.collection=? AND d.id=?`,
        )
        .run(token, kind, key, kind, key)
    }
    return user
  }
  function finish(actions: 'commit' | 'rollback') {
    for (const item of cleanup) {
      try {
        item[actions]?.()
      } catch {
        console.warn('媒体清理未完成')
      }
    }
    cleanup.length = 0
  }
  function transaction<T>(fn: () => T) {
    db.exec('BEGIN IMMEDIATE')
    token = randomUUID()
    try {
      const result = fn()
      for (const [id, user] of touched) {
        db.prepare('UPDATE system.workspaces SET version=? WHERE id=?').run(token, id)
        user.exec('COMMIT')
      }
      db.exec('COMMIT')
      finish('commit')
      return result
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      for (const [id, user] of touched) {
        if (user.isTransaction) user.exec('ROLLBACK')
        else recover(id, user)
      }
      finish('rollback')
      throw error
    } finally {
      touched.clear()
      token = ''
    }
  }
  function fileAction(actions: (typeof cleanup)[number]) {
    if (token) cleanup.push(actions)
    else actions.commit?.()
  }
  function close() {
    for (const user of pool.values()) user.close()
    pool.clear()
  }
  return { open, writing, transaction, fileAction, close, ids: () => workspaceIds(db) }
}
