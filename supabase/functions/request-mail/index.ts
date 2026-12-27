import type { Database } from '../../../src/shared/lib/database.types.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { createMailHandler } from './handler.ts'

const secretKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default
const supabaseUrl = Deno.env.get('SUPABASE_URL')
if (!supabaseUrl || typeof secretKey !== 'string' || !secretKey) throw new Error('Missing mail server configuration')
const client = createClient<Database>(supabaseUrl, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

Deno.serve(createMailHandler({
  client,
  secret: Deno.env.get('REQUEST_CRON_SECRET'),
  appUrl: Deno.env.get('REQUEST_APP_URL'),
  from: Deno.env.get('REQUEST_MAIL_FROM'),
  apiKey: Deno.env.get('RESEND_API_KEY'),
}))
