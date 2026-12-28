import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import PhotoViewer from '../PhotoViewer'

afterEach(cleanup)

it('opens the chosen photo, switches slides and closes the gallery', async () => {
  const { rerender } = render(<PhotoViewer photos={[]} />)
  expect(screen.queryByRole('button')).toBeNull()
  rerender(<PhotoViewer photos={[
    { id: 'one', src: '/tests/fixtures/metadata.png', alt: '入口' },
    { src: '/tests/fixtures/oriented.webp', alt: '机' },
  ]} />)
  fireEvent.click(screen.getByLabelText('机を全画面表示'))
  const dialog = await screen.findByRole('dialog', { name: '机' })
  fireEvent.click(await screen.findByRole('button', { name: '前の写真' }, { timeout: 5000 }))
  await waitFor(() => expect(screen.getByRole('dialog', { name: '入口' })).toBe(dialog))
  fireEvent.click(screen.getByLabelText('写真を閉じる'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

it('shows a readable error without paging controls for a single broken image', async () => {
  render(<PhotoViewer photos={[{ src: 'data:image/png;base64,AAAA', alt: '窓際' }]} />)
  fireEvent.click(screen.getByLabelText('窓際を全画面表示'))
  expect((await screen.findByRole('alert')).textContent).toContain('読み込めません')
  expect(screen.queryByRole('button', { name: /前の写真|次の写真/ })).toBeNull()
})

it('updates the accessible title when the selected photo is removed during refresh', async () => {
  const first = { id: 'first', src: '/tests/fixtures/metadata.png', alt: '入口' }
  const second = { id: 'second', src: '/tests/fixtures/oriented.webp', alt: '机' }
  const view = render(<PhotoViewer photos={[first, second]} />)
  fireEvent.click(screen.getByLabelText('机を全画面表示'))
  await screen.findByRole('dialog', { name: '机' })
  view.rerender(<PhotoViewer photos={[first]} />)
  await screen.findByRole('dialog', { name: '入口' })
  expect(screen.queryByLabelText('机を全画面表示')).toBeNull()
  fireEvent.click(screen.getByLabelText('写真を閉じる'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
