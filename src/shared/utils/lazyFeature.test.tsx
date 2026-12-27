// @vitest-environment jsdom
import { Suspense } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { lazyFeature } from './lazyFeature'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('defers the chunk failure warning until the dialog opens and provides manual reload', async () => {
  const Dialog = lazyFeature<{ open: boolean }>(async () => { throw new Error('chunk unavailable') })
  const view = (open: boolean) => <Suspense fallback={<span>読み込み中</span>}><Dialog open={open} /></Suspense>
  const { rerender } = render(view(true))
  await screen.findByRole('alert')
  rerender(view(false))
  expect(screen.queryByRole('alert')).toBeNull()
  rerender(view(true))
  const reload = vi.fn()
  vi.stubGlobal('window', new Proxy(window, {
    get(target, key) {
      return key === 'location' ? { reload } : Reflect.get(target, key, target)
    },
  }))
  fireEvent.click(screen.getByText('ページを再読み込み'))
  expect(reload).toHaveBeenCalledTimes(1)
})

it('reports a failed inline feature without requiring dialog props', async () => {
  const Inline = lazyFeature(async () => { throw new Error('offline') })
  render(<Suspense fallback={null}><Inline /></Suspense>)
  expect((await screen.findByRole('alert')).textContent).toContain('読み込めません')
})
