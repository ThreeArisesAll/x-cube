import { useMemo } from 'react'
import { diffChars } from 'diff'
export function Diff({ before, after, mode }: { before: string; after: string; mode: string }) {
  const changes = useMemo(
    () =>
      diffChars(before, after, { maxEditLength: 2500 }) ?? [
        { value: before, removed: true, added: false },
        { value: after, added: true, removed: false },
      ],
    [before, after],
  )
  return (
    <div className="pre writing-output">
      {mode === 'plain'
        ? after
        : changes.map((i, k) =>
            i.removed ? (
              mode === 'diff' ? (
                <del key={k}>{i.value}</del>
              ) : null
            ) : i.added ? (
              <ins key={k}>{i.value}</ins>
            ) : (
              <span key={k}>{i.value}</span>
            ),
          )}
    </div>
  )
}
