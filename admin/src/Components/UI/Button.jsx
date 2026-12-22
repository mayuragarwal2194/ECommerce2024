/* eslint-disable react/prop-types */
import LoadingSpinner from './LoadingSpinner';

const VARIANT_CLASSES = {
  primary:
    'bg-primary text-primary-fg hover:bg-primary-hover disabled:opacity-50',
  secondary:
    'bg-surface-muted text-text-primary hover:bg-border border border-border disabled:opacity-50',
  outline:
    'bg-surface text-text-primary border border-border hover:bg-surface-muted disabled:opacity-50',
  ghost:
    'bg-transparent text-text-secondary hover:bg-surface-muted hover:text-text-primary disabled:opacity-50',
  destructive:
    'bg-danger text-white hover:opacity-90 disabled:opacity-50',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3 type-label-md gap-1.5 rounded-md',
  md: 'px-4 py-2 type-label-lg gap-2 rounded-md',
  lg: 'h-11 px-5 type-label-lg gap-2 rounded-md',
};

const ICON_ONLY_SIZE_CLASSES = {
  sm: 'h-8 w-8 p-0 type-label-md rounded-md',
  md: 'h-10 w-10 p-0 type-label-lg rounded-md',
  lg: 'h-11 w-11 p-0 type-label-lg rounded-md',
};

const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  iconOnly = false,
  loading = false,
  disabled = false,
  className = '',
  ...props
}) => {
  const isDisabled = disabled || loading;
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary;
  const sizeMap = iconOnly ? ICON_ONLY_SIZE_CLASSES : SIZE_CLASSES;
  const sizeClass = sizeMap[size] || sizeMap.md;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${variantClass} ${sizeClass} ${className}`}
      {...props}
    >
      {loading && <LoadingSpinner size="sm" className="text-current" />}
      {children}
    </button>
  );
};

export default Button;
