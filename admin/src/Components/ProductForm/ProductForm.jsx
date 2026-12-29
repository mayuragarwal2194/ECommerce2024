import { useEffect, useRef, useState } from 'react';
import { Outlet, useNavigate, useOutlet, useParams } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { adminFetch, API_URL, getAvailableSizes, getCategories } from '../../Services/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Select,
  Textarea,
} from '../UI';

const revokeIfBlobUrl = (url) => {
  if (typeof url === 'string' && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
};

const createInitialVariant = () => ({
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
});

const formatUpdatedDate = (dateValue) => {
  if (!dateValue) return '';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const ProductForm = () => {
  const { _id } = useParams();
  const navigate = useNavigate();
  const childOutlet = useOutlet();

  const [isEditMode, setIsEditMode] = useState(false);

  // Form States
  const [id, setId] = useState('');
  const [itemName, setItemName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [oldPrice, setOldPrice] = useState('');
  const [category, setCategory] = useState('');
  const [savedCategoryDoc, setSavedCategoryDoc] = useState(null);
  const [isPopular, setIsPopular] = useState(false);
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [featuredImage, setFeaturedImage] = useState(null);
  const [localGalleryItems, setLocalGalleryItems] = useState([]);
  const [stockStatus, setStockStatus] = useState('In Stock');
  const [tag, setTag] = useState('');
  const [variants, setVariants] = useState([createInitialVariant()]);
  const [updatedAt, setUpdatedAt] = useState('');

  // Preview States
  const [savedFeaturedImageUrl, setSavedFeaturedImageUrl] = useState(null);
  const [featuredImagePreview, setFeaturedImagePreview] = useState(null);
  const [savedGalleryPreviews, setSavedGalleryPreviews] = useState([]);
  const [hiddenSavedGalleryIndices, setHiddenSavedGalleryIndices] = useState([]);
  const [variantPreviews, setVariantPreviews] = useState([
    {
      variantFeaturedImagePreview: null,
      variantGalleryImagesPreview: [],
    },
  ]);

  // Additional Data & UI States
  const [categories, setCategories] = useState([]);
  const [availableSizes, setAvailableSizes] = useState([]);
  const [loadingProduct, setLoadingProduct] = useState(Boolean(_id));
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isFeaturedDragging, setIsFeaturedDragging] = useState(false);

  const latestFeaturedPreviewRef = useRef(featuredImagePreview);
  const latestLocalGalleryRef = useRef(localGalleryItems);
  const latestVariantPreviewsRef = useRef(variantPreviews);

  useEffect(() => {
    latestFeaturedPreviewRef.current = featuredImagePreview;
  }, [featuredImagePreview]);

  useEffect(() => {
    latestLocalGalleryRef.current = localGalleryItems;
  }, [localGalleryItems]);

  useEffect(() => {
    latestVariantPreviewsRef.current = variantPreviews;
  }, [variantPreviews]);

  useEffect(() => {
    return () => {
      revokeIfBlobUrl(latestFeaturedPreviewRef.current);
      (latestLocalGalleryRef.current || []).forEach((item) => revokeIfBlobUrl(item.previewUrl));
      (latestVariantPreviewsRef.current || []).forEach((preview) => {
        revokeIfBlobUrl(preview?.variantFeaturedImagePreview);
        (preview?.variantGalleryImagesPreview || []).forEach(revokeIfBlobUrl);
      });
    };
  }, []);

  useEffect(() => {
    const fetchSizes = async () => {
      try {
        const sizes = await getAvailableSizes();
        setAvailableSizes(Array.isArray(sizes) ? sizes : []);
      } catch (error) {
        console.error('Error fetching sizes:', error);
      }
    };
    fetchSizes();
  }, []);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const data = await getCategories();
        const list = Array.isArray(data) ? data : [];
        const byId = new Map(list.map((c) => [String(c._id), c]));
        const byParent = new Map();
        list.forEach((c) => {
          const pKey = c.parent ? String(c.parent) : 'root';
          if (!byParent.has(pKey)) byParent.set(pKey, []);
          byParent.get(pKey).push(c);
        });

        const ordered = [];
        const visited = new Set();
        const visit = (node, trail) => {
          const idStr = String(node._id);
          if (visited.has(idStr)) return;
          visited.add(idStr);
          const nextTrail = [...trail, node.name];
          ordered.push({ ...node, displayPath: nextTrail.join(' › ') });
          (byParent.get(idStr) || [])
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.name || '').localeCompare(b.name || ''))
            .forEach((child) => visit(child, nextTrail));
        };

        (byParent.get('root') || [])
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.name || '').localeCompare(b.name || ''))
          .forEach((root) => visit(root, []));

        list.forEach((c) => {
          if (!visited.has(String(c._id))) {
            const ancestorNames = (c.ancestors || []).map((aid) => byId.get(String(aid))?.name).filter(Boolean);
            visit(c, ancestorNames);
          }
        });

        setCategories(ordered);
      } catch (error) {
        console.error('Error fetching categories:', error);
        toast.error('Error fetching categories');
      }
    };
    fetchCategories();
  }, []);

  useEffect(() => {
    if (!_id) {
      setIsEditMode(false);
      setLoadingProduct(false);
      setSavedCategoryDoc(null);
      setUpdatedAt('');
      setSavedFeaturedImageUrl(null);
      setSavedGalleryPreviews([]);
      setHiddenSavedGalleryIndices([]);
      return;
    }

    setIsEditMode(true);
    const fetchProductData = async () => {
      try {
        setLoadingProduct(true);
        setLoadError('');
        const response = await fetch(`${API_URL}/products/${_id}`);
        if (!response.ok) {
          throw new Error('Failed to load product details');
        }
        const product = await response.json();

        setId(product.id ?? '');
        setItemName(product.itemName ?? '');
        setNewPrice(product.newPrice ?? '');
        setOldPrice(product.oldPrice ?? '');
        setCategory(product.category?._id || product.category || '');
        setSavedCategoryDoc(
          product.category && typeof product.category === 'object' ? product.category : null
        );
        setIsPopular(Boolean(product.isPopular));
        setShortDescription(product.shortDescription ?? '');
        setFullDescription(product.fullDescription ?? '');
        setStockStatus(
          Array.isArray(product.stockStatus)
            ? product.stockStatus[0] || 'In Stock'
            : product.stockStatus || 'In Stock'
        );
        setTag(product.tag || '');
        setUpdatedAt(product.updatedAt || '');

        const productVariants = Array.isArray(product.variants) ? product.variants : [];
        setVariants(
          productVariants.map((variant) => ({
            ...variant,
            sizeStock: variant.sizeStock || {},
            attributes: {
              ...variant.attributes,
              size: (variant.attributes?.size || []).map((size) =>
                typeof size === 'string' ? size : size.toString()
              ),
            },
            variantFeaturedImage: null,
            variantGalleryImages: [],
          }))
        );

        setFeaturedImage(null);
        setLocalGalleryItems((prev) => {
          prev.forEach((item) => revokeIfBlobUrl(item.previewUrl));
          return [];
        });

        const serverFeaturedUrl = product.featuredImage
          ? `${API_URL}/uploads/featured/${product.featuredImage}`
          : null;
        setSavedFeaturedImageUrl(serverFeaturedUrl);
        setFeaturedImagePreview(serverFeaturedUrl);
        setSavedGalleryPreviews(
          (product.galleryImages || []).map((img) => `${API_URL}/uploads/gallery/${img}`)
        );
        setHiddenSavedGalleryIndices([]);
        setVariantPreviews(
          productVariants.map((variant) => ({
            variantFeaturedImagePreview: variant.variantFeaturedImage
              ? `${API_URL}/uploads/variants/featured/${variant.variantFeaturedImage}`
              : null,
            variantGalleryImagesPreview: (variant.variantGalleryImages || []).map(
              (img) => `${API_URL}/uploads/variants/gallery/${img}`
            ),
          }))
        );
      } catch (error) {
        console.error('Error fetching product data:', error);
        setLoadError(error.message || 'Error fetching product data');
        toast.error('Error fetching product data');
      } finally {
        setLoadingProduct(false);
      }
    };
    fetchProductData();
  }, [_id]);

  const handleChange = (setter) => (e) => setter(e.target.value);

  const applyFeaturedFile = (file) => {
    if (file && (!file.type || !file.type.startsWith('image/'))) {
      toast.error('Please drop or select a valid image file.');
      return false;
    }
    revokeIfBlobUrl(featuredImagePreview);
    if (file) {
      setFeaturedImage(file);
      setFeaturedImagePreview(URL.createObjectURL(file));
    } else {
      setFeaturedImage(null);
      setFeaturedImagePreview(savedFeaturedImageUrl);
    }
    return true;
  };

  const handleFeaturedFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    applyFeaturedFile(file);
    e.target.value = '';
  };

  const handleClearLocalFeatured = () => {
    if (featuredImage) {
      revokeIfBlobUrl(featuredImagePreview);
      setFeaturedImage(null);
      setFeaturedImagePreview(savedFeaturedImageUrl);
      return;
    }
    setFeaturedImagePreview(null);
  };

  const handleHideSavedGalleryItem = (indexToHide) => {
    setHiddenSavedGalleryIndices((prev) =>
      prev.includes(indexToHide) ? prev : [...prev, indexToHide]
    );
  };

  const handleGalleryChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const newItems = files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setLocalGalleryItems((prev) => [...prev, ...newItems]);
    e.target.value = '';
  };

  const handleRemoveLocalGalleryItem = (indexToRemove) => {
    setLocalGalleryItems((prev) => {
      const target = prev[indexToRemove];
      if (target) {
        revokeIfBlobUrl(target.previewUrl);
      }
      return prev.filter((_, idx) => idx !== indexToRemove);
    });
  };

  const handleErrors = (errorData) => {
    if (errorData.error) {
      toast.error(`Error: ${errorData.error}`);
    } else if (errorData.errors) {
      errorData.errors.forEach((error) => {
        toast.error(error.message);
      });
    } else if (errorData.message) {
      toast.error(`Error: ${errorData.message}`);
    } else {
      toast.error('An unknown error occurred.');
    }
  };

  const resetFormFields = () => {
    revokeIfBlobUrl(featuredImagePreview);
    localGalleryItems.forEach((item) => revokeIfBlobUrl(item.previewUrl));
    variantPreviews.forEach((preview) => {
      revokeIfBlobUrl(preview?.variantFeaturedImagePreview);
      (preview?.variantGalleryImagesPreview || []).forEach(revokeIfBlobUrl);
    });
    setId('');
    setItemName('');
    setNewPrice('');
    setOldPrice('');
    setIsPopular(false);
    setShortDescription('');
    setFullDescription('');
    setFeaturedImage(null);
    setLocalGalleryItems([]);
    setSavedFeaturedImageUrl(null);
    setSavedGalleryPreviews([]);
    setHiddenSavedGalleryIndices([]);
    setStockStatus('In Stock');
    setTag('');
    setVariants([createInitialVariant()]);
    setFeaturedImagePreview(null);
    setVariantPreviews([
      {
        variantFeaturedImagePreview: null,
        variantGalleryImagesPreview: [],
      },
    ]);
  };

  const validateVariants = () => {
    for (let i = 0; i < variants.length; i += 1) {
      const variant = variants[i];
      const hasSku = String(variant?.sku ?? '').trim() !== '';
      const hasNewPrice = variant?.newPrice !== '' && variant?.newPrice !== null && variant?.newPrice !== undefined;
      const hasQuantity = variant?.quantity !== '' && variant?.quantity !== null && variant?.quantity !== undefined;

      if (!hasSku || !hasNewPrice || !hasQuantity) {
        return `Variant ${i + 1} requires SKU, New Price, and Quantity.`;
      }

      const selectedSizes = Array.isArray(variant?.attributes?.size)
        ? variant.attributes.size
        : [];
      for (const sizeId of selectedSizes) {
        const rawStock = variant?.sizeStock?.[sizeId];
        const isBlank =
          rawStock === '' ||
          rawStock === null ||
          rawStock === undefined ||
          String(rawStock).trim() === '';
        const parsedStock = Number(rawStock);

        if (isBlank || !Number.isFinite(parsedStock)) {
          const matchedSize = availableSizes.find((s) => s._id === sizeId);
          const sizeLabel = matchedSize?.sizeName ? matchedSize.sizeName.toUpperCase() : sizeId;
          return `Variant ${i + 1} requires a valid stock value for size ${sizeLabel}.`;
        }
      }
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const variantError = validateVariants();
    if (variantError) {
      navigate('variants');
      toast.error(variantError);
      return;
    }

    setSubmitting(true);

    const formData = new FormData();
    formData.append('id', id);
    formData.append('itemName', itemName);
    formData.append('newPrice', newPrice);
    formData.append('oldPrice', oldPrice);
    formData.append('category', category);
    formData.append('isPopular', isPopular);
    formData.append('shortDescription', shortDescription);
    formData.append('fullDescription', fullDescription);
    formData.append('featuredImage', featuredImage);
    localGalleryItems.forEach((item) => {
      formData.append('galleryImages', item.file);
    });
    formData.append('stockStatus', stockStatus);
    formData.append('tag', tag);

    formData.append(
      'variants',
      JSON.stringify(
        variants.map((variant) => ({
          ...variant,
          variantFeaturedImage: variant.variantFeaturedImage?.name,
          variantGalleryImages: variant.variantGalleryImages.map((file) => file.name),
        }))
      )
    );

    variants.forEach((variant, index) => {
      if (variant.variantFeaturedImage) {
        formData.append(`variantFeaturedImage${index}`, variant.variantFeaturedImage);
      }
      variant.variantGalleryImages.forEach((file) => {
        formData.append(`variantGalleryImages${index}`, file);
      });
    });

    try {
      const response = await adminFetch(`${API_URL}/products/${isEditMode ? `${_id}` : 'add'}`, {
        method: isEditMode ? 'PUT' : 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        handleErrors(errorData);
      } else {
        await response.json();
        toast.success(`Product ${isEditMode ? 'updated' : 'added'} successfully`);
        navigate('/viewproduct', {
          state: { message: `Product ${isEditMode ? 'updated' : 'added'} successfully` },
        });
        resetFormFields();
      }
    } catch (error) {
      if (error.name === 'TypeError') {
        toast.error('Network error: Please check your internet connection and try again.');
      } else {
        toast.error('Error submitting form: ' + error.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const parsedNewPrice = Number(newPrice);
  const parsedOldPrice = Number(oldPrice);
  const discountPercent =
    Number.isFinite(parsedNewPrice) &&
    Number.isFinite(parsedOldPrice) &&
    parsedNewPrice > 0 &&
    parsedOldPrice > parsedNewPrice
      ? Math.round(((parsedOldPrice - parsedNewPrice) / parsedOldPrice) * 100)
      : 0;

  const formattedUpdated = formatUpdatedDate(updatedAt);
  const visibleSavedGallery = savedGalleryPreviews
    .map((preview, index) => ({ preview, index }))
    .filter(({ index }) => !hiddenSavedGalleryIndices.includes(index));
  const totalGalleryCount = localGalleryItems.length > 0 ? localGalleryItems.length : visibleSavedGallery.length;

  if (childOutlet) {
    return (
      <>
        <Outlet
          context={{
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
            parentPath: isEditMode ? `/edit/${_id}` : '/addproduct',
          }}
        />
        <ToastContainer />
      </>
    );
  }

  if (loadingProduct) {
    return (
      <Card className="flex items-center justify-center py-16">
        <LoadingSpinner size="md" label="Loading product details..." />
      </Card>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6 pb-8">
      {/* Compact Mobile Action Header */}
      <section className="flex items-center justify-between gap-3 md:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Back to products"
            onClick={() => navigate('/viewproduct')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="min-w-0">
            <h2 className="truncate type-headline-md text-text-primary">
              {isEditMode ? itemName || 'Edit Product' : 'Add New Product'}
            </h2>
            {isEditMode && id !== '' && (
              <p className="truncate type-mono-sm text-text-secondary">
                Product ID: {id}
              </p>
            )}
          </div>
        </div>
        <Button type="submit" form="product-form" size="sm" loading={submitting} className="shrink-0">
          Save
        </Button>
      </section>

      {/* Desktop Page Header & Actions */}
      <section className="hidden md:flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Back to products"
            onClick={() => navigate('/viewproduct')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary transition-colors hover:bg-surface-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="min-w-0">
            <h2 className="truncate type-headline-lg text-text-primary">
              {isEditMode ? itemName || 'Edit Product' : 'Add New Product'}
            </h2>
            <p className="type-body-sm text-text-secondary">
              {isEditMode ? (
                <>
                  Product ID: <span className="type-mono-sm text-text-primary">{id || _id}</span>
                  {formattedUpdated ? ` · Last updated ${formattedUpdated}` : ''}
                </>
              ) : (
                'Create a new catalog product with pricing, descriptions, media, and variants.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            onClick={() => navigate('variants')}
            className="whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              tune
            </span>
            Manage Variants ({variants.length})
          </Button>
          <Button
            variant="ghost"
            onClick={() => navigate('/viewproduct')}
            disabled={submitting}
          >
            Discard
          </Button>
          <Button type="submit" form="product-form" loading={submitting} className="whitespace-nowrap">
            {isEditMode ? 'Update Product' : 'Save Product'}
          </Button>
        </div>
      </section>

      {loadError && (
        <ErrorAlert
          title="Unable to load product"
          message={loadError}
          onDismiss={() => setLoadError('')}
        />
      )}

      <form
        id="product-form"
        onSubmit={handleSubmit}
        encType="multipart/form-data"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 items-start"
      >
        {/* Left Column (8 cols): Basic Information & Product Media */}
        <div className="lg:col-span-8 space-y-4 md:space-y-6">
          {/* Basic Information */}
          <Card>
            <CardHeader>
              <h3 className="type-headline-md text-text-primary">Basic Information</h3>
              <p className="type-body-sm text-text-secondary mt-0.5">
                Core product identity and storefront copy.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Input
                  label="Product ID"
                  type="number"
                  name="itemId"
                  id="itemId"
                  placeholder="e.g. 104"
                  value={id}
                  onChange={handleChange(setId)}
                  className="type-mono-md tabular-nums"
                  required
                />
                <Input
                  label="Product Name"
                  type="text"
                  name="itemName"
                  id="itemName"
                  placeholder="Enter product title"
                  value={itemName}
                  onChange={handleChange(setItemName)}
                  containerClassName="md:col-span-2"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="shortDescription" className="type-label-lg text-text-primary cursor-pointer">
                    Short Description
                    <span className="text-danger ml-0.5" aria-hidden="true">*</span>
                  </label>
                  <span className="type-body-sm text-text-secondary tabular-nums">
                    {shortDescription.length} / 160 chars
                  </span>
                </div>
                <Input
                  id="shortDescription"
                  name="shortDescription"
                  type="text"
                  placeholder="Concise summary for product listings"
                  value={shortDescription}
                  onChange={handleChange(setShortDescription)}
                  required
                />
              </div>

              <Textarea
                label="Full Description"
                id="fullDescription"
                name="fullDescription"
                placeholder="Detailed product description, materials, and care instructions"
                rows={4}
                value={fullDescription}
                onChange={handleChange(setFullDescription)}
                required
              />
            </CardContent>
          </Card>

          {/* Product Media */}
          <Card className="order-last lg:order-none">
            <CardHeader>
              <h3 className="type-headline-md text-text-primary">Product Media</h3>
              <p className="type-body-sm text-text-secondary mt-0.5">
                PNG, JPG, or WEBP up to 5MB. Recommended 1200×1200px square ratio.
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Desktop Media Layout */}
              <div className="hidden md:block space-y-5">
                {/* Featured Image */}
                <div className="space-y-2">
                  <span className="block type-label-md text-text-primary">Featured Image</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                    {featuredImagePreview ? (
                      <div className="relative aspect-square rounded-md overflow-hidden border border-border bg-surface-muted">
                        <img
                          src={featuredImagePreview}
                          alt="Featured product preview"
                          className="h-full w-full object-cover object-top"
                        />
                        {featuredImagePreview && (
                          <button
                            type="button"
                            onClick={handleClearLocalFeatured}
                            aria-label={
                              featuredImage
                                ? 'Clear selected featured image'
                                : 'Clear saved featured image preview'
                            }
                            title={
                              featuredImage
                                ? isEditMode && savedFeaturedImageUrl
                                  ? 'Restore saved featured image'
                                  : 'Clear selected file'
                                : 'Clear saved image preview'
                            }
                            className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-danger hover:bg-danger-soft cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              close
                            </span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex aspect-square flex-col items-center justify-center rounded-md border border-border bg-surface-muted text-text-muted">
                        <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
                          image
                        </span>
                        <span className="mt-1 type-body-sm">No image</span>
                      </div>
                    )}

                    <label
                      htmlFor="featuredImage"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsFeaturedDragging(true);
                      }}
                      onDragLeave={() => setIsFeaturedDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsFeaturedDragging(false);
                        const droppedFile = e.dataTransfer.files?.[0] || null;
                        if (!droppedFile) return;
                        applyFeaturedFile(droppedFile);
                      }}
                      className={`sm:col-span-2 flex flex-col items-center justify-center rounded-md border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                        isFeaturedDragging
                          ? 'border-ring bg-accent-soft/40'
                          : 'border-input-border hover:bg-surface-muted/50'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[28px] text-brand" aria-hidden="true">
                        cloud_upload
                      </span>
                      <span className="mt-2 type-label-lg text-text-primary">
                        {featuredImagePreview ? 'Replace featured image' : 'Upload featured image'}
                      </span>
                      <span className="mt-0.5 type-body-sm text-text-secondary">
                        Drag and drop or click to browse files
                      </span>
                      <input
                        type="file"
                        id="featuredImage"
                        accept="image/*"
                        onChange={handleFeaturedFileChange}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  {isEditMode && !featuredImage && savedFeaturedImageUrl && !featuredImagePreview && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/60 px-3 py-2">
                      <span className="type-body-sm text-text-secondary">
                        Saved featured image cleared from preview (backend retains it unless replaced).
                      </span>
                      <button
                        type="button"
                        onClick={() => setFeaturedImagePreview(savedFeaturedImageUrl)}
                        className="type-label-md text-primary hover:underline cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  )}
                </div>

                {/* Gallery Images */}
                <div className="space-y-2 border-t border-border pt-4">
                  <div className="flex items-center justify-between">
                    <span className="type-label-md text-text-primary">
                      Gallery Images ({totalGalleryCount} of 8)
                    </span>
                    {isEditMode && localGalleryItems.length > 0 && savedGalleryPreviews.length > 0 && (
                      <span className="type-body-sm text-text-secondary">
                        New uploads will replace saved gallery images on save
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {localGalleryItems.length === 0 &&
                      visibleSavedGallery.map(({ preview, index }) => (
                        <div
                          key={`saved-${index}`}
                          className="relative aspect-square rounded-md overflow-hidden border border-border bg-surface-muted"
                        >
                          <img
                            src={preview}
                            alt={`Saved gallery ${index + 1}`}
                            className="h-full w-full object-cover object-top"
                          />
                          <button
                            type="button"
                            onClick={() => handleHideSavedGalleryItem(index)}
                            aria-label={`Clear saved gallery image ${index + 1}`}
                            title="Clear saved image preview"
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-danger hover:bg-danger-soft cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              close
                            </span>
                          </button>
                        </div>
                      ))}

                    {localGalleryItems.map((item, index) => (
                      <div
                        key={`local-${index}-${item.file.name}`}
                        className="relative aspect-square rounded-md overflow-hidden border border-border bg-surface-muted"
                      >
                        <img
                          src={item.previewUrl}
                          alt={`Selected gallery ${index + 1}`}
                          className="h-full w-full object-cover object-top"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveLocalGalleryItem(index)}
                          aria-label={`Remove gallery image ${index + 1}`}
                          className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-danger hover:bg-danger-soft cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </div>
                    ))}

                    <label
                      htmlFor="galleryImages"
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-input-border text-text-muted transition-colors hover:bg-surface-muted/50 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[24px] text-brand" aria-hidden="true">
                        add_photo_alternate
                      </span>
                      <span className="type-label-md text-text-muted">Add Image</span>
                      <input
                        type="file"
                        id="galleryImages"
                        accept="image/*"
                        onChange={handleGalleryChange}
                        multiple
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Mobile Compact 3-Column Media Grid */}
              <div className="grid grid-cols-3 gap-2 md:hidden">
                {featuredImagePreview && (
                  <div className="relative aspect-square rounded-md overflow-hidden border border-border bg-surface-muted">
                    <img
                      src={featuredImagePreview}
                      alt="Featured"
                      className="h-full w-full object-cover object-top"
                    />
                    {featuredImagePreview && (
                      <button
                        type="button"
                        onClick={handleClearLocalFeatured}
                        aria-label={
                          featuredImage
                            ? 'Clear selected featured image'
                            : 'Clear saved featured image preview'
                        }
                        title={
                          featuredImage
                            ? isEditMode && savedFeaturedImageUrl
                              ? 'Restore saved featured image'
                              : 'Clear selected file'
                            : 'Clear saved image preview'
                        }
                        className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface text-danger hover:bg-danger-soft cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                          close
                        </span>
                      </button>
                    )}
                    <span className="absolute bottom-1 left-1 rounded bg-sidebar/85 px-1.5 py-0.5 type-label-sm text-sidebar-text">
                      Featured
                    </span>
                  </div>
                )}

                {(localGalleryItems.length > 0
                  ? localGalleryItems.map((i, index) => ({ preview: i.previewUrl, index, isLocal: true }))
                  : visibleSavedGallery.map(({ preview, index }) => ({ preview, index, isLocal: false }))
                ).map(({ preview, index, isLocal }) => (
                  <div
                    key={`mob-gal-${isLocal ? 'local' : 'saved'}-${index}`}
                    className="relative aspect-square rounded-md overflow-hidden border border-border bg-surface-muted"
                  >
                    <img
                      src={preview}
                      alt={`Gallery ${index + 1}`}
                      className="h-full w-full object-cover object-top"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        isLocal
                          ? handleRemoveLocalGalleryItem(index)
                          : handleHideSavedGalleryItem(index)
                      }
                      aria-label={
                        isLocal
                          ? `Remove gallery image ${index + 1}`
                          : `Clear saved gallery image ${index + 1}`
                      }
                      className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface text-danger cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </div>
                ))}

                <label
                  htmlFor="mobileFeaturedImage"
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-input-border text-text-secondary hover:bg-surface-muted/50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-brand" aria-hidden="true">
                    cloud_upload
                  </span>
                  <span className="type-label-sm text-text-secondary">Featured</span>
                  <input
                    type="file"
                    id="mobileFeaturedImage"
                    accept="image/*"
                    onChange={handleFeaturedFileChange}
                    className="sr-only"
                  />
                </label>

                <label
                  htmlFor="mobileGalleryImages"
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-input-border text-text-secondary hover:bg-surface-muted/50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px] text-brand" aria-hidden="true">
                    add_photo_alternate
                  </span>
                  <span className="type-label-sm text-text-secondary">Upload</span>
                  <input
                    type="file"
                    id="mobileGalleryImages"
                    accept="image/*"
                    onChange={handleGalleryChange}
                    multiple
                    className="sr-only"
                  />
                </label>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column (4 cols): Pricing & Classification */}
        <div className="lg:col-span-4 space-y-4 md:space-y-6">
          {/* Pricing */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <h3 className="type-headline-md text-text-primary">Pricing</h3>
              {discountPercent > 0 && (
                <Badge variant="success" className="tabular-nums">
                  {discountPercent}% off
                </Badge>
              )}
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-4">
              <Input
                label="New Price ($)"
                type="number"
                step="0.01"
                name="newPrice"
                id="newPrice"
                placeholder="0.00"
                value={newPrice}
                onChange={handleChange(setNewPrice)}
                className="type-mono-md tabular-nums"
                required
              />
              <Input
                label="Old Price ($)"
                type="number"
                step="0.01"
                name="oldPrice"
                id="oldPrice"
                placeholder="0.00"
                value={oldPrice}
                onChange={handleChange(setOldPrice)}
                className="type-mono-md tabular-nums"
              />
            </CardContent>
          </Card>

          {/* Classification */}
          <Card>
            <CardHeader>
              <h3 className="type-headline-md text-text-primary">Classification</h3>
            </CardHeader>
            <CardContent className="space-y-4">
              <Select
                label="Category"
                id="category"
                name="category"
                value={category}
                onChange={handleChange(setCategory)}
                required
              >
                <option value="">Select Category</option>
                {savedCategoryDoc &&
                  category &&
                  !categories.some((c) => String(c._id) === String(category)) && (
                    <option value={category}>
                      {savedCategoryDoc.name || category} (Trashed — hidden on storefront)
                    </option>
                  )}
                {categories.map((cat) => {
                  const isArchived = cat.status === 'archived' || cat.isActive === false;
                  const isCurrentSelection = String(cat._id) === String(category);
                  return (
                    <option
                      key={cat._id}
                      value={cat._id}
                      disabled={isArchived && !isCurrentSelection}
                    >
                      {(cat.displayPath || cat.name) + (isArchived ? ' (Archived)' : '')}
                    </option>
                  );
                })}
              </Select>

              <Select
                label="Product Tag"
                id="tag"
                name="tag"
                value={tag}
                onChange={handleChange(setTag)}
                required
              >
                <option value="">Select Tag</option>
                <option value="best seller white">Best Seller White</option>
                <option value="best seller black">Best Seller Black</option>
                <option value="new white">New White</option>
                <option value="new black">New Black</option>
              </Select>

              <Select
                label="Stock Status"
                id="stockStatus"
                name="stockStatus"
                value={stockStatus}
                onChange={handleChange(setStockStatus)}
                required
              >
                <option value="In Stock">In Stock</option>
                <option value="Out Of Stock">Out Of Stock</option>
              </Select>

              <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                <div>
                  <span className="block type-label-lg text-text-primary">Popular Product</span>
                  <span className="block type-body-sm text-text-secondary">
                    Feature in storefront highlights
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPopular}
                  aria-label="Toggle popular product"
                  onClick={() => setIsPopular((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isPopular ? 'bg-primary' : 'bg-surface-muted border border-border-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full transition-transform mt-0.5 ml-0.5 ${
                      isPopular
                        ? 'translate-x-5 bg-primary-fg'
                        : 'translate-x-0 bg-text-muted'
                    }`}
                  />
                </button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Mobile Bottom Manage Variants Action */}
        <div className="lg:hidden">
          <Button
            variant="outline"
            onClick={() => navigate('variants')}
            className="w-full"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              tune
            </span>
            Manage Variants ({variants.length})
          </Button>
        </div>
      </form>

      <ToastContainer />
    </div>
  );
};

export default ProductForm;
