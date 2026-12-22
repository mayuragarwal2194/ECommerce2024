/* eslint-disable react/prop-types */
import StitchIcon from '../../assets/icons/StitchIcon';
import {
  Badge,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../UI';

const STOCK_BADGE_VARIANT = {
  'In Stock': 'success',
  'Low Stock': 'warning',
  'Out of Stock': 'error',
};

const formatPrice = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? `$${num.toFixed(2)}` : '—';
};

const ProductTable = ({ products, onView, onEdit, onDelete }) => (
  <div className="overflow-x-auto">
    <table className="w-full border-collapse text-left">
      <TableHeader>
        <TableRow>
          <TableHead className="normal-case">Product</TableHead>
          <TableHead className="normal-case">Product ID</TableHead>
          <TableHead className="normal-case">Category</TableHead>
          <TableHead className="normal-case">Price</TableHead>
          <TableHead className="normal-case">Stock Status</TableHead>
          <TableHead className="normal-case text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((prod) => {
          const badgeVariant = STOCK_BADGE_VARIANT[prod.stockStatus] || 'neutral';
          const variantLabel = prod.variantCount === 1 ? 'variant' : 'variants';

          return (
            <TableRow key={prod.key} variant="interactive">
              <TableCell>
                <div className="flex items-center gap-3">
                  {prod.image ? (
                    <img
                      src={prod.image}
                      alt={prod.name}
                      className="h-11 w-11 shrink-0 rounded border border-border object-cover object-top"
                    />
                  ) : (
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-border bg-surface-muted text-text-muted"
                      aria-hidden="true"
                    >
                      <span className="material-symbols-outlined text-[20px]">inventory_2</span>
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="block truncate type-title-sm text-text-primary">
                      {prod.name}
                    </span>
                    <span className="block type-body-sm text-text-secondary">
                      {prod.variantCount} {variantLabel} · {prod.stock} in stock
                    </span>
                  </div>
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="type-mono-md text-text-primary tabular-nums">
                  {prod.sku || prod.id}
                </span>
              </TableCell>
              <TableCell className="text-text-muted">
                <span className="type-body-md text-text-muted">{prod.category}</span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="type-body-md text-text-primary tabular-nums">
                  {formatPrice(prod.price)}
                </span>
                {prod.originalPrice ? (
                  <span className="ml-1.5 type-body-sm text-text-secondary line-through tabular-nums">
                    {formatPrice(prod.originalPrice)}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <Badge variant={badgeVariant} dot>
                  {prod.stockStatus}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    aria-label={`View ${prod.name}`}
                    title="View product details"
                    onClick={() => onView(prod)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <StitchIcon name="eye" className="h-[18px] w-[18px]" />
                  </button>
                  {onEdit && (
                    <button
                      type="button"
                      aria-label={`Edit ${prod.name}`}
                      disabled={prod.isDemo}
                      title={prod.isDemo ? 'Demo product — add a real product to edit' : `Edit ${prod.name}`}
                      onClick={() => !prod.isDemo && onEdit(prod)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer"
                    >
                      <StitchIcon name="edit" className="h-[15px] w-[15px]" />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      aria-label={`Delete ${prod.name}`}
                      disabled={prod.isDemo}
                      title={prod.isDemo ? 'Demo product — add a real product to delete' : `Delete ${prod.name}`}
                      onClick={() => !prod.isDemo && onDelete(prod)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent cursor-pointer"
                    >
                      <StitchIcon name="delete" className="h-[15px] w-[15px]" />
                    </button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </table>
  </div>
);

export default ProductTable;
