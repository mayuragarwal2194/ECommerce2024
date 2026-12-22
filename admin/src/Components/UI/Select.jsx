/* eslint-disable react/prop-types */
import { useId } from 'react';

const Select = ({
  label,
  id: providedId,
  error,
  helperText,
  children,
  className = '',
  containerClassName = '',
  required = false,
  disabled = false,
  ...props
}) => {
  const generatedId = useId();
  const selectId = providedId || generatedId;
  const errorId = error ? `${selectId}-error` : undefined;
  const helperId = helperText && !error ? `${selectId}-helper` : undefined;
  const describedBy = errorId || helperId;

  return (
    <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
      {label && (
        <label
          htmlFor={selectId}
          className="type-label-lg text-text-primary cursor-pointer"
        >
          {label}
          {required && <span className="text-danger ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      <select
        id={selectId}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        className={`ui-control h-10 w-full rounded-md border bg-input px-3 type-body-md text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:border-ring disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed ${
          error ? 'border-danger focus-visible:border-danger focus-visible:ring-danger/20' : 'border-input-border'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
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

export default Select;
