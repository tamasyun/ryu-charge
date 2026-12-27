import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { demoAccount } from '../../../data/demo/account'
import ReviewForm from '../ReviewForm'

afterEach(() => {
  cleanup()
  demoAccount.signOut()
  vi.restoreAllMocks()
})

function mount(canPost = true) {
  const saved = vi.fn()
  const draft = createRef<{ saving: boolean; hasChanges: () => boolean }>()
  render(<ReviewForm draftRef={draft} roomId="r" roomName="実習室" canPost={canPost} onSubmitted={saved} />)
  const submit = screen.getByRole('button', { name: '投稿する' })
  const form = submit.closest('form')
  if (!form) throw new Error('フォームがありません')
  return { saved, draft, submit, form }
}

it('prevents a direct submission after posting permission is lost', () => {
  const { saved, form } = mount(false)
  fireEvent.submit(form)
  expect(screen.getByRole('alert').textContent).toContain('大学メール')
  expect(saved).not.toHaveBeenCalled()
})

it('requires a rating, accepts 500 characters and explains a duplicate from the server', async () => {
  const send = vi.spyOn(window, 'fetch').mockImplementation(async () =>
    Response.json({ code: '23505', message: 'duplicate' }, { status: 409 }))
  const { saved, draft, form } = mount()
  expect(draft.current?.hasChanges()).toBe(false)
  fireEvent.submit(form)
  fireEvent.click(screen.getByLabelText('5つ星'))
  const comment = screen.getByRole('textbox')
  fireEvent.change(comment, { target: { value: '字'.repeat(501) } })
  fireEvent.submit(form)
  expect(send).not.toHaveBeenCalled()
  fireEvent.change(comment, { target: { value: '字'.repeat(500) } })
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect((await screen.findByRole('alert')).textContent).toContain('すでにレビュー')
  expect(send).toHaveBeenCalledTimes(1)
  expect(saved).not.toHaveBeenCalled()
  expect(draft.current?.saving).toBe(false)
})

