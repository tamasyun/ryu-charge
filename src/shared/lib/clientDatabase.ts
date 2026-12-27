import type { Database, TablesInsert } from './database.types'

// BEFORE INSERT が旧形式の曜日・時刻を補う。新形式で許可された列だけを送る。
type Public = Database['public']
type Tables = Public['Tables']
type AccessInsert = Required<Pick<TablesInsert<'room_access_posts'>, 'room_id' | 'periods'>>
type AccessTable = Omit<Tables['room_access_posts'], 'Insert'> & { Insert: AccessInsert }

// 新規建物の申請には対象 ID がなく、添付も任意。RPC は明示的な null を受け取る。
type Functions = Public['Functions']
type Submit = Functions['submit_change_request']
type RequestArgs = Omit<Submit['Args'], 'p_target' | 'p_photo'> & {
  p_target: string | null
  p_photo?: string | null
}

export type ClientDatabase = Omit<Database, 'public'> & {
  public: Omit<Public, 'Tables' | 'Functions'> & {
    Tables: Omit<Tables, 'room_access_posts'> & { room_access_posts: AccessTable }
    Functions: Omit<Functions, 'submit_change_request'> & {
      submit_change_request: Omit<Submit, 'Args'> & { Args: RequestArgs }
    }
  }
}
