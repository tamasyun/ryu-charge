import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { argumentsFor, isMain, isRecord, printReport, readOnlyQuery, readSnapshot } from './lib/read-only.mts'

export const MIGRATIONS_QUERY = 'SELECT version, name, statements FROM supabase_migrations.schema_migrations ORDER BY version;'
const normalize = (sql: string) => sql.replace(/\r\n/g, '\n').trim()
const hash = (sql: string) => createHash('sha256').update(normalize(sql)).digest('hex')

export async function checkMigrations(applied: unknown, directory: string) {
  if (!Array.isArray(applied) || !applied.length) throw new Error('適用履歴が空または未取得です。')
  const historical = await readSnapshot(join(directory, 'production-data-history.json')).catch((error: unknown) => {
    if (isRecord(error) && error.code === 'ENOENT') return {}
    throw error
  })
  if (!isRecord(historical)) throw new Error('本番固有の履歴ファイルが不正です。')
  const local = new Map<string, { name: string; file: string; sql: string }>()
  for (const file of await readdir(directory)) {
    const match = /^(\d{14})_(.+)\.sql$/.exec(file)
    if (!match) continue
    if (local.has(match[1])) throw new Error(`マイグレーション番号が重複しています: ${match[1]}`)
    local.set(match[1], { name: match[2], file, sql: await readFile(join(directory, file), 'utf8') })
  }
  const versions = new Set<string>()
  const results = []
  for (const row of applied) {
    if (!isRecord(row) || typeof row.version !== 'string' || !/^\d{14}$/.test(row.version) ||
        typeof row.name !== 'string' || !Array.isArray(row.statements) || !row.statements.length ||
        !row.statements.every(sql => typeof sql === 'string') || versions.has(row.version)) {
      throw new Error('適用履歴が不完全・重複しています。')
    }
    versions.add(row.version)
    const file = local.get(row.version)
    const appliedHash = hash(row.statements.join('\n\n'))
    const localHash = file ? hash(file.sql) : null
    const entry = historical[row.version]
    const knownHistory = isRecord(entry) && entry.name === row.name && entry.appliedHash === appliedHash && entry.localHash === localHash
    let status = 'match'
    if (!file) status = 'missing-local'
    else if (file.name !== row.name) status = 'name-mismatch'
    else if (localHash !== appliedHash) status = knownHistory ? 'historical-data' : 'sql-mismatch'
    results.push({ version: row.version, name: row.name, file: file?.file ?? null, status, appliedHash, localHash })
  }
  for (const [version, file] of local) if (!versions.has(version)) results.push({ version, name: file.name, file: file.file, status: 'not-applied' })
  return {
    mode: 'read-only', scope: 'migration-history-only', generatedAt: new Date().toISOString(),
    notice: '履歴の比較のみです。履歴外の手動DDLや、空DBからの再構築可能性は別途確認が必要です。',
    consistent: results.every(row => ['match', 'historical-data'].includes(row.status)), applied: applied.length, results,
  }
}

if (isMain(import.meta.url)) {
  try {
    const args = argumentsFor(`適用履歴の番号・名前・SQLを照合するだけの読取専用コマンドです。実行・修復はしません。
node scripts/check-migration-history.mts --snapshot FILE [--directory DIR] [--output NEW_FILE]
SUPABASE_ACCESS_TOKENを設定後:
node scripts/check-migration-history.mts --live --project-ref REF [--directory DIR] [--output NEW_FILE]
FILEは[{version,name,statements:[SQL]}]。既定DIRはsupabase/migrations。`, { directory: { type: 'string' } })
    if (args) {
      const applied = args.snapshot ? await readSnapshot(args.snapshot) : await readOnlyQuery(args['project-ref'], MIGRATIONS_QUERY)
      const report = await checkMigrations(applied, typeof args.directory === 'string' ? args.directory : 'supabase/migrations')
      await printReport(report, args.output)
      if (!report.consistent) process.exitCode = 2
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : '読み取りに失敗しました。')
    process.exitCode = 1
  }
}
