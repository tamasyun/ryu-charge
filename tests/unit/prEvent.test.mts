import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { checkEvent } from '../../scripts/check-pr-conventions.mts'

// CI の浅い履歴・開発ブランチの件名に依存せず、Git の NUL 区切り出力を再現する。
const git = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ execFileSync: git }))

let dir: string
const base = { sha: '1'.repeat(40) }
const head = { sha: '2'.repeat(40), ref: 'test/21-history' }
const pr = { base, head, draft: true, title: 'test: 履歴を検証' }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ryu-pr-'))
  git.mockReset()
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

function check(event: unknown) {
  const file = join(dir, 'event.json')
  writeFileSync(file, JSON.stringify(event))
  return checkEvent(file)
}

it('rejects malformed event data and invalid commit identifiers before reading Git history', () => {
  expect(() => checkEvent(undefined)).toThrow('GITHUB_EVENT_PATH')
  for (const event of [null, {}, { pull_request: null }, ...[
    { title: 42 }, { body: {} }, { draft: 'true' }, { base: null }, { head: null },
    { head: { ...head, ref: [] } }, { head: { ...head, sha: '--all' } }, { base: { sha: [base.sha] } },
    { base: { sha: 'abc' } }, { head: { ...head, sha: 42 } },
  ].map(overrides => ({ pull_request: { ...pr, ...overrides } }))]) {
    expect(check(event)).toBe(1)
  }
  expect(git).not.toHaveBeenCalled()
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining('履歴を確認できません'))
})

it('checks the requested revision range and reports every nonconforming subject without printing raw text', () => {
  git.mockReturnValueOnce('feat: 新規追加\0test: テスト追加\0')
  expect(check({ pull_request: { ...pr, body: null } })).toBe(0)
  expect(git).toHaveBeenCalledWith('git', ['log', '--no-merges', '--format=%s', '-z', base.sha + '..' + head.sha],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  git.mockReturnValueOnce('incorrect\0::warning::private\0')
  expect(check({ pull_request: { ...pr, draft: false, body: null } })).toBe(1)
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining('2 件のコミット'))
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining('関連 Issue'))
  expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('private'))
})
