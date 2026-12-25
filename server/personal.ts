import { get, workspace } from './store.ts'
import type { Person, Workshop } from '../shared/types.ts'

type Services = Workshop['providers']
export function personalView(id: string, providers: Services, origin: string): Workshop {
  const w = workspace(id, providers, origin)
  const person = get<Person>('person', w.me.handle.toLowerCase())
  return { ...w, people: person ? [person] : [], editions: [], posts: [] }
}
