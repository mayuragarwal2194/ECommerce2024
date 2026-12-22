/* eslint-disable react/prop-types */
import { useState } from 'react';
import { API_URL } from '../../../Services/api';
import StitchIcon from '../../../assets/icons/StitchIcon';
import { Badge } from '../../UI';

const normalizeCategoryImageUrl = (imagePath) => {
  if (!imagePath || typeof imagePath !== 'string') return null;
  if (/^https?:\/\//i.test(imagePath)) return imagePath;
  const normalized = imagePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return normalized ? `${API_URL}/${normalized}` : null;
};

const THUMB_SIZE_CLASSES = {
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
};

export const CategoryThumbnail = ({ src, alt, size = 'md' }) => {
  const [hasError, setHasError] = useState(false);
  const sizeClass = THUMB_SIZE_CLASSES[size] || THUMB_SIZE_CLASSES.md;
  const resolvedUrl = !hasError ? normalizeCategoryImageUrl(src) : null;

  if (!resolvedUrl) {
    return (
      <div
        className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-text-muted`}
        aria-hidden="true"
      >
        <StitchIcon name="category" className="h-5 w-5" />
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt || 'Category'}
      onError={() => setHasError(true)}
      className={`${sizeClass} shrink-0 rounded-lg border border-border bg-surface-muted object-cover object-top`}
    />
  );
};

export const CategoryNameCell = ({ name, image, subtitle }) => (
  <div className="flex items-center gap-3 min-w-0">
    <CategoryThumbnail src={image} alt={name} size="md" />
    <div className="min-w-0">
      <span className="block truncate type-title-sm text-text-primary">{name}</span>
      {subtitle && (
        <span className="block truncate type-body-sm text-text-secondary">{subtitle}</span>
      )}
    </div>
  </div>
);

export const MegaMenuBadge = ({ enabled, className = '' }) => (
  <Badge variant={enabled ? 'success' : 'neutral'} className={className}>
    {enabled ? 'Enabled' : 'Disabled'}
  </Badge>
);

export const NavbarVisibilityBadge = ({ visible, className = '' }) => (
  <Badge variant={visible ? 'info' : 'neutral'} className={className}>
    {visible ? 'Visible' : 'Hidden'}
  </Badge>
);

export const CategoryRowActions = ({ name, onEdit, onDelete }) => (
  <div className="flex items-center justify-end gap-1">
    {onEdit && (
      <button
        type="button"
        aria-label={`Edit ${name}`}
        title={`Edit ${name}`}
        onClick={onEdit}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        <StitchIcon name="edit" className="h-[15px] w-[15px]" />
      </button>
    )}
    {onDelete && (
      <button
        type="button"
        aria-label={`Delete ${name}`}
        title={`Delete ${name}`}
        onClick={onDelete}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-danger transition-colors hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      >
        <StitchIcon name="delete" className="h-[15px] w-[15px]" />
      </button>
    )}
  </div>
);
