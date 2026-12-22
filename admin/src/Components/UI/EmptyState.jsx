/* eslint-disable react/prop-types */
const EmptyState = ({
  icon = 'ri-inbox-line',
  title = 'No items found',
  description,
  action,
  className = '',
}) => (
  <div
    className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface px-6 py-12 text-center ${className}`}
  >
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text-muted">
      <i className={`${icon} text-2xl`} aria-hidden="true" />
    </div>
    <h3 className="type-title-sm text-text-primary">{title}</h3>
    {description && (
      <p className="mt-1 max-w-sm type-body-md text-text-secondary">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export default EmptyState;
