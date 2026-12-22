/* eslint-disable react/prop-types */
const ErrorAlert = ({ title = 'Something went wrong', message, onRetry, onDismiss, className = '' }) => {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-lg border border-danger/30 bg-danger-soft p-4 type-body-md text-danger ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <i className="ri-error-warning-line text-lg text-danger shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          {title && <p className="type-title-sm text-danger">{title}</p>}
          <p className="type-body-sm text-danger">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-danger/30 bg-surface px-2.5 py-1 type-label-md text-danger hover:bg-danger/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
          >
            Retry
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="rounded-md p-1 text-danger hover:bg-danger/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
          >
            <i className="ri-close-line text-base" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};

export default ErrorAlert;
