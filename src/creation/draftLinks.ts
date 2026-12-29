import type { Draft } from '../../shared/types'

export function draftName(d: Draft) {
  return d.brief?.title || d.brief?.topic || d.derivation?.title || d.text.split('\n')[0].slice(0, 80)
}
export function reviewPath(id: string) {
  return '/drafts?draft=' + encodeURIComponent(id)
}
export function revisionPath(id: string) {
  return reviewPath(id) + '&edit=1'
}
