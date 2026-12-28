import type { SessionUser, Profile } from '../auth'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClientDatabase as Database } from '../../shared/lib/clientDatabase'
import { isUniversityEmail } from '../auth'
import { isValidNickname, normalizeNickname } from '../../shared/utils/nickname.ts'
import { loadActiveDemoAccount, loadDemoAccount } from '../../data/demo/load'
import { demoSession, isDemoEmail } from '../../data/demo/session.ts'

// 認証直後は公開プロフィールの初期値を取得できないことがある。
type ProfileUser = Omit<SessionUser, 'user_metadata'> & { user_metadata?: SessionUser['user_metadata'] }

const profileFields = 'id, nickname, faculty_id, faculty:academic_units(name)'

function requireFaculty(id: unknown): asserts id is string {
  if (typeof id !== 'string' || !id.trim()) throw new Error('所属学部を選択してください。')
}

// クライアントを受け取り、ログインと新規登録で同じ送信・検証処理を使う。
export function createAccountService(client: SupabaseClient<Database>) {
  async function fetchProfile(userId: string) {
    const { data, error } = await client.from('profiles')
      .select(profileFields).eq('id', userId).maybeSingle()
    if (error) throw error
    return data
  }

  async function initializeProfile(user: Pick<SessionUser, 'id' | 'email'>, value: unknown, facultyId: unknown) {
    requireFaculty(facultyId)
    const nickname = normalizeNickname(value)
    if (!isUniversityEmail(user?.email) || !isValidNickname(nickname)) {
      throw new Error('ニックネームを1〜20文字で入力してください。')
    }
    // 同じメールで再登録した場合や別タブと競合した場合も、既存の名前を守る。
    const { error } = await client.from('profiles').upsert(
      { id: user.id, nickname, faculty_id: facultyId },
      { onConflict: 'id', ignoreDuplicates: true },
    )
    if (error) throw error
    const profile = await fetchProfile(user.id)
    if (!profile?.faculty_id) throw new Error('プロフィールを保存できませんでした。もう一度お試しください。')
    return profile
  }

  return {
    async signInDemo() { return (await loadDemoAccount()).signIn() },
    async sendCode({ email, mode, nickname, facultyId, captchaToken }: {
      email: string; mode: unknown; nickname?: string; facultyId?: unknown; captchaToken?: string
    }) {
      if (mode !== 'login' && mode !== 'signup') throw new Error('認証方法を確認してください。')
      const normalizedEmail = email.trim().toLowerCase()
      if (isDemoEmail(normalizedEmail)) throw new Error('デモ用のアドレスにはメールを送信しません。ログインからお進みください。')
      if (!isUniversityEmail(normalizedEmail)) {
        throw new Error('琉球大学のメールアドレスのみ利用できます。')
      }
      if (mode === 'signup' && !isValidNickname(nickname)) {
        throw new Error('ニックネームを1〜20文字で入力してください。')
      }
      const options: { shouldCreateUser: boolean; data?: { nickname: string; faculty_id: string }; captchaToken?: string } = { shouldCreateUser: mode === 'signup' }
      if (mode === 'signup') {
        requireFaculty(facultyId)
        options.data = { nickname: normalizeNickname(nickname), faculty_id: facultyId }
      }
      if (captchaToken) options.captchaToken = captchaToken
      const { error } = await client.auth.signInWithOtp({ email: normalizedEmail, options })
      if (error) throw error
      return normalizedEmail
    },

    async verifyCode({ email, code }: { email: string; code: string }) {
      if (isDemoEmail(email)) throw new Error('デモアカウントに認証コードは不要です。')
      if (!/^\d{8}$/.test(code)) throw new Error('8桁の認証コードを入力してください。')
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw error
      return data
    },

    async updateNickname(user: SessionUser, value: string) {
      const nickname = normalizeNickname(value)
      if (demoSession.isUser(user) && isValidNickname(nickname)) return (await loadActiveDemoAccount()).updateNickname(nickname)
      if (!user?.id || !isUniversityEmail(user.email) || !isValidNickname(nickname)) {
        throw new Error('ニックネームを1〜20文字で入力してください。')
      }
      const { data, error } = await client.from('profiles').update({ nickname })
        .eq('id', user.id).select(profileFields).single()
      if (error) throw error
      return data
    },

    async updateFaculty(user: SessionUser, faculty: { id: string; name: string }) {
      requireFaculty(faculty?.id)
      if (demoSession.isUser(user)) return (await loadActiveDemoAccount()).updateFaculty(faculty)
      if (!user?.id || !isUniversityEmail(user.email)) throw new Error('ログインしてください。')
      const { data, error } = await client.from('profiles').update({ faculty_id: faculty.id })
        .eq('id', user.id).select(profileFields).single()
      if (error) throw error
      return data
    },

    async registerInitialPasskey(user: SessionUser) {
      if (isDemoEmail(user?.email)) return false
      // 新規登録の完了時だけ呼ぶ。再読込・通常ログインでは呼ばない。
      const profile = await this.loadProfile(user)
      if (!profile?.faculty_id) return false
      const { data: claimed, error } = await client.rpc('claim_initial_passkey_enrollment')
      if (error) throw error
      if (!claimed) return false
      // DBの一度限りの権利を先に消費する。キャンセルやSafariの制限時も自動再試行しない。
      const { error: registrationError } = await client.auth.registerPasskey()
      if (registrationError) throw registrationError
      return true
    },

    async loadProfile(user: ProfileUser): Promise<Profile | null> {
      if (demoSession.isUser(user)) return (await loadActiveDemoAccount()).profile()
      const profile = await fetchProfile(user.id)
      if (profile) return profile
      // メール認証が済んでから公開プロフィールを作る。途中で閉じても再開できる。
      const { nickname, faculty_id: facultyId } = user.user_metadata ?? {}
      if (isUniversityEmail(user.email) && isValidNickname(nickname) && typeof facultyId === 'string' && facultyId.trim()) {
        try {
          return await initializeProfile(user, nickname, facultyId)
        } catch (error) {
          // 登録中に学部一覧が変わり、初期値が拒否された場合は選び直せるようにする。
          if (!error || typeof error !== 'object' || !('code' in error)) throw error
          if (error.code !== '42501' && error.code !== '23503') throw error
        }
      }
      return null
    },

    initializeProfile,
  }
}
