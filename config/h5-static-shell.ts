import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { compileString } from 'sass'
import { transformWithEsbuild, type Plugin } from 'vite'
import { LOGIN_SHELL_ID, LOGIN_SHELL_READY } from '../src/config/login-shell'
import { PAGES } from '../src/config/routes'
import { SESSION_MARKER } from '../src/services/session-marker'
import { escapeHtml } from './h5-startup.mjs'

const templateId = 'login-static-template'
const jsString = (value: string) => JSON.stringify(value).replace(/</g, '\\u003c')

export function h5StaticShell(publicPath: string, title: string): Plugin {
  return {
    name: 'quantum:h5-static-shell',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const css = compileString(
          `
          @use 'sass:meta';
          @use 'styles/palette';
          @use 'app.scss';
          #${LOGIN_SHELL_ID} {
            position: fixed;
            inset: 0;
            z-index: 1;
            background: var(--background);
            @include meta.load-css('components/ui/page/index.module');
          }
        `,
          { url: pathToFileURL(resolve(__dirname, '../src/index.html')), style: 'compressed' }
        ).css
        const { code } = await transformWithEsbuild(
          `(() => {
            const template = document.getElementById(${jsString(templateId)});
            const shell = template.content.firstElementChild;
            function canShow() {
              const root = ${jsString(publicPath)};
              const login = ${jsString(PAGES.login.url)};
              const path = location.pathname;
              const hash = location.hash.slice(1).split('?', 1)[0];
              if (window.Capacitor?.isNativePlatform?.()) return false;
              if (path !== root && path !== root + 'index.html' && path !== root + login.slice(1)) return false;
              if (hash && hash !== '/' && hash !== login) return false;
              try { return localStorage.getItem(${jsString(SESSION_MARKER)}) === null; }
              catch { return false; }
            }
            if (!canShow()) { template.remove(); return; }
            function finish() {
              shell.remove();
              removeEventListener('hashchange', recheck);
              removeEventListener('storage', recheck);
            }
            function recheck() { if (!canShow()) finish(); }
            shell.addEventListener(${jsString(LOGIN_SHELL_READY)}, finish, { once: true });
            addEventListener('hashchange', recheck);
            addEventListener('storage', recheck);
            template.replaceWith(shell);
          })();`,
          'login-shell.js',
          { minify: true, target: 'es2017' }
        )
        const markup =
          `<template id="${templateId}"><div id="${LOGIN_SHELL_ID}" aria-hidden="true" inert>` +
          `<div class="frame"><div class="scroll"><div class="content">` +
          `<div class="title" role="heading" aria-level="1">${escapeHtml(title)}</div>` +
          '</div></div></div></div></template>'
        return html
          .replace('<!-- login-shell-style -->', () => `<style data-login-shell>${css}</style>`)
          .replace('<!-- login-shell-markup -->', () => `${markup}\n    <script data-login-shell>${code}</script>`)
      }
    }
  }
}
