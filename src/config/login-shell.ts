export const LOGIN_SHELL_ID = 'login-static-shell'
export const LOGIN_SHELL_READY = 'login-shell-ready'

export function releaseLoginShell() {
  if (typeof document !== 'undefined')
    document.getElementById(LOGIN_SHELL_ID)?.dispatchEvent(new Event(LOGIN_SHELL_READY))
}
