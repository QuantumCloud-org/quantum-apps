import { Component, lazy, Suspense, type ErrorInfo, type PropsWithChildren } from 'react'
import { createLogger } from '@/platform'

const Fallback = lazy(() => import('./fallback'))

const log = createLogger('ui')

interface State {
  failed: boolean
}

export class ErrorBoundary extends Component<PropsWithChildren, State> {
  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  state: State = { failed: false }

  componentDidCatch(error: Error, info: ErrorInfo) {
    log.error('渲染异常', { error, componentStack: info.componentStack })
  }

  private retry = () => this.setState({ failed: false })

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Suspense>
        <Fallback retry={this.retry} />
      </Suspense>
    )
  }
}
