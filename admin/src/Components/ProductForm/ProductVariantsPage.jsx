import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import StitchIcon from '../../assets/icons/StitchIcon';
import { Button, Card, EmptyState, ErrorAlert, LoadingSpinner } from '../UI';
import VariantCard from './VariantCard';

const cloneVariants = (list = []) =>
  list.map((variant) => ({
    ...variant,
    sizeStock: { ...(variant?.sizeStock || {}) },
    attributes: {
      ...(variant?.attributes || {}),
      size: [...(variant?.attributes?.size || [])],
    },
    variantGalleryImages: [...(variant?.variantGalleryImages || [])],
  }));

const clonePreviews = (list = []) =>
  list.map((preview) => ({
    variantFeaturedImagePreview: preview?.variantFeaturedImagePreview || null,
    variantGalleryImagesPreview: [...(preview?.variantGalleryImagesPreview || [])],
  }));

const collectPreviewBlobUrls = (previews = []) => {
  const urls = new Set();
  previews.forEach((preview) => {
    const feat = preview?.variantFeaturedImagePreview;
    if (typeof feat === 'string' && feat.startsWith('blob:')) {
      urls.add(feat);
    }
    (preview?.variantGalleryImagesPreview || []).forEach((url) => {
      if (typeof url === 'string' && url.startsWith('blob:')) {
        urls.add(url);
      }
    });
  });
  return urls;
};

const computeTotalUnits = (variants = []) =>
  variants.reduce((sum, variant) => {
    const sizeEntries = Object.values(variant?.sizeStock || {});
    const sizeTotal = sizeEntries.reduce((acc, val) => acc + (Number(val) || 0), 0);
    return sum + (sizeTotal > 0 ? sizeTotal : Number(variant?.quantity) || 0);
  }, 0);

