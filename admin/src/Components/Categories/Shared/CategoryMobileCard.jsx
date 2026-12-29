/* eslint-disable react/prop-types */
import { Badge } from '../../UI';
import { CategoryRowActions, CategoryThumbnail } from './categoryCells';

const STATUS_META = {
  active: { label: 'Active', variant: 'success' },
  archived: { label: 'Archived', variant: 'warning' },
  trashed: { label: 'Trashed', variant: 'error' },
};

const CategoryMobileCard = ({
  name,
  image,
  relationshipContent,
  isActive = true,
  status,
  hasChildren = false,
  isExpanded = false,
  onToggleExpand,
  onAddChild,
  onEdit,
  onArchive,
  onTrash,
  onRestore,
  onPermanentDelete,
  onDelete,
}) => {
  const resolvedStatus =
    status && STATUS_META[status] ? status : isActive ? 'active' : 'archived';
  const statusMeta = STATUS_META[resolvedStatus] || STATUS_META.active;

  return (
    <article className="rounded-lg border border-border bg-surface p-3.5">
      <div className="flex items-start gap-3">
        <CategoryThumbnail src={image} alt={name} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                {hasChildren && onToggleExpand && (
                  <button
                    type="button"
                    onClick={onToggleExpand}
                    aria-expanded={isExpanded}
                    aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${name}`}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-muted hover:bg-surface-muted hover:text-text-primary cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      {isExpanded ? 'expand_more' : 'chevron_right'}
                    </span>
                  </button>
                )}
                <h3 className="truncate type-title-sm text-text-primary">{name}</h3>
              </div>
              {relationshipContent && (
                <div className="mt-1 min-w-0">{relationshipContent}</div>
              )}
            </div>
            <div className="flex items-center gap-1">
              {onAddChild && (
                <button
                  type="button"
                  onClick={onAddChild}
                  title={`Add child under ${name}`}
                  aria-label={`Add child under ${name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add
                  </span>
                </button>
              )}
              <CategoryRowActions name={name} onEdit={onEdit} onDelete={onDelete} />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
        <div className="flex items-center gap-1.5">
          <span className="type-body-sm text-text-secondary">Status:</span>
          <Badge variant={statusMeta.variant} dot className="type-label-sm">
            {statusMeta.label}
          </Badge>
        </div>

        {(onArchive || onTrash || onRestore || onPermanentDelete) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onRestore && (
              <button
                type="button"
                onClick={onRestore}
                aria-label={`Restore ${name}`}
                className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 type-label-sm text-text-primary hover:bg-surface-muted cursor-pointer"
              >
                Restore
              </button>
            )}
            {onArchive && (
              <button
                type="button"
                onClick={onArchive}
                aria-label={`Archive ${name}`}
                className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 type-label-sm text-text-secondary hover:bg-surface-muted hover:text-text-primary cursor-pointer"
              >
                Archive
              </button>
            )}
            {onTrash && (
              <button
                type="button"
                onClick={onTrash}
                aria-label={`Move ${name} to Trash`}
                className="inline-flex h-7 items-center gap-1 rounded border border-danger/30 px-2 type-label-sm text-danger hover:bg-danger-soft cursor-pointer"
              >
                Trash
              </button>
            )}
            {onPermanentDelete && (
              <button
                type="button"
                onClick={onPermanentDelete}
                aria-label={`Permanently delete ${name}`}
                className="inline-flex h-7 items-center gap-1 rounded border border-danger/40 bg-danger-soft/50 px-2 type-label-sm text-danger hover:bg-danger-soft cursor-pointer"
              >
                Delete Forever
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};

export default CategoryMobileCard;
