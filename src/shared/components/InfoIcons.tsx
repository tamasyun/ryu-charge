function Icon({ children, filled = false }: React.PropsWithChildren<{ filled?: boolean }>) {
  return (
    <svg className="info-icon" width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true"
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

export function PlugIcon() {
  return <Icon>
    <g transform="rotate(40 12 12)">
      <path d="M9 2v6m6-6v6M5 8h14M6.5 8v4a5.5 5.5 0 0 0 11 0V8M12 17.5V22" />
    </g>
  </Icon>
}

export function ClockIcon() {
  return <Icon><circle cx="12" cy="12" r="9" /><path d="M12 6.5V12l3.5 2" /></Icon>
}

export function StarIcon({ filled }: { filled?: boolean }) {
  return <Icon filled={filled}>
    <path d="m12 2 3 6.5 7 .9-5.2 4.9 1.4 7-6.2-3.5-6.2 3.5 1.4-7L2 9.4l7-.9Z" />
  </Icon>
}

const accountPaths = {
  nickname: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0',
  faculty: 'M2 9l10-5 10 5-10 5ZM6 11v6q6 5 12 0v-6M22 9v7',
  passkeys: 'M13 14a6 6 0 1 0-3-3L3 18v3h4v-3h3v-2ZM16 8h.1',
  requests: 'M11 21H4V3h12v4M8 8h4M8 12h2M13 17l7-7 2 2-7 7-3 1Z',
  admin: 'M12 3 4 6v5q0 6 8 10 8-4 8-10V6ZM9 12l2 2 4-5',
  delete: 'M3 6h18M10 3h4M6 6l1 15h10l1-15M10 10v7M14 10v7',
  logout: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
}

export function AccountIcon({ name }: { name: keyof typeof accountPaths }) {
  return <Icon><path d={accountPaths[name]} /></Icon>
}
