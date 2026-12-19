export type BenchmarkEntry = { id: string; views: number; hot?: boolean; likes?: number }
// Statistics only. Reference rows must never reach the ranking or ingestion path.
export function compareHead(reference: BenchmarkEntry[], ids: string[]) {
  const size = reference.length
  const positions = reference.map((p) => ids.indexOf(p.id) + 1 || null)
  const found = positions.flatMap((position, i) =>
    position && position <= size ? [{ position, delta: Math.abs(position - i - 1) }] : [],
  )
  let inversions = 0
  for (const [i, a] of found.entries())
    for (const b of found.slice(i + 1)) if (b.position < a.position) inversions++
  const byType = (hot: boolean) => {
    const list = positions.filter((_, i) => reference[i].hot === hot)
    return { count: list.length, shared: list.filter((n) => n && n <= size).length }
  }
  return {
    shared: found.length,
    exact: found.filter((x) => x.delta === 0).length,
    meanError: found.length
      ? Number((found.reduce((s, x) => s + x.delta, 0) / found.length).toFixed(2))
      : null,
    cappedError: size
      ? Number(
          (
            positions.reduce<number>(
              (s, p, i) => s + Math.abs(Math.min(p ?? size + 1, size + 1) - i - 1),
              0,
            ) / size
          ).toFixed(2),
        )
      : null,
    inversions,
    pairs: (found.length * (found.length - 1)) / 2,
    searchRows: byType(true),
    regularRows: byType(false),
    positions,
  }
}

// For shared entries this is an identity, not a model of the reference service.
// localRank - referenceRank = localOnlyAbove - referenceOnlyAbove + commonOrderShift.
export function rankMovement(reference: BenchmarkEntry[], localIds: string[]) {
  const remote = reference.map((r) => r.id)
  const head = localIds.slice(0, remote.length)
  const common = new Set(head.filter((id) => remote.includes(id)))
  const r = remote.filter((id) => common.has(id)),
    l = head.filter((id) => common.has(id))
  return remote.map((id, i) =>
    common.has(id)
      ? {
          localOnlyAbove: head.indexOf(id) - l.indexOf(id),
          referenceOnlyAbove: i - r.indexOf(id),
          commonOrderShift: l.indexOf(id) - r.indexOf(id),
        }
      : null,
  )
}
