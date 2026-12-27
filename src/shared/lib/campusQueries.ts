export function campusKey(userId: string | null, ...parts: unknown[]) {
  return ['campus', userId, ...parts]
}
