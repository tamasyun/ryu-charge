import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkMigrations } from '../../scripts/check-migration-history.mts'

test('migration audit detects SQL drift, missing files, and unapplied local versions without executing SQL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ryu-migrations-'))
  try {
    const applied = [{ version: '20261106072239', name: 'secure', statements: ['SELECT 1;'] }]
    assert.equal((await checkMigrations(applied, dir)).results[0].status, 'missing-local')
    await writeFile(join(dir, '20261106072239_secure.sql'), 'SELECT 1;\n')
    assert.equal((await checkMigrations(applied, dir)).consistent, true)
    await writeFile(join(dir, '20261106072239_secure.sql'), 'SELECT 2;\n')
    assert.equal((await checkMigrations(applied, dir)).results[0].status, 'sql-mismatch')
    await writeFile(join(dir, '20261107000000_future.sql'), 'SELECT 3;\n')
    assert.equal((await checkMigrations(applied, dir)).results.at(-1)?.status, 'not-applied')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('production-only history requires the recorded name and both exact SQL fingerprints', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ryu-migrations-'))
  try {
    const version = '20261107044452', name = 'production_data'
    const file = join(dir, `${version}_${name}.sql`)
    const local = 'SELECT 1;', original = 'UPDATE posts SET author = 1;'
    const hash = (sql: string) => createHash('sha256').update(sql).digest('hex')
    await writeFile(file, local)
    await writeFile(join(dir, 'production-data-history.json'), JSON.stringify({
      [version]: { name, appliedHash: hash(original), localHash: hash(local) },
    }))
    const applied = [{ version, name, statements: [original] }]
    const report = await checkMigrations(applied, dir)
    assert.equal(report.consistent, true)
    assert.equal(report.results[0].status, 'historical-data')
    assert.equal((await checkMigrations([{ ...applied[0], name: 'renamed' }], dir)).results[0].status, 'name-mismatch')
    assert.equal((await checkMigrations([{ ...applied[0], statements: ['UPDATE posts SET author = 2;'] }], dir)).consistent, false)
    await writeFile(file, 'SELECT 2;')
    assert.equal((await checkMigrations(applied, dir)).consistent, false)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
