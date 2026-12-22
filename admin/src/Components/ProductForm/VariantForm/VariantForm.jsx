/* eslint-disable react/prop-types */
import { useEffect, useRef } from 'react';
import { Badge, Button, Card, CardContent, CardHeader, Input } from '../../UI';

const revokeIfBlobUrl = (url) => {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
};

const VariantForm = ({
  availableSizes,
  variants,
  setVariants,
  variantPreviews,
  setVariantPreviews,
  embedded = false,
  skipUnmountCleanup = false,
}) => {
  const latestPreviewsRef = useRef(variantPreviews);
  const skipUnmountCleanupRef = useRef(skipUnmountCleanup);

  useEffect(() => {
    latestPreviewsRef.current = variantPreviews;
  }, [variantPreviews]);

  useEffect(() => {
    skipUnmountCleanupRef.current = skipUnmountCleanup;
  }, [skipUnmountCleanup]);

  // Clean up remaining blob object URLs on unmount unless parent owns lifecycle
  useEffect(() => {
    return () => {
      if (skipUnmountCleanupRef.current) return;
      (latestPreviewsRef.current || []).forEach((preview) => {
        revokeIfBlobUrl(preview?.variantFeaturedImagePreview);
        (preview?.variantGalleryImagesPreview || []).forEach(revokeIfBlobUrl);
      });
    };
  }, []);

  const handleVariantChange = (index, field, isAttribute = false) => (e) => {
    const value = e.target.value;
    setVariants((prevVariants) =>
      prevVariants.map((variant, i) =>
        i === index
          ? isAttribute
            ? { ...variant, attributes: { ...variant.attributes, [field]: value } }
            : { ...variant, [field]: value }
          : variant
      )
    );
  };

  const handleVariantFileChange = (index, field) => (e) => {
    const file = e.target.files[0];
    const previewURL = file ? URL.createObjectURL(file) : null;

    setVariants((prevVariants) =>
      prevVariants.map((variant, i) =>
        i === index ? { ...variant, [field]: file } : variant
      )
    );

    setVariantPreviews((prevPreviews) =>
      prevPreviews.map((preview, i) => {
        if (i !== index || field !== 'variantFeaturedImage') return preview;
        revokeIfBlobUrl(preview?.variantFeaturedImagePreview);
        return { ...preview, variantFeaturedImagePreview: previewURL };
      })
    );
  };

  const handleVariantGalleryChange = (index) => (e) => {
    const files = Array.from(e.target.files);
    const previewURLs = files.map((file) => URL.createObjectURL(file));

    setVariants((prevVariants) =>
      prevVariants.map((variant, i) =>
        i === index ? { ...variant, variantGalleryImages: files } : variant
      )
    );

    setVariantPreviews((prevPreviews) =>
      prevPreviews.map((preview, i) => {
        if (i !== index) return preview;
        (preview?.variantGalleryImagesPreview || []).forEach(revokeIfBlobUrl);
        return { ...preview, variantGalleryImagesPreview: previewURLs };
      })
    );
  };

  const handleSizeChange = (index, sizeId) => (e) => {
    setVariants((prevVariants) =>
      prevVariants.map((variant, i) =>
        i === index
          ? {
              ...variant,
              attributes: {
                ...variant.attributes,
                size: e.target.checked
                  ? [...variant.attributes.size, sizeId]
                  : variant.attributes.size.filter((s) => s !== sizeId),
              },
            }
          : variant
      )
    );
  };

  const handleSizeStockChange = (index, sizeId, value) => {
    setVariants((prevVariants) =>
      prevVariants.map((variant, i) =>
        i === index
          ? { ...variant, sizeStock: { ...variant.sizeStock, [sizeId]: value } }
          : variant
      )
    );
  };

  const addVariant = () => {
    setVariants([
      ...variants,
      {
        sku: '',
        newPrice: '',
        oldPrice: '',
        quantity: '',
        attributes: {
          color: '',
          size: [],
        },
        sizeStock: {},
        variantFeaturedImage: null,
        variantGalleryImages: [],
      },
    ]);
    setVariantPreviews([
      ...variantPreviews,
      {
        variantFeaturedImagePreview: null,
        variantGalleryImagesPreview: [],
      },
    ]);
  };

  const removeVariant = (index) => {
    const targetPreview = variantPreviews[index];
    if (targetPreview) {
      revokeIfBlobUrl(targetPreview.variantFeaturedImagePreview);
      (targetPreview.variantGalleryImagesPreview || []).forEach(revokeIfBlobUrl);
    }
    setVariants((prevVariants) => prevVariants.filter((_, i) => i !== index));
    setVariantPreviews((prevPreviews) => prevPreviews.filter((_, i) => i !== index));
  };

  const variantListContent = (
    <>
      {embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
          <div className="flex items-center gap-2">
            <span className="type-body-sm text-text-secondary">Configured variants</span>
            <Badge variant="neutral">{variants.length}</Badge>
          </div>
          <Button variant="outline" size="sm" onClick={addVariant}>
            <i className="ri-add-line text-base" aria-hidden="true" />
            Add Variant
          </Button>
        </div>
      )}
      {variants.map((variant, index) => (
          <div
            key={index}
            className="rounded-xl border border-border bg-surface-muted/30 p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <h4 className="type-title-sm text-text-primary">
                Variant {index + 1}
              </h4>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => removeVariant(index)}
              >
                Remove Variant
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                label="SKU"
                type="text"
                value={variant.sku}
                onChange={handleVariantChange(index, 'sku')}
                placeholder="SKU"
                required
              />
              <Input
                label="New Price"
                type="number"
                value={variant.newPrice}
                onChange={handleVariantChange(index, 'newPrice')}
                placeholder="New Price"
                required
              />
              <Input
                label="Old Price"
                type="number"
                value={variant.oldPrice}
                onChange={handleVariantChange(index, 'oldPrice')}
                placeholder="Old Price"
              />
              <Input
                label="Quantity"
                type="number"
                value={variant.quantity}
                onChange={handleVariantChange(index, 'quantity')}
                placeholder="Quantity"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Input
                label="Color"
                type="text"
                value={variant.attributes?.color || ''}
                onChange={handleVariantChange(index, 'color', true)}
                placeholder="e.g. Black, Navy"
              />

              <div className="flex flex-col gap-1.5">
                <span className="type-label-lg text-text-primary">
                  Sizes &amp; Size Stock
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {availableSizes.map((size) => {
                    const isChecked = (variant.attributes?.size || []).includes(size._id);
                    return (
                      <div
                        key={size._id}
                        className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface p-2.5 min-w-[110px]"
                      >
                        <label className="flex items-center gap-2 type-label-md text-text-primary uppercase cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={handleSizeChange(index, size._id)}
                            className="ui-control h-4 w-4 rounded border-input-border bg-input accent-brand cursor-pointer"
                          />
                          <span>{size.sizeName}</span>
                        </label>
                        {isChecked && (
                          <Input
                            type="number"
                            aria-label={`Stock for ${size.sizeName}`}
                            placeholder={`Stock (${size.sizeName})`}
                            value={variant.sizeStock?.[size._id] || ''}
                            onChange={(e) =>
                              handleSizeStockChange(index, size._id, e.target.value)
                            }
                            className="h-8 type-body-sm tabular-nums"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor={`variantFeatured-${index}`}
                  className="block type-label-lg text-text-primary cursor-pointer"
                >
                  Variant Featured Image
                </label>
                <input
                  id={`variantFeatured-${index}`}
                  type="file"
                  onChange={handleVariantFileChange(index, 'variantFeaturedImage')}
                  className="ui-control block w-full rounded-lg border border-input-border bg-input px-2.5 py-2 type-body-md text-text-secondary file:mr-3 file:rounded-md file:border file:border-border-strong file:bg-surface-muted file:px-3 file:py-1 file:text-xs file:font-medium file:text-text-primary hover:file:bg-border cursor-pointer"
                />
                {variantPreviews[index]?.variantFeaturedImagePreview && (
                  <img
                    src={variantPreviews[index].variantFeaturedImagePreview}
                    alt={`Variant ${index + 1} featured preview`}
                    className="h-24 w-24 rounded-lg border border-border object-cover object-top"
                  />
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={`variantGallery-${index}`}
                  className="block type-label-lg text-text-primary cursor-pointer"
                >
                  Variant Gallery Images
                </label>
                <input
                  id={`variantGallery-${index}`}
                  type="file"
                  onChange={handleVariantGalleryChange(index)}
                  multiple
                  className="ui-control block w-full rounded-lg border border-input-border bg-input px-2.5 py-2 type-body-md text-text-secondary file:mr-3 file:rounded-md file:border file:border-border-strong file:bg-surface-muted file:px-3 file:py-1 file:text-xs file:font-medium file:text-text-primary hover:file:bg-border cursor-pointer"
                />
                {variantPreviews[index]?.variantGalleryImagesPreview?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {variantPreviews[index].variantGalleryImagesPreview.map((src, idx) => (
                      <img
                        key={idx}
                        src={src}
                        alt={`Variant ${index + 1} gallery preview ${idx + 1}`}
                        className="h-14 w-14 rounded-md border border-border object-cover object-top"
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
      ))}
    </>
  );

  if (embedded) {
    return <div className="space-y-4">{variantListContent}</div>;
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h3 className="type-headline-md text-text-primary">Product Variants</h3>
          <Badge variant="neutral">{variants.length}</Badge>
        </div>
        <Button variant="outline" size="sm" onClick={addVariant}>
          <i className="ri-add-line text-base" aria-hidden="true" />
          Add Variant
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">{variantListContent}</CardContent>
    </Card>
  );
};

export default VariantForm;