const ProductVariantsPage = () => {
  const navigate = useNavigate();
  const {
    isEditMode,
    loadingProduct,
    loadError,
    id,
    itemName,
    variants,
    setVariants,
    variantPreviews,
    setVariantPreviews,
    availableSizes,
    parentPath,
  } = useOutletContext();

  const [workingVariants, setWorkingVariants] = useState(() => cloneVariants(variants));
  const [workingPreviews, setWorkingPreviews] = useState(() => clonePreviews(variantPreviews));
  const [expandedMap, setExpandedMap] = useState(() => ({ 0: true }));

  const hasLocalEditsRef = useRef(false);
  const createdBlobUrlsRef = useRef(new Set());
  const supersededParentBlobUrlsRef = useRef(new Set());

  // Sync working state when parent finishes hydrating (e.g. hard refresh on /edit/:_id/variants)
  useEffect(() => {
    if (!loadingProduct && !hasLocalEditsRef.current) {
      setWorkingVariants(cloneVariants(variants));
      setWorkingPreviews(clonePreviews(variantPreviews));
    }
  }, [loadingProduct, variants, variantPreviews]);

  // Revoke only uncommitted blob URLs created inside this page on unmount / Back
  useEffect(() => {
    const blobSet = createdBlobUrlsRef.current;
    const supersededSet = supersededParentBlobUrlsRef.current;
    return () => {
      blobSet.forEach((url) => {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
      });
      blobSet.clear();
      // Do not revoke superseded parent URLs on Back; parent still owns them
      supersededSet.clear();
    };
  }, []);

  const handleSupersededUrl = (url) => {
    if (typeof url !== 'string' || !url.startsWith('blob:')) return;
    if (createdBlobUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      createdBlobUrlsRef.current.delete(url);
    } else {
      supersededParentBlobUrlsRef.current.add(url);
    }
  };

  const handleAddVariant = () => {
    hasLocalEditsRef.current = true;
    const nextIndex = workingVariants.length;
    setWorkingVariants((prev) => [
      ...prev,
      {
        sku: '',
        newPrice: '',
        oldPrice: '',
        quantity: '',
        sizeStock: {},
        attributes: {
          color: '',
          size: [],
        },
        variantFeaturedImage: null,
        variantGalleryImages: [],
      },
    ]);
    setWorkingPreviews((prev) => [
      ...prev,
      {
        variantFeaturedImagePreview: null,
        variantGalleryImagesPreview: [],
      },
    ]);
    setExpandedMap((prev) => ({ ...prev, [nextIndex]: true }));
  };

  const handleRemoveVariant = (index) => {
    hasLocalEditsRef.current = true;
    const targetPreview = workingPreviews[index];
    if (targetPreview) {
      handleSupersededUrl(targetPreview.variantFeaturedImagePreview);
      (targetPreview.variantGalleryImagesPreview || []).forEach(handleSupersededUrl);
    }
    setWorkingVariants((prev) => prev.filter((_, i) => i !== index));
    setWorkingPreviews((prev) => prev.filter((_, i) => i !== index));
    setExpandedMap((prev) => {
      const next = {};
      Object.keys(prev).forEach((key) => {
        const k = Number(key);
        if (k < index) {
          next[k] = prev[k];
        } else if (k > index) {
          next[k - 1] = prev[k];
        }
      });
      return next;
    });
  };

  const handleFieldChange = (index, field, isAttribute) => (e) => {
    hasLocalEditsRef.current = true;
    const value = e.target.value;
    setWorkingVariants((prev) =>
      prev.map((variant, i) =>
        i === index
          ? isAttribute
            ? { ...variant, attributes: { ...variant.attributes, [field]: value } }
            : { ...variant, [field]: value }
          : variant
      )
    );
  };

  const handleSizeToggle = (index, sizeId, checked) => {
    hasLocalEditsRef.current = true;
    setWorkingVariants((prev) =>
      prev.map((variant, i) => {
        if (i !== index) return variant;
        const currentSizes = Array.isArray(variant?.attributes?.size)
          ? variant.attributes.size
          : [];
        const nextSizes = checked
          ? [...currentSizes, sizeId]
          : currentSizes.filter((s) => s !== sizeId);
        return {
          ...variant,
          attributes: {
            ...variant.attributes,
            size: nextSizes,
          },
        };
      })
    );
  };

  const handleSizeStockChange = (index, sizeId, value) => {
    hasLocalEditsRef.current = true;
    setWorkingVariants((prev) =>
      prev.map((variant, i) =>
        i === index
          ? {
              ...variant,
              sizeStock: {
                ...(variant.sizeStock || {}),
                [sizeId]: value,
              },
            }
          : variant
      )
    );
  };

  const handleFeaturedFileChange = (index) => (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    hasLocalEditsRef.current = true;
    const previewUrl = URL.createObjectURL(file);
    createdBlobUrlsRef.current.add(previewUrl);

    setWorkingVariants((prev) =>
      prev.map((variant, i) =>
        i === index ? { ...variant, variantFeaturedImage: file } : variant
      )
    );
    setWorkingPreviews((prev) =>
      prev.map((preview, i) => {
        if (i !== index) return preview;
        handleSupersededUrl(preview?.variantFeaturedImagePreview);
        return { ...preview, variantFeaturedImagePreview: previewUrl };
      })
    );
  };

  const handleGalleryFilesChange = (index) => (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    hasLocalEditsRef.current = true;
    const previewUrls = files.map((file) => {
      const url = URL.createObjectURL(file);
      createdBlobUrlsRef.current.add(url);
      return url;
    });

    setWorkingVariants((prev) =>
      prev.map((variant, i) =>
        i === index ? { ...variant, variantGalleryImages: files } : variant
      )
    );
    setWorkingPreviews((prev) =>
      prev.map((preview, i) => {
        if (i !== index) return preview;
        (preview?.variantGalleryImagesPreview || []).forEach(handleSupersededUrl);
        return { ...preview, variantGalleryImagesPreview: previewUrls };
      })
    );
  };

  const handleSaveVariants = () => {
    const activeUrls = collectPreviewBlobUrls(workingPreviews);
    supersededParentBlobUrlsRef.current.forEach((url) => {
      if (!activeUrls.has(url)) {
        URL.revokeObjectURL(url);
      }
    });
    supersededParentBlobUrlsRef.current.clear();
    // Transfer ownership of newly created blob URLs to ProductForm
    createdBlobUrlsRef.current.clear();
    setVariants(workingVariants);
    setVariantPreviews(workingPreviews);
    navigate(parentPath);
  };

  const handleBack = () => {
    navigate(parentPath);
  };

  if (loadingProduct) {
    return (
      <Card className="flex items-center justify-center py-16">
        <LoadingSpinner size="md" label="Loading product variants..." />
      </Card>
    );
  }

  const productTitle = itemName?.trim() || (isEditMode ? 'Edit Product' : 'New Product');
  const productIdentifier = id !== '' && id !== undefined ? String(id) : 'Draft';
  const totalUnits = computeTotalUnits(workingVariants);

  return (
    <div className="space-y-4 md:space-y-6 pb-8">
      {/* Mobile Compact Header */}
      <section className="flex items-center justify-between gap-3 md:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back to product"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <h2 className="truncate type-headline-md text-text-primary">
            Variants ({workingVariants.length})
          </h2>
        </div>
        <Button size="sm" onClick={handleSaveVariants} className="shrink-0">
          Save
        </Button>
      </section>

      {/* Mobile Product Summary + Add Button */}
      <section className="flex items-center justify-between gap-3 md:hidden">
        <div className="min-w-0">
          <h3 className="truncate type-title-sm text-text-primary">{productTitle}</h3>
          <p className="truncate type-mono-sm text-text-secondary tabular-nums">
            {productIdentifier} · {totalUnits} units
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleAddVariant} className="shrink-0">
          <StitchIcon name="add" className="h-[16px] w-[16px]" />
          Add
        </Button>
      </section>

      {/* Desktop Header */}
      <section className="hidden md:flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back to product"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary transition-colors hover:bg-surface-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="min-w-0">
            <h2 className="type-headline-lg text-text-primary">Product Variants</h2>
            <p className="type-body-sm text-text-secondary tabular-nums">
              {productTitle} (<span className="type-mono-sm text-text-primary">{productIdentifier}</span>) ·{' '}
              {workingVariants.length} {workingVariants.length === 1 ? 'variant' : 'variants'},{' '}
              {totalUnits} total units
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={handleAddVariant} className="whitespace-nowrap">
            <StitchIcon name="add" className="h-[18px] w-[18px]" />
            Add Variant
          </Button>
          <Button onClick={handleSaveVariants} className="whitespace-nowrap">
            Save Variants
          </Button>
        </div>
      </section>

      {loadError && <ErrorAlert title="Unable to load product" message={loadError} />}

      {workingVariants.length === 0 ? (
        <EmptyState
          icon="ri-price-tag-3-line"
          title="No variants configured"
          description="Add at least one product variant with SKU, pricing, and inventory."
          action={
            <Button onClick={handleAddVariant}>
              <StitchIcon name="add" className="h-[18px] w-[18px]" />
              Add Variant
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {workingVariants.map((variant, index) => (
            <VariantCard
              key={variant?._id || `variant-${index}`}
              index={index}
              variant={variant}
              preview={workingPreviews[index]}
              availableSizes={availableSizes}
              isExpanded={Boolean(expandedMap[index])}
              onToggleExpand={() =>
                setExpandedMap((prev) => ({ ...prev, [index]: !prev[index] }))
              }
              onRemove={() => handleRemoveVariant(index)}
              onFieldChange={(field, isAttr) => handleFieldChange(index, field, isAttr)}
              onSizeToggle={(sizeId, checked) => handleSizeToggle(index, sizeId, checked)}
              onSizeStockChange={(sizeId, value) => handleSizeStockChange(index, sizeId, value)}
              onFeaturedFileChange={handleFeaturedFileChange(index)}
              onGalleryFilesChange={handleGalleryFilesChange(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ProductVariantsPage;
