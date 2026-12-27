import { defaultKey } from '../_shared/defaultKey.ts'

type ReadEnv = (name: string) => string | undefined

function readDefaultKey(readEnv: ReadEnv, name: string, prefix: Parameters<typeof defaultKey>[1]) {
  const key = defaultKey(readEnv(name), prefix)
  if (!key) throw new Error(`${name} is missing the default API key`)
  return key
}

export function readDeleteAccountConfig(readEnv: ReadEnv) {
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
