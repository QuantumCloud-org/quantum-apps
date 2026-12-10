interface PermissionSubject {
  permissions: readonly string[]
  roles: readonly string[]
}

export function hasPermission(user: PermissionSubject | null, permission: string): boolean {
  return user !== null && (user.permissions.includes('*:*:*') || user.permissions.includes(permission))
}

export function hasRole(user: PermissionSubject | null, role: string): boolean {
  return user !== null && user.roles.includes(role)
}
