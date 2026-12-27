import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { ClientDatabase } from '../../src/shared/lib/clientDatabase'

// Keep the SDK's other properties intact. An unexpected network call must fail locally.
export function testClient<DB = ClientDatabase>(overrides: Partial<Record<keyof SupabaseClient<DB>, object>>) {
  const client = createClient<DB>('https://test.invalid', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async () => { throw new Error('Unexpected Supabase request') } },
  })
  for (const [key, value] of Object.entries(overrides)) Object.defineProperty(client, key, { value })
  return client
}
