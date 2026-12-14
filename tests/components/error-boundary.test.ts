import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import React from 'react'

test('AC3 错误页挂载时才撤掉静态首帧', async (t) => {
  const prefix = 'test:quantum-error-boundary:'
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@/platform') return { shortCircuit: true, url: prefix + '{createLogger:()=>({error(){}})}' }
      if (specifier === '@tarojs/components' || specifier.endsWith('.scss'))
        return { shortCircuit: true, url: prefix + '{}' }
      return next(specifier, context)
    },
    load(url, context, next) {
      if (url.startsWith(prefix))
        return { shortCircuit: true, format: 'commonjs', source: `module.exports=${url.slice(prefix.length)}` }
      return next(url, context)
    }
  })
  const shell = new EventTarget()
  const handoff = t.mock.fn()
  shell.addEventListener('login-shell-ready', handoff)
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { getElementById: (id: string) => (id === 'login-static-shell' ? shell : null) }
  })
  t.after(() => {
    hooks.deregister()
    Reflect.deleteProperty(globalThis, 'document')
  })
  const effects: React.EffectCallback[] = []
  t.mock.method(React, 'useLayoutEffect', (effect: React.EffectCallback) => effects.push(effect))
  const { ErrorBoundary } = await import('../../src/components/error-boundary')
  const boundary = new ErrorBoundary({})
  boundary.componentDidCatch(new Error('render failed'), { componentStack: '' })
  assert.equal(handoff.mock.callCount(), 0)
  boundary.state = ErrorBoundary.getDerivedStateFromError()
  const fallback = boundary.render() as React.ReactElement<{ children: React.ReactElement<{ retry: unknown }> }>
  assert.equal(fallback.type, React.Suspense)
  assert.equal(typeof fallback.props.children.props.retry, 'function')
  const { default: Fallback } = await import('../../src/components/error-boundary/fallback')
  const screen = Fallback({ retry: () => undefined })
  assert.equal(screen.props.title, '页面出了点问题')
  assert.equal(handoff.mock.callCount(), 0)
  for (const effect of effects) effect()
  assert.equal(handoff.mock.callCount(), 1)
})
