function readDefaultKey(readEnv, name, prefix) {
  let key
  try {
    key = JSON.parse(readEnv(name) ?? '{}')?.default
  } catch {
    throw new Error(`${name} must contain a JSON object with a default API key`)
  }
  if (typeof key !== 'string' || !key.startsWith(prefix) || key.length <= prefix.length) {
    throw new Error(`${name} is missing the default API key`)
  }
  return key
}

/** @param {(name: string) => string | undefined} readEnv */
export function readDeleteAccountConfig(readEnv) {
  const supabaseUrl = readEnv('SUPABASE_URL')
  const allowedOrigins = (readEnv('ACCOUNT_ALLOWED_ORIGINS') ?? '').split(',').map(value => value.trim()).filter(Boolean)
  if (!allowedOrigins.length && supabaseUrl === 'https://gpamidyeyyprvahxloyd.supabase.co') {
    allowedOrigins.push('https://ryu-charge.vercel.app')
  }
  if (!supabaseUrl || !allowedOrigins.length) throw new Error('Account deletion server configuration is incomplete')

  return {
    supabaseUrl,
    allowedOrigins,
    publicKey: readDefaultKey(readEnv, 'SUPABASE_PUBLISHABLE_KEYS', 'sb_publishable_'),
    serviceKey: readDefaultKey(readEnv, 'SUPABASE_SECRET_KEYS', 'sb_secret_'),
  }
}
