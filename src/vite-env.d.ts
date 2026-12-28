// 起動時の値そのものは AppStartup で検証する。
interface ViteTypeOptions {
  strictImportMetaEnv: true
}

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string
  readonly VITE_TURNSTILE_SITE_KEY?: string
}
