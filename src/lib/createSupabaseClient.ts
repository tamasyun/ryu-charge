import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

export const createProjectClient = createClient<Database>
