// @vitest-environment jsdom
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { act } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useMediaQuery } from './useMediaQuery'

function Layout() {
  return <span>{useMediaQuery('(max-width: 640px)') ? 'mobile' : 'desktop'}</span>
}

it('hydrates the fallback without a mismatch and synchronizes changes until unmount', async () => {
  const container = document.createElement('div')
  container.innerHTML = renderToString(<Layout />)
  expect(container.textContent).toBe('desktop')
  const media = Object.assign(new EventTarget(), { matches: true })
  const unsubscribe = vi.spyOn(media, 'removeEventListener')
  vi.stubGlobal('matchMedia', () => media)
  const onRecoverableError = vi.fn()
  try {
    const root = hydrateRoot(container, <Layout />, { onRecoverableError })
    try {
      await act(async () => {})
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(container.textContent).toBe('mobile')
      media.matches = false
      act(() => { media.dispatchEvent(new Event('change')) })
      expect(container.textContent).toBe('desktop')
    } finally {
      act(() => root.unmount())
    }
    expect(unsubscribe).toHaveBeenCalledWith('change', expect.any(Function))
  } finally {
    vi.unstubAllGlobals()
  }
})
