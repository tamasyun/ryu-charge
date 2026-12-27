import { createClient } from '@supabase/supabase-js'
import type { ClientDatabase } from './clientDatabase'

export const createProjectClient = createClient<ClientDatabase>
