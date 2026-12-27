import { detailPhoto } from '../../../../tests/support/detailPhoto'
import { preparePhoto } from '../changeRequests'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Requests from '../Requests'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

function mount(missingReceipt = false) {
  const original = window.fetch.bind(window)
  const submissions: Request[] = []
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.origin === location.origin) return original(req)
    if (url.origin !== 'https://browser-test.invalid') throw new Error('Unexpected origin')
    if (url.pathname.endsWith('/submit_change_request')) {
      submissions.push(req)
      if (missingReceipt) return Response.json(null)
      if (submissions.length === 1) return Response.json({ message: 'target_changed' }, { status: 400 })
      return Response.json('req')
    }
    return Response.json([])
  })
  const outlet = { id: 'o', user_id: 'owner', location_detail: '窓側', ac_ports: null, created_at: '' }
  const room = { id: 'r', user_id: 'owner', floor: 2, name: '講義室', location_detail: '', created_at: '', outlets: [outlet] }
  const building = { id: 'b', name: '本館', latitude: 26, longitude: 127, rooms: [room] }
  render(<Requests initial={{ kind: 'other', action: 'other' }} admin={false} userId="student"
    busy={false} setBusy={vi.fn()} refresh={vi.fn()} buildings={[building]} />)
  return submissions
}

it('previews a converted photo and retains the request after a rejected outlet correction', async () => {
  const submissions = mount()
  fill(/申請対象/, 'outlet')
  fill(/^建物/, 'b')
  fill(/^教室/, 'r')
  fill(/^コンセント/, 'o')
  fill(/リクエスト内容/, 'position')
  expect(screen.getByText('現在の値 窓側')).toBeTruthy()
  fill(/リクエスト内容/, 'ports')
  fill(/変更後の内容/, '0')
  fill(/変更理由/, ' 現地確認 ')
  const file = new File([await (await fetch('/tests/fixtures/metadata.png')).blob()], 'room.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText(/写真（任意/), { target: { files: [file] } })
  click('内容を確認する')
  expect((await screen.findByAltText('添付写真')).getAttribute('src')).toMatch(/^data:image\//)
  expect(screen.getByText('未確認 → 0')).toBeTruthy()
  expect(submissions).toHaveLength(0)
  click('申請する')
  expect((await screen.findByRole('alert')).textContent).toContain('対象が変更')
  click('入力に戻る')
  fill(/変更後の内容/, '2')
  click('内容を確認する')
  await screen.findByText('未確認 → 2')
  click('申請する')
  await screen.findByText('申請を受け付けました。')
  expect(await submissions[1].json()).toEqual({
    p_action: 'ports', p_kind: 'outlet', p_target: 'o', p_reason: '現地確認', p_proposed: '2', p_photo: expect.stringMatching(/^data:image\//),
  })
})

it('clears the proposed value when switching a rename request to a new building', async () => {
  const submissions = mount()
  fill(/申請対象/, 'building')
  fill(/リクエスト内容/, 'name')
  fill(/^建物/, 'b')
  expect(screen.getByText('現在の値 本館')).toBeTruthy()
  fill(/変更後の内容/, '旧館')
  fill(/リクエスト内容/, 'add')
  expect(screen.queryByLabelText(/^建物/)).toBeNull()
  expect(screen.getByLabelText<HTMLInputElement>('新しい建物名').value).toBe('')
  fill(/新しい建物名/, '新館')
  fill(/場所・追加理由/, '東側')
  click('内容を確認する')
  await screen.findByText('新館')
  click('申請する')
  await screen.findByRole('alert')
  expect(await submissions[0].json()).toMatchObject({ p_target: null, p_action: 'add', p_proposed: '新館', p_photo: null })
  click('項目選択に戻る')
  expect(screen.getByRole('button', { name: 'リクエスト履歴' })).toBeTruthy()
})

it('returns from empty request history to the menu without submitting the abandoned form', async () => {
  const submissions = mount()
  click('項目選択に戻る')
  click('リクエスト履歴')
  await screen.findByText('該当する申請はありません。')
  click('項目選択に戻る')
  expect(screen.getByRole('button', { name: 'リクエスト履歴' })).toBeTruthy()
  expect(submissions).toHaveLength(0)
})

it.each(['abort', 'error', 'load'])('rejects the attachment when the file reader signals %s with no data', async event => {
  const file = new File([await (await fetch('/tests/fixtures/metadata.png')).blob()], 'photo.png', { type: 'image/png' })
  vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementationOnce(function (this: FileReader) {
    this.dispatchEvent(new ProgressEvent(event))
  })
  await expect(preparePhoto(file)).rejects.toThrow('写真を読み込めませんでした')
})

it('rejects a valid high-detail photo above the request attachment limit after conversion', async () => {
  await expect(preparePhoto(await detailPhoto(1400))).rejects.toThrow('1MBを超えています')
}, 15000)

it('keeps an untargeted request editable when the server returns no receipt', async () => {
  const submissions = mount(true)
  click('項目選択に戻る')
  click('建物情報')
  fill(/申請対象/, 'other')
  fill(/申請内容・理由/, '入口の案内を確認してください')
  fireEvent.change(screen.getByLabelText(/写真（任意/), { target: { files: [] } })
  click('内容を確認する')
  await screen.findByRole('button', { name: '申請する' })
  click('申請する')
  click('申請する')
  await screen.findByText('受付番号を取得できませんでした。')
  expect(submissions).toHaveLength(1)
  expect(await submissions[0].json()).toMatchObject({ p_target: null, p_kind: 'other', p_photo: null })
  click('入力に戻る')
  expect(screen.getByLabelText<HTMLTextAreaElement>(/申請内容・理由/).value).toBe('入口の案内を確認してください')
  click('項目選択に戻る')
  click('その他')
  expect(screen.getByLabelText<HTMLTextAreaElement>(/申請内容・理由/).value).toBe('')
})

it('shows pending status and prevents edits and navigation while a request is being submitted', () => {
  render(<Requests initial={{ kind: 'other', action: 'other' }} admin={false} userId="student"
    busy setBusy={vi.fn()} refresh={vi.fn()} buildings={[]} />)
  expect(screen.getByRole('status').textContent).toBe('処理中…')
  expect(screen.getByLabelText(/申請内容・理由/).matches(':disabled')).toBe(true)
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '項目選択に戻る' }).disabled).toBe(true)
})
