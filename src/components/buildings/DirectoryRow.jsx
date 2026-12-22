export default function DirectoryRow({ children, onClick, label, descriptionId }) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-label={label} aria-describedby={descriptionId}>
        <span className="directory-row-content">{children}</span>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>
      </button>
    </li>
  )
}
