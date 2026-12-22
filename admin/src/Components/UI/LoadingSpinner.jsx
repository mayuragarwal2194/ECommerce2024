/* eslint-disable react/prop-types */
const SIZE_CLASSES = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
  lg: 'h-8 w-8 border-[3px]',
};

const LoadingSpinner = ({ size = 'md', label, className = '' }) => {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`inline-block animate-spin rounded-full border-current border-t-transparent ${sizeClass}`}
      />
      {label ? (
        <span className="type-body-md text-text-secondary">{label}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </span>
  );
};

export default LoadingSpinner;
