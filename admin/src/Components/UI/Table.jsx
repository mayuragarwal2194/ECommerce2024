/* eslint-disable react/prop-types */
import Card from './Card';

const ROW_VARIANT_CLASSES = {
  standard: '',
  interactive: 'hover:bg-surface-muted/50 transition-colors',
};

export const Table = ({
  children,
  className = '',
  containerClassName = '',
  ...props
}) => (
  <Card className={`overflow-hidden ${containerClassName}`}>
    <div className="overflow-x-auto">
      <table className={`w-full border-collapse text-left ${className}`} {...props}>
        {children}
      </table>
    </div>
  </Card>
);

export const TableHeader = ({ children, className = '', ...props }) => (
  <thead
    className={`border-b border-border bg-surface-muted/70 text-text-muted ${className}`}
    {...props}
  >
    {children}
  </thead>
);

export const TableBody = ({ children, className = '', ...props }) => (
  <tbody className={`divide-y divide-border ${className}`} {...props}>
    {children}
  </tbody>
);

export const TableRow = ({
  children,
  variant = 'standard',
  className = '',
  ...props
}) => {
  const variantClass = ROW_VARIANT_CLASSES[variant] ?? ROW_VARIANT_CLASSES.standard;

  return (
    <tr className={`${variantClass} ${className}`.trim()} {...props}>
      {children}
    </tr>
  );
};

export const TableHead = ({
  children,
  numeric = false,
  className = '',
  ...props
}) => (
  <th
    scope="col"
    className={`px-4 py-3 type-label-md uppercase text-text-muted whitespace-nowrap ${
      numeric ? 'text-right' : ''
    } ${className}`.trim()}
    {...props}
  >
    {children}
  </th>
);

export const TableCell = ({
  children,
  numeric = false,
  className = '',
  ...props
}) => (
  <td
    className={`px-4 py-3.5 type-body-md text-text-primary ${
      numeric ? 'text-right tabular-nums' : ''
    } ${className}`.trim()}
    {...props}
  >
    {children}
  </td>
);

export default Table;
