/* eslint-disable react/prop-types */
import { useId } from 'react';

const Textarea = ({
  label,
  id: providedId,
  error,
  helperText,
  rows = 3,
  className = '',
  containerClassName = '',
  required = false,
  disabled = false,
  ...props
}) => {
  const generatedId = useId();
  const textareaId = providedId || generatedId;
  const errorId = error ? `${textareaId}-error` : undefined;
  const helperId = helperText && !error ? `${textareaId}-helper` : undefined;
  const describedBy = errorId || helperId;

  return (
    <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
      {label && (
        <label
          htmlFor={textareaId}
          className="type-label-lg text-text-primary cursor-pointer"
        >
          {label}
          {required && <span className="text-danger ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      <textarea
        id={textareaId}
        rows={rows}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        className={`ui-control w-full rounded-md border bg-input px-3 py-2 type-body-md text-text-primary placeholder:text-placeholder transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:border-ring disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed ${
          error ? 'border-danger focus-visible:border-danger focus-visible:ring-danger/20' : 'border-input-border'
        } ${className}`}
        {...props}
      />
      {error && (
        <p id={errorId} className="type-body-sm text-danger" role="alert">
          {error}
        </p>
      )}
      {!error && helperText && (
        <p id={helperId} className="type-body-sm text-text-muted">
          {helperText}
        </p>
      )}
    </div>
  );
};

export default Textarea;