it('recovers from an unreadable photo, releases the preview and saves only the selected replacement', async () => {
  demoAccount.signIn()
  const { saved, draft, submit } = mount()
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  const input = screen.getByLabelText('写真（任意）')
  const select = (file: File) => fireEvent.change(input, { target: { files: [file] } })
  select(new File([], 'empty.png', { type: 'image/png' }))
  await screen.findByRole('alert')
  expect(submit.matches(':disabled')).toBe(true)
  const photo = new File([await (await fetch('/tests/fixtures/metadata.png')).blob()], 'image.png', { type: 'image/png' })
  select(photo)
  const preview = await screen.findByAltText('プレビュー')
  expect(draft.current?.hasChanges()).toBe(true)
  fireEvent.click(screen.getByText('写真を削除'))
  expect(revoke).toHaveBeenCalledWith(preview.getAttribute('src'))
  expect(draft.current?.hasChanges()).toBe(false)
  select(photo)
  await screen.findByAltText('プレビュー')
  fireEvent.click(screen.getByLabelText('5つ星'))
  fireEvent.click(submit)
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
  expect(demoAccount.rows('reviews')).toMatchObject([{ rating: 5, comment: null, image_url: expect.stringMatching(/^data:image\//) }])
})

it('stores the review against the exact uploaded URL and clears its recovery entry', async () => {
  const input = new File([await (await fetch('/tests/fixtures/metadata.png')).blob()], 'photo.png', { type: 'image/png' })
  const original = window.fetch.bind(window)
  const calls: Request[] = []
  const key = 'ryu-charge:photo-recovery'
  const previous = localStorage.getItem(key)
  try {
    localStorage.removeItem(key)
    vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
      const req = new Request(input, init)
      const url = new URL(req.url)
      if (url.origin === location.origin) return original(req)
      calls.push(req)
      if (url.pathname.includes('/storage/v1/object/')) return Response.json({ Id: 'img', Key: url.pathname })
      if (url.pathname.endsWith('/room_reviews')) return Response.json(await req.clone().json())
      throw new Error('Unexpected endpoint')
    })
    const { saved, submit } = mount()
    fireEvent.change(screen.getByLabelText('写真（任意）'), { target: { files: [input] } })
    await screen.findByAltText('プレビュー')
    fireEvent.click(screen.getByLabelText('4つ星'))
    const remove = screen.getByText('写真を削除')
    act(() => {
      submit.click()
      remove.click()
    })
    expect(screen.getByAltText('プレビュー')).toBeTruthy()
    await waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(calls.map(req => req.method)).toEqual(['POST', 'POST'])
    const url = calls[0].url.replace('/object/', '/object/public/')
    expect(url).toContain('/review-images/reviews/')
    expect(await calls[1].json()).toEqual([{ room_id: 'r', rating: 4, comment: null, image_url: url }])
    expect(localStorage.getItem(key)).toBe('[]')
  } finally {
    if (previous === null) localStorage.removeItem(key)
    else localStorage.setItem(key, previous)
  }
})

it.each([true, false])('discards a cancelled photo even when conversion finishes late (valid=%s)', async valid => {
  const blob = await (await fetch('/tests/fixtures/metadata.png')).blob()
  const old = new File([blob], 'old.png', { type: 'image/png' })
  const pending = Promise.withResolvers<ArrayBuffer>()
  const reading = vi.spyOn(old, 'arrayBuffer').mockReturnValue(pending.promise)
  const create = vi.spyOn(URL, 'createObjectURL')
  const { draft, saved } = mount()
  const input = screen.getByLabelText('写真（任意）')
  fireEvent.change(input, { target: { files: [] } })
  expect(draft.current?.hasChanges()).toBe(false)
  fireEvent.change(input, { target: { files: [old] } })
  await waitFor(() => expect(reading).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByText('写真を削除'))
  expect(draft.current?.hasChanges()).toBe(false)
  const next = new File([blob], 'replacement.png', { type: 'image/png' })
  fireEvent.change(input, { target: { files: [next] } })
  if (valid) pending.resolve(await blob.arrayBuffer())
  else pending.reject(new Error('old photo failed'))
  const preview = await screen.findByAltText('プレビュー')
  const files = create.mock.calls.flatMap(([item]) => item instanceof File ? [item.name] : [])
  expect(files).toHaveLength(1)
  expect(files[0]).toMatch(/^replacement\./)
  expect(preview.getAttribute('src')).toMatch(/^blob:/)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(saved).not.toHaveBeenCalled()
})

it('shows an existing photo without a replacement input and keeps the draft on an API failure', async () => {
  const onSubmitted = vi.fn()
  const review = { id: 'p', rating: 4, comment: '元のコメント', user_id: 'u', created_at: '2026-01-01',
    image_url: '/tests/fixtures/metadata.png' }
  const original = window.fetch.bind(window)
  const writes: Request[] = []
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    if (new URL(req.url).origin === location.origin) return original(req)
    writes.push(req)
    return Response.json({ code: '42501', message: 'denied' }, { status: 403 })
  })
  render(<ReviewForm roomId="r" roomName="実習室" canPost review={review} onSubmitted={onSubmitted} />)
  expect(screen.getByAltText('投稿済みのレビュー写真').getAttribute('src')).toBe(review.image_url)
  expect(screen.queryByLabelText('写真（任意）')).toBeNull()
  const input = screen.getByRole<HTMLTextAreaElement>('textbox')
  fireEvent.change(input, { target: { value: '訂正' } })
  fireEvent.click(screen.getByText('保存する'))
  await screen.findByText('レビューを保存できませんでした。')
  expect(writes.map(req => req.method)).toEqual(['PATCH'])
  expect(input.value).toBe('訂正')
  expect(onSubmitted).not.toHaveBeenCalled()
})

it('clears an unusable preview if the browser rejects its object URL without an Error', async () => {
  const { saved, submit, draft } = mount()
  fireEvent.click(screen.getByRole('button', { name: '5つ星' }))
  const blob = await (await fetch('/tests/fixtures/metadata.png')).blob()
  const file = new File([blob], 'preview.png', { type: 'image/png' })
  const create = URL.createObjectURL.bind(URL)
  vi.spyOn(URL, 'createObjectURL').mockImplementation(value => {
    if (value instanceof File && value.name.startsWith('preview.')) throw null
    return create(value)
  })
  fireEvent.change(screen.getByLabelText('写真（任意）'), { target: { files: [file] } })
  expect((await screen.findByRole('alert')).textContent).toContain('写真を読み込めませんでした')
  expect(screen.queryByAltText('プレビュー')).toBeNull()
  expect(submit.matches(':disabled')).toBe(true)
  expect(saved).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('写真を削除'))
  expect(submit.matches(':disabled')).toBe(false)
  expect(draft.current?.saving).toBe(false)
})
