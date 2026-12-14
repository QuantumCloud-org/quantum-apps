export const H5_CHUNK_MANIFEST = 'h5-chunks.json'

export function startupFiles(entries, chunks) {
  const files = new Set(entries)
  for (const file of files) {
    for (const dependency of chunks[file]?.imports ?? []) files.add(dependency)
  }
  return files
}

export function startupScripts(html, publicPath) {
  const origin = 'https://build.invalid'
  const entries = new Set()
  const preloads = new Set()
  const other = new Set()
  const invalid = []
  const markup = html.replace(
    /<!--[^]*?-->|<(script|style|title|textarea|template|noscript)\b[^>]*>[^]*?<\/\1>/gi,
    (tag, name) => (name?.toLowerCase() === 'script' ? tag.slice(0, tag.indexOf('>') + 1) : '')
  )
  for (const [tag, name] of markup.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const attrs = Object.fromEntries(
      [...tag.matchAll(/\s+([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(([, key, quoted, single, bare]) => [
        key.toLowerCase(),
        quoted ?? single ?? bare
      ])
    )
    const rel = attrs.rel?.toLowerCase().split(/\s+/) ?? []
    const isScript = name.toLowerCase() === 'script'
    const isModule = attrs.type?.toLowerCase() === 'module'
    const preloadsModule = rel.includes('modulepreload')
    const preloadsScript = rel.includes('preload') && attrs.as?.toLowerCase() === 'script'
    const src = isScript ? attrs.src : (preloadsModule || preloadsScript) && attrs.href
    if (!src) continue
    const url = new URL(src, origin + publicPath)
    if (url.origin !== origin || !url.pathname.startsWith(publicPath) || url.search || url.hash) {
      invalid.push(src)
      continue
    }
    const files = isScript && isModule ? entries : preloadsModule ? preloads : other
    files.add(url.pathname.slice(publicPath.length))
  }
  return { entries, preloads, other, invalid }
}

export const escapeHtml = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)
