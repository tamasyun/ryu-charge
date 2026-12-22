function Icon({ children, filled = false }) {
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

export function StarIcon({ filled }) {
  return <Icon filled={filled}>
    <path d="m12 2 3 6.5 7 .9-5.2 4.9 1.4 7-6.2-3.5-6.2 3.5 1.4-7L2 9.4l7-.9Z" />
  </Icon>
}
