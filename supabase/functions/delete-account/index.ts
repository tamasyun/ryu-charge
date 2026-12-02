import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { readDeleteAccountConfig } from './config.js'
import { createDeleteAccountHandler } from './handler.js'

const { supabaseUrl, allowedOrigins, publicKey, serviceKey } = readDeleteAccountConfig(name => Deno.env.get(name))

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient(supabaseUrl, serviceKey, options)
Deno.serve(createDeleteAccountHandler({
  admin, supabaseUrl, allowedOrigins,
  createVerifier: () => createClient(supabaseUrl, publicKey, options),
}))
