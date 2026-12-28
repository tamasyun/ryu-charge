export function getEnvironmentErrors(env: ImportMetaEnv) {
  const errors: string[] = []
  try {
    const url = new URL(env.VITE_SUPABASE_URL)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new Error()
  } catch {
    errors.push('VITE_SUPABASE_URL に Supabase の URL を設定してください。')
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!key || key.startsWith('sb_secret_')) {
    errors.push('VITE_SUPABASE_PUBLISHABLE_KEY に公開用のキーを設定してください。')
  }
  return errors
}
