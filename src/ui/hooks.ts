import { useEffect, useState, type DependencyList } from 'react'

/** Carica dati asincroni; reload() li ricarica. */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    fn().then(
      (data) => alive && setState({ data, loading: false }),
      (error: Error) => alive && setState({ error, loading: false }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return {
    ...state,
    reload: () => {
      setState((s) => ({ ...s, loading: true }))
      setTick((t) => t + 1)
    },
  }
}
