/* eslint-disable react/prop-types */
const CategoryToggleSwitch = ({
  id,
  label,
  description,
  checked = false,
  onChange,
  disabled = false,
}) => (
  <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
    <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
      <span className="block type-label-lg text-text-primary">{label}</span>
      {description && (
        <span className="mt-0.5 block type-body-sm text-text-secondary">
          {description}
        </span>
      )}
    </label>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-primary' : 'border border-border-strong bg-surface-muted'
      }`}
    >
      <span
        className={`mt-0.5 ml-0.5 inline-block h-5 w-5 rounded-full transition-transform ${
          checked ? 'translate-x-5 bg-primary-fg' : 'translate-x-0 bg-text-muted'
        }`}
      />
    </button>
  </div>
);

export default CategoryToggleSwitch;
