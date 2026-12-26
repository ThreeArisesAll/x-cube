import type { DatabaseSync } from 'node:sqlite'
import type { Post } from '../shared/types.ts'
import { relatedWords } from '../shared/radar.ts'

// Preserve Intl.Segmenter's exact boundaries, including punctuation in version numbers.
// FTS5 stores each term once per row. The index contains no second copy of post bodies.
const tokens = (s: string) => relatedWords(s).map((word) => Buffer.from(word).toString('hex'))
export function indexWords(db: DatabaseSync) {
  const initial = !db.prepare("SELECT 1 FROM sqlite_schema WHERE name='post_terms'").get()
  if (initial) db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS post_terms USING fts5(words,content='',contentless_delete=1,detail=none);
 CREATE VIRTUAL TABLE IF NOT EXISTS term_hits USING fts5vocab(post_terms,'instance');
 CREATE INDEX IF NOT EXISTS quoted_posts ON docs(json_extract(value,'$.quoted.id')) WHERE collection='post' AND json_extract(value,'$.type')='引用';`)
    const write = db.prepare(`INSERT OR REPLACE INTO post_terms(rowid,words)
   VALUES((SELECT rowid FROM docs WHERE collection='post' AND id=?),?)`)
    const save = (p: Post) => write.run(p.id, tokens([p.text, p.title, p.topic].join(' ')).join(' '))
    if (initial) {
      for (const row of db.prepare("SELECT value FROM docs WHERE collection='post'").iterate())
        save(JSON.parse(String(row.value)))
      db.exec('COMMIT')
    }
    const scored = `WITH scores AS (SELECT doc,count(*) AS hits FROM term_hits
   WHERE term IN (SELECT value FROM json_each(?)) GROUP BY doc)
 SELECT d.value FROM scores s JOIN docs d ON d.rowid=s.doc WHERE d.collection='post'`
    const order = "ORDER BY s.hits DESC,json_extract(d.value,'$.at') DESC,d.id DESC"
    const search = db.prepare(`${scored} AND d.id<>?
      AND s.hits>=coalesce((SELECT hits FROM scores ORDER BY hits DESC LIMIT 1 OFFSET 4),1)
      ${order} LIMIT 4`)
    const matching = db.prepare(`${scored} AND json_extract(d.value,'$.type') IN ('原创','引用')
      AND json_extract(d.value,'$.at')>? AND json_extract(d.value,'$.at')<=? ${order}`)
    return {
      update(p: Post, old?: Post) {
        if (!old || old.text !== p.text || old.title !== p.title || old.topic !== p.topic) save(p)
      },
      related(p: Post) {
        return search
          .all(JSON.stringify(tokens(p.text)), p.id)
          .map((row) => JSON.parse(String(row.value)) as Post)
      },
      matching(text: string, from: number, to: number) {
        const candidates = matching.iterate(JSON.stringify(tokens(text)), from, to)
        return Array.from(candidates, (row) => JSON.parse(String(row.value)) as Post)
      },
    }
  } catch (err) {
    if (initial && db.isTransaction) db.exec('ROLLBACK')
    throw err
  }
}
