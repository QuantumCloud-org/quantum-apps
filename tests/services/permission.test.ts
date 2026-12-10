import assert from 'node:assert/strict'
import test from 'node:test'
import { hasPermission, hasRole } from '@/services/permission'

test('wildcard grants any permission without granting unassigned roles', () => {
  const user = { permissions: ['*:*:*'], roles: ['test-admin'] }
  assert.equal(hasPermission(user, 'system:user:edit'), true)
  assert.equal(hasRole(user, 'test-admin'), true)
  assert.equal(hasRole(user, 'test-auditor'), false)
})

test('permissions and roles require exact matches', () => {
  const user = { permissions: ['system:user:list', 'system:role:*'], roles: ['test-auditor'] }
  assert.equal(hasPermission(user, 'system:user:list'), true)
  assert.equal(hasPermission(user, 'system:user:edit'), false)
  assert.equal(hasPermission(user, 'system:role:edit'), false)
  assert.equal(hasRole(user, 'test-auditor'), true)
  assert.equal(hasRole(user, 'test-admin'), false)
})

test('no session grants no permission or role', () => {
  assert.equal(hasPermission(null, '*:*:*'), false)
  assert.equal(hasRole(null, 'test-admin'), false)
})
