import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  createCategory,
  getCategories,
  getCategoryByIdOrSlug,
  updateCategory,
} from '../../../Services/api';
import { Input, LoadingSpinner, Select, Textarea } from '../../UI';
import CategoryFormLayout from '../Shared/CategoryFormLayout';
import CategoryImageUploadCard from '../Shared/CategoryImageUploadCard';
import CategoryToggleSwitch from '../Shared/CategoryToggleSwitch';

const MAX_NAME_LENGTH = 120;
const MAX_SLUG_LENGTH = 140;

const buildSlugPreview = (name) =>
  String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

const AddCategory = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const isEditMode = Boolean(id);
  const initialParentParam = searchParams.get('parent') || '';

  const [form, setForm] = useState({
    name: '',
    slug: '',
    parent: initialParentParam,
    sortOrder: '0',
    isActive: true,
    seoTitle: '',
    seoDescription: '',
    imageUrl: '',
  });
  const [slugTouched, setSlugTouched] = useState(isEditMode);
  const [allCategories, setAllCategories] = useState([]);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [removeImage, setRemoveImage] = useState(false);
  const [loading, setLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({ name: '', slug: '', sortOrder: '' });

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const data = await getCategories();
        setAllCategories(Array.isArray(data) ? data : []);
      } catch {
        toast.error('Failed to load parent categories');
      }
    };
    loadCategories();
  }, []);

  useEffect(() => {
    if (!isEditMode) return;
    const stateCat = location.state?.category;
    if (stateCat && String(stateCat._id) === String(id)) {
      setForm({
        name: stateCat.name || '',
        slug: stateCat.slug || '',
        parent: stateCat.parent ? String(stateCat.parent) : '',
        sortOrder: String(stateCat.sortOrder ?? 0),
        isActive: stateCat.isActive !== false,
        seoTitle: stateCat.seo?.title || '',
        seoDescription: stateCat.seo?.description || '',
        imageUrl: stateCat.image || '',
      });
      setSlugTouched(true);
      setLoading(false);
      return;
    }

    const fetchDetail = async () => {
      try {
        setLoading(true);
        const cat = await getCategoryByIdOrSlug(id);
        setForm({
          name: cat.name || '',
          slug: cat.slug || '',
          parent: cat.parent ? String(cat.parent) : '',
          sortOrder: String(cat.sortOrder ?? 0),
          isActive: cat.isActive !== false,
          seoTitle: cat.seo?.title || '',
          seoDescription: cat.seo?.description || '',
          imageUrl: cat.image || '',
        });
        setSlugTouched(true);
      } catch (err) {
        toast.error(err.message || 'Failed to load category');
        navigate('/categories');
      } finally {
        setLoading(false);
      }
    };
    fetchDetail();
  }, [id, isEditMode, location.state, navigate]);

  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  // Exclude self and all descendants from parent selector to prevent circular hierarchy
  const availableParentOptions = useMemo(() => {
    const excluded = new Set();
    if (isEditMode && id) {
      const targetId = String(id);
      excluded.add(targetId);

      // Direct + ancestor-based descendant collection
      let added = true;
      while (added) {
        added = false;
        allCategories.forEach((cat) => {
          const catId = String(cat._id);
          if (excluded.has(catId)) return;
          const parentId = cat.parent ? String(cat.parent) : '';
          const ancestorIds = (cat.ancestors || []).map(String);
          if (excluded.has(parentId) || ancestorIds.some((a) => excluded.has(a))) {
            excluded.add(catId);
            added = true;
          }
        });
      }
    }

    const byParent = new Map();
    allCategories.forEach((cat) => {
      if (excluded.has(String(cat._id))) return;
      const pKey = cat.parent ? String(cat.parent) : 'root';
      if (!byParent.has(pKey)) byParent.set(pKey, []);
      byParent.get(pKey).push(cat);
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

    allCategories.forEach((cat) => {
      if (!excluded.has(String(cat._id)) && !visited.has(String(cat._id))) {
        visit(cat, []);
      }
    });

    return ordered;
  }, [allCategories, isEditMode, id]);

  const handleFieldChange = (field, value) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (field === 'name' && !slugTouched && !isEditMode) {
      setForm((prev) => ({ ...prev, name: value, slug: buildSlugPreview(value) }));
      return;
    }
    if (field === 'slug') {
      setSlugTouched(true);
    }
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleFileSelect = (file) => {
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImage(file);
    setImagePreview(URL.createObjectURL(file));
    setRemoveImage(false);
  };

  const handleClearStagedImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImage(null);
    setImagePreview('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = { name: '', slug: '', sortOrder: '' };
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
      nextErrors.name = 'Category name must be at least 2 characters.';
    } else if (trimmedName.length > MAX_NAME_LENGTH) {
      nextErrors.name = `Category name must be ${MAX_NAME_LENGTH} characters or fewer.`;
    }

    const effectiveSlug = form.slug.trim()
      ? buildSlugPreview(form.slug)
      : buildSlugPreview(trimmedName);
    if (!effectiveSlug) {
      nextErrors.slug = 'Please provide a valid URL slug (letters, numbers, hyphens).';
    } else if (effectiveSlug.length > MAX_SLUG_LENGTH) {
      nextErrors.slug = `Category slug must be ${MAX_SLUG_LENGTH} characters or fewer.`;
    }

    const parsedOrder = Number(form.sortOrder);
    if (!Number.isFinite(parsedOrder) || !Number.isInteger(parsedOrder) || parsedOrder < 0) {
      nextErrors.sortOrder = 'Sort order must be a non-negative whole number.';
    }

    if (nextErrors.name || nextErrors.slug || nextErrors.sortOrder) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('name', trimmedName);
      formData.append('slug', effectiveSlug);
      formData.append('parent', form.parent || '');
      formData.append('sortOrder', String(parsedOrder));
      formData.append('isActive', String(Boolean(form.isActive)));
      formData.append('seoTitle', form.seoTitle.trim());
      formData.append('seoDescription', form.seoDescription.trim());
      if (image) {
        formData.append('image', image);
      } else if (isEditMode && removeImage) {
        formData.append('removeImage', 'true');
      }

      if (isEditMode) {
        await updateCategory(id, formData);
      } else {
        await createCategory(formData);
      }

      navigate('/categories', {
        state: {
          message: isEditMode
            ? 'Category updated successfully!'
            : 'Category created successfully!',
        },
      });
    } catch (err) {
      const msg = err.message || 'Failed to save category';
      if (msg.toLowerCase().includes('slug')) {
        setErrors((prev) => ({ ...prev, slug: msg }));
      }
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoadingSpinner size="md" label="Loading category..." />
      </div>
    );
  }

  return (
    <CategoryFormLayout
      formId="unified-category-form"
      onSubmit={handleSubmit}
      backTo="/categories"
      backLabel="Back to categories"
      levelLabel={isEditMode ? 'Edit Category' : 'New Category'}
      title={isEditMode ? form.name || 'Edit Category' : 'Add Category'}
      saveLabel={isEditMode ? 'Update Category' : 'Create Category'}
      submitting={submitting}
      onCancel={() => navigate('/categories')}
      detailsContent={
        <>
          <Input
            id="category-name"
            label="Category Name"
            placeholder="e.g. Kurtas"
            maxLength={MAX_NAME_LENGTH}
            value={form.name}
            onChange={(e) => handleFieldChange('name', e.target.value)}
            error={errors.name}
            required
          />

          <Input
            id="category-slug"
            label="Slug"
            placeholder={buildSlugPreview(form.name) || 'auto-generated-from-name'}
            hint="Auto-generated from name; editable lowercase URL identifier."
            maxLength={MAX_SLUG_LENGTH}
            value={form.slug}
            onChange={(e) => handleFieldChange('slug', e.target.value)}
            onBlur={() => {
              if (form.slug.trim()) {
                handleFieldChange('slug', buildSlugPreview(form.slug));
              }
            }}
            error={errors.slug}
            className="type-mono-md"
          />

          <Select
            id="category-parent"
            label="Parent Category"
            value={form.parent}
            onChange={(e) => handleFieldChange('parent', e.target.value)}
            hint="Leave as Root Category for top-level placement, or nest under any category."
          >
            <option value="">None (Root Category)</option>
            {availableParentOptions.map((cat) => {
              const isArchived = cat.status === 'archived' || cat.isActive === false;
              return (
                <option key={cat._id} value={String(cat._id)}>
                  {cat.displayPath}
                  {isArchived ? ' (Archived)' : ''}
                </option>
              );
            })}
          </Select>

          <Input
            id="category-sort-order"
            label="Sort Order"
            type="number"
            min="0"
            step="1"
            value={form.sortOrder}
            onChange={(e) => handleFieldChange('sortOrder', e.target.value)}
            error={errors.sortOrder}
            className="type-mono-md tabular-nums"
          />

          <div className="border-t border-border pt-3">
            <CategoryToggleSwitch
              id="category-active-toggle"
              label="Active"
              description="Inactive categories are hidden from public storefront listings."
              checked={form.isActive}
              onChange={(checked) => handleFieldChange('isActive', checked)}
            />
          </div>

          <div className="border-t border-border pt-4 space-y-4">
            <h4 className="type-label-lg text-text-primary">SEO Metadata (Optional)</h4>
            <Input
              id="category-seo-title"
              label="Meta Title"
              placeholder="Optional SEO page title"
              value={form.seoTitle}
              onChange={(e) => handleFieldChange('seoTitle', e.target.value)}
            />
            <Textarea
              id="category-seo-description"
              label="Meta Description"
              placeholder="Optional SEO description"
              rows={3}
              value={form.seoDescription}
              onChange={(e) => handleFieldChange('seoDescription', e.target.value)}
            />
          </div>
        </>
      }
      imageContent={
        <CategoryImageUploadCard
          title="Category Image"
          inputId="category-image-input"
          inputName="image"
          existingImageUrl={form.imageUrl}
          previewUrl={imagePreview}
          hasStagedFile={Boolean(image)}
          onFileSelect={handleFileSelect}
          onClearStaged={handleClearStagedImage}
          onRemoveSavedImage={(removed) => setRemoveImage(Boolean(removed))}
          disabled={submitting}
        />
      }
    />
  );
};

export default AddCategory;
