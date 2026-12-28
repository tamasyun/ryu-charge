import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMain } from './lib/read-only.mts'

const source = 'src/colors.css'
type Color = { name: string; label: string; value: string; paths: string[] }

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
function card({ name, label, value, paths }: Color) {
  const paint = name.startsWith('--') ? `var(${name})` : value
  return `<article>
    <div class="swatch"><div style="background:${escape(paint)}"></div></div>
    <strong>${escape(label)}</strong>
    <code>${escape(name)}</code><code>${escape(value)}</code>
    <details><summary>使用箇所（${paths.length}）</summary>${paths.map(path => `<code>${escape(path)}</code>`).join('')}</details>
  </article>`
}

export function renderPalette(root: string) {
  const css = readFileSync(join(root, source), 'utf8')
  const uses = new Map<string, string[]>()
  const direct = /#[0-9a-f]{3,8}\b|(?:rgb|hsl|oklch|oklab|lab|lch|color)a?\([^)]+\)/gi
  for (const path of globSync('src/**/*.css', { cwd: root }).sort()) {
    const lines = readFileSync(join(root, path), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (path !== source && line.match(direct)) {
        throw new Error(`${path}:${index + 1} の色は ${source} に定義してください`)
      }
      for (const [, name] of line.matchAll(/var\((--[\w-]+)/g)) {
        const paths = uses.get(name) ?? []
        uses.set(name, paths)
        paths.push(`${path}:${index + 1}`)
      }
    })
  }

  const sections = new Map<string, Color[]>()
  let group: Color[] | undefined
  for (const line of css.split('\n')) {
    const heading = line.trim().match(/^\/\* (.+) \*\/$/)
    if (heading) {
      group = []
      sections.set(heading[1], group)
    }
    const entry = line.match(/^\s*(--[\w-]+): (.+); \/\* (.+) \*\/$/)
    if (!entry) continue
    const [, name, value, label] = entry
    if (!group) throw new Error('配色の見出しがありません')
    group.push({ name, value, label, paths: uses.get(name) ?? [] })
  }

  const images = []
  for (const path of globSync('public/**/*.svg', { cwd: root }).sort()) {
    const colors = new Set(readFileSync(join(root, path), 'utf8').match(direct))
    for (const value of colors) images.push({ name: path, label: 'SVG 内の指定色', value, paths: [path] })
  }
  sections.set('独立した SVG ファイル', images)
  const html = `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>琉CHARGE 配色一覧</title>
<style>
${css}
body { margin: auto; max-width: 1080px; padding: 24px; font: 15px/1.6 system-ui; color: var(--text-h); background: var(--bg) }
input { font: inherit; width: min(100%, 420px); padding: 10px 14px; border: 1px solid var(--border); border-radius: 10px }
h2 { margin: 32px 0 12px; font-size: 19px }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 236px), 1fr)); gap: 16px }
article { border: 1px solid var(--border); border-radius: 16px; padding: 12px; overflow-wrap: anywhere }
.swatch { background: repeating-conic-gradient(var(--bg) 0 25%,var(--panel-room-line) 25% 50%) 0/16px 16px; margin-bottom: 12px }
.swatch, .swatch div { height: 76px; border-radius: 8px }
code { display: block; color: var(--text); font-size: 13px; user-select: all }
summary { color: var(--map-action-text); cursor: pointer; margin-top: 8px }
</style>
<h1>琉CHARGE 配色一覧</h1>
<p>色の変更は src/colors.css で行います。市松模様は透過部分です。使用箇所には他の変数からの参照も含みます。</p>
<input type="search" aria-label="色を検索" placeholder="用途・変数名・色コード・ファイル名">
${[...sections].map(([title, cards]) => `<section><h2>${escape(title)}</h2><div class="grid">${cards.map(card).join('')}</div></section>`).join('\n')}
<script>
document.querySelector('input').oninput = event => {
  const query = event.target.value.trim().toLowerCase()
  for (const card of document.querySelectorAll('article')) card.hidden = !card.textContent.toLowerCase().includes(query)
  for (const section of document.querySelectorAll('section')) section.hidden = !section.querySelector('article:not([hidden])')
}
</script></html>`
  const colors = [...sections.values()].flat().length - images.length
  return { html, colors, svgColors: images.length }
}

export function writePalette(root: string) {
  const { html, colors, svgColors } = renderPalette(root)
  const directory = join(root, 'artifacts.local')
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'colors.html'), html)
  console.log(`artifacts.local/colors.html に配色 ${colors} 項目と SVG の指定色 ${svgColors} 項目を出力しました。`)
}

if (isMain(import.meta.url)) writePalette(process.cwd())
