export const NICKNAME_MAX_LENGTH = 20

export function normalizeNickname(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function isValidNickname(value: unknown) {
  const nickname = normalizeNickname(value)
  return nickname.length > 0 &&
    Array.from(nickname).length <= NICKNAME_MAX_LENGTH &&
    !/\p{Cc}/u.test(nickname)
}

export function authorLabel({ author_nickname, author_faculty }: { author_nickname?: string | null; author_faculty?: string | null }) {
  const nickname = normalizeNickname(author_nickname)
  if (!nickname) return '投稿者不明'
  return author_faculty ? `${nickname}（${author_faculty}）` : nickname
}
