export default function DirectoryRow({ children, onClick, label, descriptionId, current }: React.PropsWithChildren<{
  onClick: () => void
  label?: string
  descriptionId?: string
  current?: boolean
}>) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-label={label} aria-describedby={descriptionId} aria-current={current || undefined}>
        <span className="directory-row-content">{children}</span>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
      </button>
    </li>
  )
}
