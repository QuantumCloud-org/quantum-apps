import { useEffect, type PropsWithChildren } from 'react'
import { ErrorBoundary } from '@/components/error-boundary'
import { setupAppShell } from '@/platform'

import './app.css'
import './app.scss'

function App({ children }: PropsWithChildren) {
  useEffect(() => setupAppShell(), [])
  return <ErrorBoundary>{children}</ErrorBoundary>
}

export default App
