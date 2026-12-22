/* eslint-disable react/prop-types */
import StitchIcon from '../../assets/icons/StitchIcon';
import { Badge, Input } from '../UI';

const computeVariantUnits = (variant) => {
  const sizeEntries = Object.values(variant?.sizeStock || {});
  const sizeTotal = sizeEntries.reduce((sum, val) => sum + (Number(val) || 0), 0);
  if (sizeTotal > 0) return sizeTotal;
  return Number(variant?.quantity) || 0;
};

const getColorSwatchStyle = (colorName) => {
  if (!colorName || typeof CSS === 'undefined' || !CSS.supports) return undefined;
  const trimmed = String(colorName).trim();
  if (trimmed && CSS.supports('color', trimmed)) {
    return { backgroundColor: trimmed };
  }
  return undefined;
};

const VariantCard = ({
  index,
  variant,
  preview,
  availableSizes,
  isExpanded,
  onToggleExpand,
  onRemove,
  onFieldChange,
  onSizeToggle,
  onSizeStockChange,
  onFeaturedFileChange,
  onGalleryFilesChange,
}) => {
  const colorLabel = variant?.attributes?.color?.trim() || `Colorway ${index + 1}`;
  const selectedSizes = Array.isArray(variant?.attributes?.size) ? variant.attributes.size : [];
  const totalUnits = computeVariantUnits(variant);
  const priceDisplay =
    variant?.newPrice !== '' && variant?.newPrice !== null && variant?.newPrice !== undefined
      ? `$${Number(variant.newPrice).toFixed(2)}`
      : null;
  const swatchStyle = getColorSwatchStyle(variant?.attributes?.color);
  const featuredPreview = preview?.variantFeaturedImagePreview || null;
  const galleryPreviews = Array.isArray(preview?.variantGalleryImagesPreview)
    ? preview.variantGalleryImagesPreview
    : [];

  return (
    <article className="overflow-hidden rounded-lg border border-border bg-surface">
      {/* Variant Card Header */}
      <header
        className={`flex items-center justify-between gap-2 px-4 py-3 md:gap-3 md:px-6 md:py-4 ${
          isExpanded ? 'border-b border-border bg-surface-muted' : 'bg-surface'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5 md:gap-3">
          <span
            aria-hidden="true"
            style={swatchStyle}
            className="h-4 w-4 md:h-5 md:w-5 shrink-0 rounded-full border border-border bg-surface-muted"
          />
          <div className="min-w-0 flex-1">
            <h3 className="truncate type-title-sm text-text-primary">
              <span className="hidden md:inline">
                Variant {index + 1} — {colorLabel}
              </span>
              <span className="md:hidden">{colorLabel}</span>
            </h3>
            <span className="hidden md:block truncate type-mono-sm text-text-secondary tabular-nums">
              {variant?.sku ? `SKU: ${variant.sku}` : 'SKU: —'} · {selectedSizes.length}{' '}
              {selectedSizes.length === 1 ? 'size' : 'sizes'} · {totalUnits} units
              {!isExpanded && priceDisplay ? ` · ${priceDisplay}` : ''}
            </span>
            {!isExpanded && (
              <span className="block md:hidden truncate type-mono-sm text-text-secondary tabular-nums">
                {variant?.sku || '—'} · {totalUnits} units
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 md:gap-2">
          {isExpanded && (
            <span className="md:hidden type-mono-sm text-text-muted tabular-nums mr-1">
              {totalUnits} units
            </span>
          )}
          <span className="hidden md:inline-flex">
            <Badge variant={totalUnits > 0 ? 'success' : 'neutral'}>
              {totalUnits > 0 ? 'In Stock' : 'No Stock'}
            </Badge>
          </span>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove Variant ${index + 1}`}
            className="inline-flex h-8 w-8 md:h-auto md:w-auto items-center justify-center gap-1 rounded-md md:px-2.5 md:py-1.5 type-label-md text-danger transition-colors hover:bg-danger-soft cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StitchIcon name="delete" className="h-[15px] w-[15px]" />
            <span className="hidden md:inline">Remove</span>
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? `Collapse Variant ${index + 1}` : `Expand Variant ${index + 1}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-primary transition-colors hover:bg-surface-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {isExpanded ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>
      </header>

      {/* Expandable Variant Body */}
      {isExpanded && (
        <div className="grid grid-cols-1 gap-5 p-4 md:p-6 lg:grid-cols-12 lg:gap-6">
          {/* Left: Variant Fields & Size-Specific Stock */}
          <div className="space-y-5 lg:col-span-8">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Input
                label="Variant SKU"
                id={`variant-sku-${index}`}
                type="text"
                value={variant?.sku ?? ''}
                onChange={onFieldChange('sku', false)}
                placeholder="e.g. MW-KRT-104-IND"
                containerClassName="col-span-2 lg:col-span-1"
                className="type-mono-sm"
                required
              />
              <Input
                label="Color Name"
                id={`variant-color-${index}`}
                type="text"
                value={variant?.attributes?.color ?? ''}
                onChange={onFieldChange('color', true)}
                placeholder="e.g. Deep Indigo"
              />
              <Input
                label="Quantity"
                id={`variant-quantity-${index}`}
                type="number"
                value={variant?.quantity ?? ''}
                onChange={onFieldChange('quantity', false)}
                placeholder="0"
                className="type-mono-md tabular-nums"
                required
              />
              <Input
                label="New Price ($)"
                id={`variant-new-price-${index}`}
                type="number"
                step="0.01"
                value={variant?.newPrice ?? ''}
                onChange={onFieldChange('newPrice', false)}
                placeholder="0.00"
                className="type-mono-md tabular-nums"
                required
              />
              <Input
                label="Old Price ($)"
                id={`variant-old-price-${index}`}
                type="number"
                step="0.01"
                value={variant?.oldPrice ?? ''}
                onChange={onFieldChange('oldPrice', false)}
                placeholder="0.00"
                className="type-mono-md tabular-nums"
              />
            </div>

            {/* Size Selection & Size-Specific Stock */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="type-label-md text-text-primary">
                  Size Selection &amp; Size-Specific Stock
                </span>
                <span className="type-body-sm text-text-secondary tabular-nums">
                  Total Quantity: {totalUnits}
                </span>
              </div>

              {availableSizes.length === 0 ? (
                <p className="rounded-md border border-border bg-surface-muted/40 px-3 py-2.5 type-body-sm text-text-secondary">
                  No sizes configured in catalog.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {availableSizes.map((size) => {
                    const isChecked = selectedSizes.includes(size._id);
                    const labelText = (size.sizeName || '').toUpperCase();
                    return (
                      <div
                        key={size._id}
                        className="flex flex-col gap-2 rounded-md border border-border bg-canvas p-2.5"
                      >
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="type-label-lg text-text-primary">{labelText}</span>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => onSizeToggle(size._id, e.target.checked)}
                            className="ui-control h-4 w-4 rounded border-input-border bg-input accent-brand cursor-pointer"
                          />
                        </label>
                        {isChecked && (
                          <input
                            type="number"
                            aria-label={`Stock for size ${labelText}`}
                            placeholder="0"
                            value={variant?.sizeStock?.[size._id] ?? ''}
                            onChange={(e) => onSizeStockChange(size._id, e.target.value)}
                            className="ui-control h-8 w-full rounded-md border border-input-border bg-input px-2 text-right type-mono-sm text-text-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:border-ring"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Variant Featured & Gallery Images */}
          <div className="space-y-3 lg:col-span-4 lg:border-l lg:border-border lg:pl-6">
            <span className="block type-label-md text-text-primary">
              Variant Featured &amp; Gallery Images
            </span>
            <div className="grid grid-cols-3 gap-2">
              {featuredPreview && (
                <div className="relative aspect-square overflow-hidden rounded-md border border-border bg-surface-muted">
                  <img
                    src={featuredPreview}
                    alt={`Variant ${index + 1} featured preview`}
                    className="h-full w-full object-cover object-top"
                  />
                  <span className="absolute bottom-1 left-1 rounded bg-sidebar/85 px-1.5 py-0.5 type-label-sm text-sidebar-text">
                    Main
                  </span>
                </div>
              )}

              {galleryPreviews.map((src, imgIdx) => (
                <div
                  key={`${index}-gal-${imgIdx}`}
                  className="aspect-square overflow-hidden rounded-md border border-border bg-surface-muted"
                >
                  <img
                    src={src}
                    alt={`Variant ${index + 1} gallery preview ${imgIdx + 1}`}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              ))}

              <label
                htmlFor={`variant-featured-${index}`}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-input-border text-text-secondary transition-colors hover:bg-surface-muted/50 cursor-pointer"
              >
                <StitchIcon name="add" className="h-[18px] w-[18px] text-brand" />
                <span className="type-label-sm text-text-secondary">Main</span>
                <input
                  id={`variant-featured-${index}`}
                  type="file"
                  accept="image/*"
                  onChange={onFeaturedFileChange}
                  className="sr-only"
                />
              </label>

              <label
                htmlFor={`variant-gallery-${index}`}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-input-border text-text-secondary transition-colors hover:bg-surface-muted/50 cursor-pointer"
              >
                <StitchIcon name="add" className="h-[18px] w-[18px] text-brand" />
                <span className="type-label-sm text-text-secondary">
                  <span className="hidden md:inline">Upload</span>
                  <span className="md:hidden">Photo</span>
                </span>
                <input
                  id={`variant-gallery-${index}`}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={onGalleryFilesChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};

export default VariantCard;
