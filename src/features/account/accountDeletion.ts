import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClientDatabase } from '../../shared/lib/clientDatabase'

function validProof(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

export function createAccountDeletionService(client: Pick<SupabaseClient<ClientDatabase>, 'functions'>) {
  async function invoke(body: Record<string, string>) {
    const result = await client.functions.invoke<unknown>('delete-account', { body })
    const error: unknown = result.error
    if (error) {
      let message: string | undefined
      let code: string | undefined
      try {
        const context = isRecord(error) && error.context
        if (isRecord(context) && typeof context.json === 'function') {
          const response: unknown = await context.json()
          if (isRecord(response)) {
            if (typeof response.message === 'string') message = response.message
            if (typeof response.code === 'string') code = response.code
          }
        }
      } catch {
        // 通信失敗時は本文がない。
      }
      const failure = new Error(message ?? '削除用のサーバーに接続できませんでした。しばらく待ってからお試しください。')
      throw Object.assign(failure, { code })
    }
    return result.data
  }
  return {
    async status() {
      const data = await invoke({ action: 'status' })
      if (!isRecord(data) || typeof data.pending !== 'boolean') throw new Error('削除状態を確認できませんでした。')
      return { pending: data.pending }
    },
    verifyCode(code: string) {
      if (!/^\d{8}$/.test(code)) throw new Error('8桁の認証コードを入力してください。')
      return invoke({ action: 'verify', code }).then(data => {
        if (!isRecord(data) || !validProof(data.proof)) throw new Error('本人確認の結果を確認できませんでした。')
        return { proof: data.proof }
      })
    },
    remove(proof: string, confirmation: string) {
      if (!validProof(proof) || confirmation !== '削除する') throw new Error('削除の最終確認を完了してください。')
      return invoke({ action: 'delete', proof, confirmation }).then(data => {
        if (!isRecord(data) || data.deleted !== true) {
          throw new Error('削除結果を確認できませんでした。もう一度お試しください。')
        }
        return { deleted: data.deleted }
      })
    },
  }
}
