// JSON の解析エラーには設定値の一部が含まれ得るため、呼び出し元には値を返さない。
export function defaultKey(raw: string | undefined, prefix: 'sb_publishable_' | 'sb_secret_') {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw ?? '{}')
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || !('default' in parsed)) return null
  const key = parsed.default
  if (typeof key !== 'string' || !key.startsWith(prefix) || key.length <= prefix.length) return null
  return key
}
