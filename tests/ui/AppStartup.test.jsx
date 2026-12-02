// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AppStartup from '../../src/components/AppStartup'
import { AppErrorBoundary } from '../../src/components/StartupError'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

it('shows missing or invalid public configuration before the app is loaded', () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'invalid')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
  render(<AppStartup />)
  const message = screen.getByRole('alert').textContent
  expect(message).toContain('VITE_SUPABASE_URL')
  expect(message).toContain('VITE_SUPABASE_PUBLISHABLE_KEY')
})

it('recovers from a render error by remounting the app content', () => {
  let fail = true
  function Content() {
    if (fail) throw new Error('temporary render error')
    return <p>地図を表示しました</p>
  }
  render(<AppErrorBoundary><Content /></AppErrorBoundary>, { onCaughtError() {} })
  expect(screen.getByRole('alert').textContent).toContain('画面を表示できませんでした')
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'もう一度表示' }))
  expect(screen.getByText('地図を表示しました')).toBeTruthy()
})
