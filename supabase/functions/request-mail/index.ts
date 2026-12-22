import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { createMailHandler } from './handler.js'

const secretKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default
const client = createClient(Deno.env.get('SUPABASE_URL')!, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

Deno.serve(createMailHandler({
  client,
  secret: Deno.env.get('REQUEST_CRON_SECRET'),
  appUrl: Deno.env.get('REQUEST_APP_URL'),
  from: Deno.env.get('REQUEST_MAIL_FROM'),
  apiKey: Deno.env.get('RESEND_API_KEY'),
}))
