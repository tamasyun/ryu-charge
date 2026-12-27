// @vitest-environment jsdom
import { act, screen, fireEvent } from '@testing-library/react'
import * as client from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { getEnvironmentErrors } from './app/startup/clientEnvironment'

vi.mock('react-dom/client', { spy: true })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetModules()
  sessionStorage.clear()
  document.body.replaceChildren()
})

it.each([
  ['https://example.invalid', 'public', 0],
  ['http://localhost:54321', 'public', 0],
  ['http://127.0.0.1:54321', 'public', 0],
  ['http://[::1]:54321', 'public', 0],
  ['http://example.invalid', 'sb_secret_forbidden', 2],
  ['ftp://localhost', 'public', 1],
] as const)('checks protocol and publishable key for %s', (url, key, errors) => {
  expect(getEnvironmentErrors({ ...import.meta.env, VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key })).toHaveLength(errors)
})

it('mounts a configuration warning and prevents reload loops on chunk failure', async () => {
  const mount = document.createElement('div')
  mount.id = 'root'
  document.body.append(mount)
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
  const reload = vi.fn()
  const events = new EventTarget()
  const target = window
  vi.stubGlobal('window', new Proxy(target, {
    get(object, key) {
      if (key === 'location') return { reload }
      if (key === 'addEventListener') return events.addEventListener.bind(events)
      return Reflect.get(object, key, object)
    },
  }))
  const create = vi.mocked(client.createRoot)
  await act(async () => { await import('./main') })
  const root = create.mock.results[0]?.value
  try {
    expect(mount.contains(screen.getByRole('alert'))).toBe(true)
    const fail = () => events.dispatchEvent(new Event('vite:preloadError'))
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    fail()
    expect(sessionStorage.length).toBe(0)
    online.mockReturnValue(true)
    const storage = sessionStorage
    vi.stubGlobal('sessionStorage', {
      getItem: storage.getItem.bind(storage),
      setItem() { throw new DOMException('denied') },
    })
    fail()
    expect(reload).not.toHaveBeenCalled()
    vi.stubGlobal('sessionStorage', storage)
    fail()
    fail()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('ryu-charge:bundle-reload')).toContain('main.tsx')
    fireEvent.click(screen.getByText('ページを再読み込み'))
    expect(reload).toHaveBeenCalledTimes(2)
  } finally {
    act(() => root.unmount())
  }
})

it('reports a missing mount target before attempting to render', async () => {
  await expect(import('./main')).rejects.toThrow('マウント先 #root がありません')
})
