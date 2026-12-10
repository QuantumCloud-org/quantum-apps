export interface Store<S> {
  get(): S
  set(next: S): void
  subscribe(listener: () => void): () => void
}

/** 最小可订阅状态容器，供 hooks/useVM 通过 useSyncExternalStore 接入 React */
export function createStore<S>(initial: S): Store<S> {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(next) {
      state = next
      listeners.forEach((l) => l())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}
