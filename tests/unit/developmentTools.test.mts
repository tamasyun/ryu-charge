import { readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { checkArchitecture } from '../../scripts/check-architecture.mts'
import { renderPalette, writePalette } from '../../scripts/colors.mts'
import { checkMigrations } from '../../scripts/check-migration-history.mts'
import { printReport, readOnlyQuery, readSnapshot } from '../../scripts/lib/read-only.mts'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ryu-tools-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

function write(path: string, content: string) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

test('resolves public entry points, type imports, workers and lazy chunks without loading test code', () => {
  write('src/app/App.tsx', "import 'react'; import '../features/a'")
  write('src/features/a/index.ts', "import type { B } from '../b'; import('./modal'); new URL('./worker.ts', import.meta.url)")
  write('src/features/a/modal.tsx', "import '../b'; import './modal.css'")
  write('src/features/a/modal.css', "@import '../../shared/common.css';")
  write('src/shared/common.css', '')
  write('src/features/a/modal.test.tsx', "import './test-only'")
  write('src/features/b/index.ts', 'export type B = string')
  expect(() => checkArchitecture(root)).toThrow('./worker.ts')
  write('src/features/a/worker.ts', '')
  expect(checkArchitecture(root)).toEqual(new Map([['a', new Set(['b'])], ['b', new Set()]]))
})

test.each([
  ['shared/view.ts', "import '../features/a'", 'shared の依存違反'],
  ['shared/view.ts', "import type { X } from '/src/features/a/utils/private'", 'shared の依存違反'],
  ['features/b/index.ts', "import '/src/features/a/internal.ts?raw'", '内部参照'],
  ['features/b/index.ts', "import '../a/internal.js'", '内部参照'],
  ['features/b/index.ts', "import('/src/app/main')", 'app への逆参照'],
  ['features/b/index.ts', "new URL( '/src/features/a/internal.ts',import.meta.url )", '内部参照'],
  ['features/b/style.css', "@import url('/src/features/a/private.css')", '内部参照'],
  ['features/b/index.ts', "import '/src/missing'", '参照先がありません'],
  ['features/b/index.ts', "import '../../app/main'", 'app への逆参照'],
  ['features/b/index.ts', "import('../a/utils/private')", '内部参照'],
  ['features/b/index.ts', "export * from './missing'", '参照先がありません'],
  ['features/b/index.ts', "import './index'", 'index.ts → src/features/b/index.ts'],
])('rejects invalid dependencies in %s (%s)', (path, source, message) => {
  write('src/features/a/index.ts', '')
  write('src/features/a/utils/private.ts', '')
  write('src/features/a/internal.ts', '')
  write('src/features/a/private.css', '')
  write('src/app/main.ts', '')
  write('src/' + path, source)
  expect(() => checkArchitecture(root)).toThrow(message)
})

test('detects a feature cycle even with no individual file cycle', () => {
  write('src/features/a/index.ts', "import '../b'")
  write('src/features/b/index.ts', "import '../a/public'")
  write('src/features/a/public.ts', '')
  expect(() => checkArchitecture(root)).toThrow(/a → b → a|b → a → b/)
})

test('palette indexes each use, escapes labels and counts repeated SVG colors once', () => {
  write('src/colors.css', '/* Views */\n--main: #fff; /* "X" & <Y */\n--bg: var(--main); /* BG */')
  write('src/page.css', '.page { color: var(--main) }')
  write('public/logo.svg', '<svg fill="#fff" stroke="#fff"/>')
  const result = renderPalette(root)
  expect(result).toMatchObject({ colors: 2, svgColors: 1 })
  expect(result.html).toContain('&quot;X&quot; &amp; &lt;Y')
  expect(result.html).toContain('使用箇所（2）')
  expect(result.html).toContain('src/page.css:1')
  expect(result.html).toContain('src/colors.css:3')
})

test('rejects a missing palette heading and inline colors outside the palette', () => {
  write('src/colors.css', '--main: #fff; /* text */')
  expect(() => renderPalette(root)).toThrow('見出し')
  write('src/invalid.css', '\np { color: rgb(12 0 0) }')
  expect(() => renderPalette(root)).toThrow('src/invalid.css:2')
})

const row = { version: '20260101000000', name: 'rooms', statements: ['SELECT 1;', 'SELECT 2;'] }

test('audit normalizes line endings but flags unmatched names, missing and extra versions', async () => {
  write(row.version + '_rooms.sql', 'SELECT 1;\r\n\r\nSELECT 2;\r\n')
  expect((await checkMigrations([row], root)).consistent).toBe(true)
  write('20260102000000_extra.sql', 'SELECT 3;')
  const report = await checkMigrations([{ ...row, name: 'old' }, { ...row, version: '20251201000000' }], root)
  expect(report.consistent).toBe(false)
  expect(report.results.map(result => result.status)).toEqual(['name-mismatch', 'missing-local', 'not-applied'])
  const output = join(root, 'report.json')
  await printReport(report, output)
  await expect(printReport({}, output)).rejects.toMatchObject({ code: 'EEXIST' })
  expect(await readSnapshot(output)).toEqual(report)
})

test('incomplete histories never produce a clean migration report', async () => {
  await expect(checkMigrations([], root)).rejects.toThrow('未取得')
  for (const rows of [[row, row], [{ ...row, version: 'invalid' }], [{ ...row, statements: [] }]]) {
    await expect(checkMigrations(rows, root)).rejects.toThrow('不完全')
  }
  write(row.version + '_a.sql', '')
  write(row.version + '_b.sql', '')
  await expect(checkMigrations([row], root)).rejects.toThrow('番号が重複')
  write('production-data-history.json', 'invalid')
  await expect(checkMigrations([row], root)).rejects.toThrow(SyntaxError)
})

test('rejects malformed history rows and invalid exception records', async () => {
  for (const sample of [null, { ...row, version: Number(row.version) }, { ...row, statements: [123] }]) {
    await expect(checkMigrations([sample], root)).rejects.toThrow('不完全')
  }
  write('production-data-history.json', '[]')
  await expect(checkMigrations([row], root)).rejects.toThrow('履歴')
})

test('management queries validate project, credentials and array response', async () => {
  const ref = 'abcdefghijklmnopqrst'
  let calls = 0
  const fetchImpl = async () => {
    calls++
    return Response.json({ rows: [] })
  }
  await expect(readOnlyQuery(undefined, '', { token: 'test', fetchImpl })).rejects.toThrow('project-ref')
  await expect(readOnlyQuery(ref, '', { token: '', fetchImpl })).rejects.toThrow('SUPABASE_ACCESS_TOKEN')
  expect(calls).toBe(0)
  await expect(readOnlyQuery(ref, 'SELECT 1', { token: 'test', fetchImpl })).rejects.toThrow('応答が不正')
  expect(calls).toBe(1)
})

test('writes the color catalog under the selected project and refreshes it after an edit', () => {
  const output = join(root, 'artifacts.local', 'colors.html')
  write('src/colors.css', '/* Common */\n--ink: #000; /* 文字 */')
  writePalette(root)
  expect(readFileSync(output, 'utf8')).toContain('文字')
  write('src/colors.css', '/* Common */\n--paper: #fff; /* 背景 */')
  writePalette(root)
  const html = readFileSync(output, 'utf8')
  expect(html).toContain('--paper')
  expect(html).not.toContain('--ink')
})
