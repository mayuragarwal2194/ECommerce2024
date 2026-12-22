/* eslint-disable react/prop-types */
const Card = ({ children, className = '', ...props }) => (
  <div
    className={`rounded-lg border border-border bg-surface ${className}`}
    {...props}
  >
    {children}
  </div>
);

export const CardHeader = ({ children, className = '', ...props }) => (
  <div
    className={`border-b border-border px-5 py-4 ${className}`}
    {...props}
  >
    {children}
  </div>
);

export const CardContent = ({ children, className = '', ...props }) => (
  <div className={`p-5 ${className}`} {...props}>
    {children}
  </div>
);

export const CardFooter = ({ children, className = '', ...props }) => (
  <div
    className={`border-t border-border px-5 py-4 ${className}`}
    {...props}
  >
    {children}
  </div>
);

export default Card;
