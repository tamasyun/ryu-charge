import type { Database } from '../../../src/shared/lib/database.types.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { readDeleteAccountConfig } from './config.ts'
import { createDeleteAccountHandler } from './handler.ts'

const { supabaseUrl, allowedOrigins, publicKey, serviceKey } = readDeleteAccountConfig(name => Deno.env.get(name))

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient<Database>(supabaseUrl, serviceKey, options)
Deno.serve(createDeleteAccountHandler({
  admin, supabaseUrl, allowedOrigins,
  createVerifier: () => createClient<Database>(supabaseUrl, publicKey, options),
}))
