import { useState, useSyncExternalStore } from 'react'
import type { Store } from '@/utils/store'

type StateOf<VM extends { store: Store<unknown> }> = ReturnType<VM['store']['get']>

export function useVM<VM extends { store: Store<unknown> }>(factory: () => VM): [StateOf<VM>, VM] {
  const [vm] = useState(factory)
  const state = useSyncExternalStore(vm.store.subscribe, vm.store.get) as StateOf<VM>
  return [state, vm]
}
