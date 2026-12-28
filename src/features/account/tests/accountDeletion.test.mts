import { expect, test } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { supabase } from '../../../data/supabase'
import { createAccountDeletionService } from '../accountDeletion'
import { authFailure } from '../authFailure'

const deletion = createAccountDeletionService(supabase)

test('refuses malformed codes and incomplete final confirmation before invoking deletion', () => {
  for (const code of ['1234567', '123456789', '1234567a', '１２３４５６７８']) {
    expect(() => deletion.verifyCode(code)).toThrow('8桁')
  }
  expect(() => deletion.remove('', '削除する')).toThrow('最終確認')
  expect(() => deletion.remove('a'.repeat(64), '削除する ')).toThrow('最終確認')
  expect(() => deletion.remove('proof', '削除する ')).toThrow('最終確認')
  expect(requests).toHaveLength(0)
})

test('reports only structured error fields from the deletion service', async () => {
  reply({ message: '確認が必要です。', code: 400 }, 400)
  await expect(deletion.status()).rejects.toMatchObject({ message: '確認が必要です。', code: undefined })
  reply({ message: { detail: 'private' }, code: 'expired' }, 403)
  await expect(deletion.verifyCode('12345678')).rejects.toMatchObject({
    message: expect.stringContaining('削除用のサーバー'), code: 'expired',
  })
  reply(null, 400)
  await expect(deletion.status()).rejects.toThrow('削除用のサーバー')
  expect(await requests[1].json()).toEqual({ action: 'verify', code: '12345678' })
})

test('does not surface arbitrary authentication errors or mistake them for a retry status', () => {
  for (const value of [null, 'sensitive', { message: 21, status: '429', code: true }]) {
    expect(authFailure(value)).toEqual({ message: '処理に失敗しました。', status: undefined, code: '' })
  }
})

test('validates successful deletion responses at the SDK boundary', async () => {
  for (const data of [null, 'success', {}, { pending: 'false' }]) {
    reply(data)
    await expect(deletion.status()).rejects.toThrow('削除状態')
  }
  for (const proof of [null, 'a'.repeat(63), 'A'.repeat(64), 'a'.repeat(65)]) {
    reply({ proof })
    await expect(deletion.verifyCode('12345678')).rejects.toThrow('本人確認')
  }
  reply(null)
  await expect(deletion.verifyCode('12345678')).rejects.toThrow('本人確認')
  reply({})
  await expect(deletion.verifyCode('12345678')).rejects.toThrow('本人確認')
  const proof = 'ab12'.repeat(16)
  for (const data of [null, {}, { deleted: 'false' }, { deleted: 1 }, { deleted: false }]) {
    reply(data)
    await expect(deletion.remove(proof, '削除する')).rejects.toThrow('削除結果')
  }
  reply({ pending: false })
  await expect(deletion.status()).resolves.toEqual({ pending: false })
  reply({ proof })
  await expect(deletion.verifyCode('12345678')).resolves.toEqual({ proof })
  reply({ deleted: true })
  await expect(deletion.remove(proof, '削除する')).resolves.toEqual({ deleted: true })
})

test('falls back to a safe message when a rejected deletion request has no readable error body', async () => {
  reply('unreadable', 500)
  await expect(deletion.status()).rejects.toThrow('削除用のサーバー')
  await expect(deletion.status()).rejects.toThrow('削除用のサーバー')
  expect(requests).toHaveLength(2)
})
