import { demoSession } from './session.ts'

export async function loadDemoAccount() {
  return (await import('./account.ts')).demoAccount
}

export async function loadActiveDemoAccount() {
  const check = demoSession.capture()
  const account = await loadDemoAccount()
  check()
  return account
}
