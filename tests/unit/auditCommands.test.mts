import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const scripts = resolve('scripts')
let root: string
const project = 'a'.repeat(20)
const snapshot = {
  schemaVersion: 1, projectRef: project, supabaseUrl: 'https://' + project + '.supabase.co',
  objects: [], reviews: [], room_photos: [],
}
const history = [{ version: '20260101000000', name: 'test', statements: ['select 1;'] }]
const fetchReport = vi.fn<typeof fetch>()
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ryu-audit-'))
  vi.stubEnv('SUPABASE_ACCESS_TOKEN', 'test-only')
  vi.stubGlobal('fetch', fetchReport)
  fetchReport.mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  rmSync(root, { recursive: true, force: true })
})

function save(name: string, data: unknown) {
  const path = join(root, name)
  writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data))
  return path
}

async function run(command: 'colors' | 'check-pr-conventions' | 'check-architecture' | 'audit-photo-storage' | 'check-migration-history', ...args: string[]) {
  const argv = process.argv
  const exitCode = process.exitCode
  const output = vi.spyOn(console, 'log').mockImplementation(() => {})
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    process.argv = [process.execPath, join(scripts, command + '.mts'), ...args]
    process.exitCode = 0
    vi.resetModules()
    await vi.importActual('../../scripts/' + command + '.mts')
    return { code: process.exitCode, output: output.mock.calls.flat().join(''), error: error.mock.calls.flat().join('') }
  } finally {
    process.argv = argv
    process.exitCode = exitCode
    output.mockRestore()
    error.mockRestore()
  }
}

it.each(['audit-photo-storage', 'check-migration-history'] as const)('%s refuses ambiguous input before reading data', async command => {
  expect((await run(command, '--help')).output).toContain('--snapshot')
  for (const args of [[], ['--live'], ['--snapshot', 'file', '--live'], ['--live', '--project-ref', 'abc']]) {
    const result = await run(command, ...args)
    expect(result.code).toBe(1)
    expect(result.error).toContain('--live')
    expect(result.output).toBe('')
  }
  expect(fetchReport).not.toHaveBeenCalled()
})

it('withholds unreferenced candidates on path anomalies and refuses missing tables', async () => {
  const file = save('photos.json', {
    ...snapshot,
    objects: [{ bucket_id: 'room-photos', name: 'r/a.jpg', id: '1', updated_at: '2026-01-01' }],
    room_photos: [{ id: 'p', room_id: 'r', storage_path: 'r/../a.jpg', image_url: null }],
  })
  const result = await run('audit-photo-storage', '--snapshot', file)
  expect(result.code).toBe(2)
  expect(JSON.parse(result.output)).toMatchObject({ complete: false, candidates: [], counts: { unreferenced: 1 } })
  for (const partial of [{ projectRef: 'other' }, { reviews: null }, { reviews: [{}] }, { room_photos: [{}] }]) {
    const failure = await run('audit-photo-storage', '--snapshot', save('bad.json', { ...snapshot, ...partial }))
    expect(failure.code).toBe(1)
    expect(failure.output).toBe('')
  }
  expect(fetchReport).not.toHaveBeenCalled()
})

it('refuses malformed storage records before publishing any cleanup candidates', async () => {
  const file = save('photos.json', {
    ...snapshot,
    objects: [{ bucket_id: 'room-photos', name: ['r/a.jpg'], id: '1', updated_at: '2026-01-01' }],
  })
  const result = await run('audit-photo-storage', '--snapshot', file)
  expect(result.code).toBe(1)
  expect(result.error).toContain('Storage')
  expect(result.output).toBe('')
  expect(fetchReport).not.toHaveBeenCalled()
})

it('requires a single snapshot in a live photo response', async () => {
  for (const rows of [[], [null], [{ snapshot: null }], [{ snapshot }, { snapshot }]]) {
    fetchReport.mockResolvedValueOnce(Response.json(rows))
    const result = await run('audit-photo-storage', '--live', '--project-ref', project)
    expect(result.code).toBe(1)
    expect(result.output).toBe('')
  }
})

it('distinguishes inconsistent migration history from a duplicate local version', async () => {
  const file = save('history.json', history)
  const inspect = () => run('check-migration-history', '--snapshot', file, '--directory', root)
  expect((await inspect()).code).toBe(2)
  save('20260101000000_test.sql', 'select 1;')
  expect((await inspect()).code).toBe(0)
  save('20260101000000_duplicate.sql', 'select 2;')
  expect((await inspect()).error).toContain('重複')
  expect(fetchReport).not.toHaveBeenCalled()
})

