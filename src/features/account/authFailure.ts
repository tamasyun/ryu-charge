export function authFailure(value: unknown) {
  const error = value && typeof value === 'object' ? value : {}
  return {
    code: 'code' in error && typeof error.code === 'string' ? error.code : '',
    status: 'status' in error && typeof error.status === 'number' ? error.status : undefined,
    message: 'message' in error && typeof error.message === 'string' ? error.message : '処理に失敗しました。',
  }
}
