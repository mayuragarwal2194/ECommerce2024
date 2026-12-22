/* eslint-disable react/prop-types */
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './Table';

const ALIGN_CLASSES = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

const resolveRowKey = (row, index, rowKey) => {
  if (typeof rowKey === 'function') {
    return rowKey(row, index);
  }
  if (typeof rowKey === 'string' && row?.[rowKey] !== undefined) {
    return row[rowKey];
  }
  return index;
};

const DataTable = ({
  columns = [],
  data = [],
  rowKey = '_id',
  emptyState = null,
  rowVariant = 'interactive',
  getRowProps,
  withCard = true,
  className = '',
  containerClassName = '',
  ariaLabel,
}) => {
  if (!data || data.length === 0) {
    return emptyState || null;
  }

  const tableContent = (
    <>
      <TableHeader>
        <TableRow>
          {columns.map((col) => {
            const alignClass = ALIGN_CLASSES[col.align] || '';
            return (
              <TableHead
                key={col.key}
                className={`normal-case ${alignClass} ${col.headerClassName || ''}`.trim()}
              >
                {col.header}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((row, rowIndex) => {
          const key = resolveRowKey(row, rowIndex, rowKey);
          const extraRowProps = getRowProps ? getRowProps(row, rowIndex) : {};
          return (
            <TableRow key={key} variant={rowVariant} {...extraRowProps}>
              {columns.map((col) => {
                const alignClass = ALIGN_CLASSES[col.align] || '';
                const content = col.render ? col.render(row, rowIndex) : row?.[col.key];
                return (
                  <TableCell
                    key={col.key}
                    className={`${alignClass} ${col.cellClassName || ''}`.trim()}
                  >
                    {content}
                  </TableCell>
                );
              })}
            </TableRow>
          );
        })}
      </TableBody>
    </>
  );

  if (withCard) {
    return (
      <Table
        className={className}
        containerClassName={containerClassName}
        aria-label={ariaLabel}
      >
        {tableContent}
      </Table>
    );
  }

  return (
    <div className={`overflow-x-auto ${containerClassName}`.trim()}>
      <table
        className={`w-full border-collapse text-left ${className}`.trim()}
        aria-label={ariaLabel}
      >
        {tableContent}
      </table>
    </div>
  );
};

export default DataTable;
