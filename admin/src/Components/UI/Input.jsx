/* eslint-disable react/prop-types */
import { useId } from 'react';

const Input = ({
  label,
  id: providedId,
  error,
  helperText,
  leadingIcon,
  className = '',
  containerClassName = '',
  required = false,
  disabled = false,
  ...props
}) => {
  const generatedId = useId();
  const inputId = providedId || generatedId;
  const errorId = error ? `${inputId}-error` : undefined;
  const helperId = helperText && !error ? `${inputId}-helper` : undefined;
  const describedBy = errorId || helperId;
  const isFileInput = props.type === 'file';
  const hasLeadingIcon = Boolean(leadingIcon) && !isFileInput;

  const inputElement = (
    <input
      id={inputId}
      required={required}
      disabled={disabled}
      aria-invalid={Boolean(error) || undefined}
      aria-describedby={describedBy}
      className={`ui-control h-10 w-full rounded-md border bg-input px-3 type-body-md text-text-primary placeholder:text-placeholder transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:border-ring disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-not-allowed ${
        hasLeadingIcon ? 'pl-9' : ''
      } ${
        error ? 'border-danger focus-visible:border-danger focus-visible:ring-danger/20' : 'border-input-border'
      } ${className}`}
      {...props}
    />
  );

  return (
    <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
      {label && (
        <label
          htmlFor={inputId}
          className="type-label-lg text-text-primary cursor-pointer"
        >
          {label}
          {required && <span className="text-danger ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      {hasLeadingIcon ? (
        <div className="relative flex items-center">
          <span
            className="pointer-events-none absolute left-3 inline-flex items-center text-text-muted"
            aria-hidden="true"
          >
            {typeof leadingIcon === 'string' ? (
              <i className={`${leadingIcon} text-base`} />
            ) : (
              leadingIcon
            )}
          </span>
          {inputElement}
        </div>
      ) : (
        inputElement
      )}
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

export default Input;
