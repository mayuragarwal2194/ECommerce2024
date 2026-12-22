/* eslint-disable react/prop-types */
const VARIANT_CLASSES = {
  neutral: 'bg-surface-muted text-text-muted border-border',
  success: 'bg-success-soft text-on-success-soft border-success/25',
  warning: 'bg-warning-soft text-on-warning-soft border-warning/25',
  error: 'bg-danger-soft text-on-danger-soft border-danger/25',
  info: 'bg-info-soft text-on-info-soft border-info/25',
};

const DOT_CLASSES = {
  neutral: 'bg-text-muted',
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-danger',
  info: 'bg-info',
};

const Badge = ({
  children,
  variant = 'neutral',
  dot = false,
  numeric = false,
  className = '',
  ...props
}) => {
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral;
  const dotClass = DOT_CLASSES[variant] || DOT_CLASSES.neutral;
  const shapeClass = numeric ? 'min-w-5 justify-center px-2 tabular-nums' : 'px-2.5';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 type-label-md ${shapeClass} ${variantClass} ${className}`}
      {...props}
    >
      {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />}
      {children}
    </span>
  );
};

export default Badge;
