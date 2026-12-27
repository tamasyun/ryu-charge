type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null

// Keep Supabase's existing storage key so already signed-in users stay signed in.
export function createAuthStorage(storageKey: string, localStorage: Store, sessionStorage: Store) {
  let keepSignedIn = true
  let preferenceSelected = false
  const memory = new Map<string, string>()

  function read(storage: Store, key: string) {
    try {
      return storage?.getItem(key) ?? null
    } catch {
      return null
    }
  }

  function write(storage: Store, key: string, value: string) {
    try {
      storage?.setItem(key, value)
      return Boolean(storage)
    } catch {
      return false
    }
  }

  function remove(storage: Store, key: string) {
    try {
      storage?.removeItem(key)
    } catch {
      // A blocked storage area must not prevent signing out of this tab.
    }
  }

  return {
    setKeepSignedIn(value: boolean) {
      keepSignedIn = value
      preferenceSelected = true
    },
    storage: {
      getItem(key: string) {
        const cached = memory.get(key)
        if (cached !== undefined) return cached

        if (key === storageKey) {
          const tabSession = read(sessionStorage, key)
          if (tabSession !== null) {
            if (!preferenceSelected) keepSignedIn = false
            return tabSession
          }
          const savedSession = read(localStorage, key)
          if (savedSession !== null) {
            if (!preferenceSelected) keepSignedIn = true
            return savedSession
          }
          return null
        }

        const preferred = keepSignedIn ? localStorage : sessionStorage
        const other = keepSignedIn ? sessionStorage : localStorage
        return read(preferred, key) ?? read(other, key)
      },
      setItem(key: string, value: string) {
        const preferred = keepSignedIn ? localStorage : sessionStorage
        const other = keepSignedIn ? sessionStorage : localStorage
        if (write(preferred, key, value)) {
          memory.delete(key)
        } else {
          memory.set(key, value)
        }
        remove(other, key)
      },
      removeItem(key: string) {
        memory.delete(key)
        remove(localStorage, key)
        remove(sessionStorage, key)
      },
    },
  }
}
