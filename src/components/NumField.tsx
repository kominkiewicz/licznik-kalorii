export default function NumField({
  label,
  value,
  onChange,
  suffix,
  autoFocus,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  suffix?: string
  autoFocus?: boolean
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="field-input">
        <input
          inputMode="decimal"
          value={value}
          autoFocus={autoFocus}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  )
}
