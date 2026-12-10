import { useSyncExternalStore } from 'react'
import { auth } from '@/platform'

export const useAuth = () => useSyncExternalStore(auth.store.subscribe, auth.store.get)