it('routes both live audit commands exclusively to read-only requests without exposing credentials', async () => {
  fetchReport.mockResolvedValueOnce(Response.json([{ snapshot }])).mockResolvedValueOnce(Response.json(history))
  save('20260101000000_test.sql', 'select 1;')
  const args = ['--live', '--project-ref', project]
  const photos = await run('audit-photo-storage', ...args)
  const migrations = await run('check-migration-history', ...args, '--directory', root)
  expect(JSON.parse(photos.output)).toMatchObject({ complete: true, mode: 'dry-run' })
  expect(JSON.parse(migrations.output)).toMatchObject({ consistent: true, mode: 'read-only' })
  expect(photos.output + migrations.output).not.toContain('test-only')
  expect(fetchReport).toHaveBeenCalledTimes(2)
  for (const [url, init] of fetchReport.mock.calls) {
    expect(String(url)).toBe('https://api.supabase.com/v1/projects/' + project + '/database/query/read-only')
    expect(init?.redirect).toBe('error')
  }
})

it('reports the dependency graph of all installed features without contacting external services', async () => {
  const result = await run('check-architecture')
  expect(result.code).toBe(0)
  expect(result.error).toBe('')
  for (const entry of readdirSync('src/features', { withFileTypes: true })) {
    if (entry.isDirectory()) expect(result.output).toContain(entry.name + '→')
  }
  expect(fetchReport).not.toHaveBeenCalled()
})

it('accepts a recorded historical data difference only if both SQL versions and the name still match', async () => {
  const file = save('history.json', history)
  const inspect = () => run('check-migration-history', '--snapshot', file, '--directory', root)
  const digest = (sql: string) => createHash('sha256').update(sql).digest('hex')
  const local = 'select 2;'
  save('20260101000000_test.sql', local)
  const entry = { name: 'test', appliedHash: digest('select 1;'), localHash: digest(local) }
  const record = (value: typeof entry) => save('production-data-history.json', { [history[0].version]: value })
  record(entry)
  const result = await inspect()
  expect(result.code).toBe(0)
  expect(JSON.parse(result.output)).toMatchObject({ consistent: true, results: [{ status: 'historical-data' }] })
  for (const mismatch of [{ name: 'other' }, { appliedHash: digest('select 3;') }, { localHash: digest('select 4;') }]) {
    record({ ...entry, ...mismatch })
    const invalid = await inspect()
    expect(invalid.code).toBe(2)
    expect(JSON.parse(invalid.output)).toMatchObject({ consistent: false, results: [{ status: 'sql-mismatch' }] })
  }
  expect(fetchReport).not.toHaveBeenCalled()
})

it.each(['audit-photo-storage', 'check-migration-history'] as const)('%s hides a non-Error transport rejection', async command => {
  fetchReport.mockRejectedValueOnce('private transport detail')
  const result = await run(command, '--live', '--project-ref', project)
  expect(result.code).toBe(1)
  expect(result.output).toBe('')
  expect(result.error).toBe('読み取りに失敗しました。')
})

it('uses the repository migration directory when no override is supplied', async () => {
  const result = await run('check-migration-history', '--snapshot', save('history.json', history))
  expect(result.code).toBe(2)
  expect(result.output).toContain('20261106190542')
  expect(fetchReport).not.toHaveBeenCalled()
})

it('fails the PR job for an event without a comparison target', async () => {
  vi.stubEnv('GITHUB_EVENT_PATH', save('event.json', { action: 'edited' }))
  const result = await run('check-pr-conventions')
  expect(result.code).toBe(1)
  expect(result.output).toContain('::error title=履歴を確認できません')
})

it('writes the palette for the current project and reports its size', async () => {
  mkdirSync(join(root, 'src'))
  save('src/colors.css', '/* 背景 */\n--surface: #fefefe; /* 表面 */')
  vi.spyOn(process, 'cwd').mockReturnValue(root)
  const result = await run('colors')
  expect(result.code).toBe(0)
  expect(result.output).toContain('配色 1 項目')
  expect(readFileSync(join(root, 'artifacts.local/colors.html'), 'utf8')).toContain('#fefefe')
})
