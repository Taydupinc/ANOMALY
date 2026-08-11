import { useLiveQuery } from 'dexie-react-hooks'

export function useDbQuery<T>(query: () => Promise<T>, deps: unknown[] = [], initial: T): T {
  return useLiveQuery(query, deps, initial) ?? initial
}
