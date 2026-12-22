import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  adminFetch,
  API_URL,
  getParentCategories,
  getTopCategories,
} from '../../../Services/api';
import { Input, Select } from '../../UI';
import CategoryFormLayout from '../Shared/CategoryFormLayout';
import CategoryImageUploadCard from '../Shared/CategoryImageUploadCard';
import CategoryToggleSwitch from '../Shared/CategoryToggleSwitch';

const initialCategoryState = {
  name: '',
  parent: '',
  megaMenu: false,
  showInNavbar: true,
  childImage: null,
  imageUrl: '',
};

const getParentTopId = (parent) => {
  const raw = parent?.topCategory?._id || parent?.topCategory;
  return raw ? String(raw) : '';
};

const AddChildCategory = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [category, setCategory] = useState(initialCategoryState);
  const [isEditMode, setIsEditMode] = useState(false);
  const [topCategories, setTopCategories] = useState([]);
  const [parentCategories, setParentCategories] = useState([]);
  const [selectedTopCategory, setSelectedTopCategory] = useState('');
  const [hasUserChangedTop, setHasUserChangedTop] = useState(false);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [errors, setErrors] = useState({ name: '', parent: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (location.state?.category) {
      const categoryData = location.state.category;
      const parentId = categoryData.parent?._id || categoryData.parent || '';
      const topId = getParentTopId(categoryData.parent);

      setCategory({
        ...initialCategoryState,
        ...categoryData,
        megaMenu: Boolean(categoryData.megaMenu),
        showInNavbar:
          categoryData.showInNavbar !== undefined
            ? Boolean(categoryData.showInNavbar)
            : true,
        parent: parentId ? String(parentId) : '',
        imageUrl: categoryData.childImage || '',
      });
      setSelectedTopCategory(topId);
      setHasUserChangedTop(false);
      setIsEditMode(true);
    }
  }, [location.state]);

  useEffect(() => {
    const fetchRelationships = async () => {
      const [topResult, parentResult] = await Promise.allSettled([
        getTopCategories(),
        getParentCategories(),
      ]);

      if (topResult.status === 'fulfilled' && Array.isArray(topResult.value)) {
        setTopCategories(topResult.value);
      } else {
        toast.error('Failed to fetch top categories');
      }

      if (parentResult.status === 'fulfilled' && Array.isArray(parentResult.value)) {
        setParentCategories(parentResult.value);
      } else {
        toast.error('Failed to fetch parent categories');
      }
    };
    fetchRelationships();
  }, []);

  // In edit mode, backfill Top Category from loaded Parent Categories if state lacked populated topCategory
  useEffect(() => {
    if (
      isEditMode &&
      !hasUserChangedTop &&
      !selectedTopCategory &&
      category.parent &&
      parentCategories.length > 0
    ) {
      const matchedParent = parentCategories.find(
        (p) => String(p._id) === String(category.parent)
      );
      const derivedTopId = getParentTopId(matchedParent);
      if (derivedTopId) {
        setSelectedTopCategory(derivedTopId);
      }
    }
  }, [isEditMode, hasUserChangedTop, selectedTopCategory, category.parent, parentCategories]);

  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const filteredParentCategories = useMemo(() => {
    if (!selectedTopCategory) return parentCategories;
    return parentCategories.filter(
      (parent) => getParentTopId(parent) === selectedTopCategory
    );
  }, [parentCategories, selectedTopCategory]);

  const handleTopCategoryChange = (e) => {
    const nextTopId = e.target.value;
    setHasUserChangedTop(true);
    setSelectedTopCategory(nextTopId);

    if (nextTopId && category.parent) {
      const currentParent = parentCategories.find(
        (p) => String(p._id) === String(category.parent)
      );
      if (!currentParent || getParentTopId(currentParent) !== nextTopId) {
        setCategory((prev) => ({ ...prev, parent: '' }));
      }
    }
  };

  const handleFieldChange = (field, value) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
    setCategory((prev) => ({ ...prev, [field]: value }));
  };

  const handleFileSelect = (file) => {
    if (!file) return;
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
    setImage(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleClearStagedImage = () => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
    setImage(null);
    setImagePreview('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = { name: '', parent: '' };
    if ((category.name || '').trim().length < 3) {
      nextErrors.name = 'Category name must be at least 3 characters.';
    }
    if (!category.parent) {
      nextErrors.parent = 'Please select a Parent Category.';
    }
    if (nextErrors.name || nextErrors.parent) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);

    const formData = new FormData();
    formData.append('name', category.name);
    formData.append('megaMenu', category.megaMenu);
    formData.append('showInNavbar', category.showInNavbar);
    formData.append('parent', category.parent || '');

    if (image) {
      formData.append('childImage', image);
    }

    const url = isEditMode
      ? `${API_URL}/api/v1/childcategories/${category._id}`
      : `${API_URL}/api/v1/childcategories`;

    try {
      const response = await adminFetch(url, {
        method: isEditMode ? 'PUT' : 'POST',
        body: formData,
      });

      const responseData = await response.json();

      if (response.ok) {
        toast.success(
          isEditMode ? 'Category updated successfully!' : 'Category added successfully!'
        );
        setCategory(initialCategoryState);
        setSelectedTopCategory('');
        setImage(null);
        setImagePreview('');
        navigate('/childcategories/view', {
          state: { message: `Category ${isEditMode ? 'updated' : 'added'} successfully` },
        });
      } else {
        toast.error(responseData.message || 'Failed to add or update category');
      }
    } catch {
      toast.error('Error adding or updating category');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CategoryFormLayout
      formId="child-category-form"
      onSubmit={handleSubmit}
      backTo="/childcategories/view"
      backLabel="Back to Child Categories"
      levelLabel="Level 3 · Child Category"
      title={isEditMode ? 'Edit Child Category' : 'Add Child Category'}
      saveLabel={isEditMode ? 'Save Child Category' : 'Add Child Category'}
      mobileSaveLabel="Save"
      submitting={submitting}
      onCancel={() => navigate('/childcategories/view')}
      detailsTitle="Child Category Details"
      detailsContent={
        <>
          <Input
            label="Category Name"
            type="text"
            name="name"
            value={category.name}
            onChange={(e) => handleFieldChange('name', e.target.value)}
            placeholder="e.g. Running Shoes, Kurtas"
            error={errors.name}
            required
            autoComplete="on"
            disabled={submitting}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Top Category"
              id="childTopCategory"
              value={selectedTopCategory}
              onChange={handleTopCategoryChange}
              disabled={submitting}
            >
              <option value="">All Top Categories</option>
              {topCategories.map((topCat) => (
                <option key={topCat._id} value={String(topCat._id)}>
                  {topCat.name}
                </option>
              ))}
            </Select>

            <Select
              label="Parent Category"
              name="parent"
              id="parent"
              value={category.parent || ''}
              onChange={(e) => handleFieldChange('parent', e.target.value)}
              error={errors.parent}
              required
              disabled={submitting}
            >
              <option value="">Select Parent Category</option>
              {filteredParentCategories.map((cat) => (
                <option key={cat._id} value={String(cat._id)}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="divide-y divide-border border-t border-border pt-2">
            <CategoryToggleSwitch
              id="megaMenu"
              label="Mega Menu"
              description="Show link under its parent column in the storefront mega menu"
              checked={category.megaMenu}
              onChange={(checked) => handleFieldChange('megaMenu', checked)}
              disabled={submitting}
            />
            <CategoryToggleSwitch
              id="showInNavbar"
              label="Show in Navbar"
              description="Display in storefront header navigation menus"
              checked={category.showInNavbar}
              onChange={(checked) => handleFieldChange('showInNavbar', checked)}
              disabled={submitting}
            />
          </div>
        </>
      }
      imageContent={
        <CategoryImageUploadCard
          title="Category Image"
          inputId="childImage"
          inputName="childImage"
          existingImageUrl={category.imageUrl}
          previewUrl={imagePreview}
          hasStagedFile={Boolean(image)}
          alt={category.name || 'Child category preview'}
          onFileSelect={handleFileSelect}
          onClearStaged={handleClearStagedImage}
          disabled={submitting}
        />
      }
    />
  );
};

export default AddChildCategory;
