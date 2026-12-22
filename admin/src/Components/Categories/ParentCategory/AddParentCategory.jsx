import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { adminFetch, API_URL, getTopCategories } from '../../../Services/api';
import { Input, Select } from '../../UI';
import CategoryFormLayout from '../Shared/CategoryFormLayout';
import CategoryImageUploadCard from '../Shared/CategoryImageUploadCard';
import CategoryToggleSwitch from '../Shared/CategoryToggleSwitch';

const initialCategoryState = {
  name: '',
  megaMenu: false,
  showInNavbar: true,
  topCategory: '',
  parentImage: '',
  imageUrl: '',
};

const AddParentCategory = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [category, setCategory] = useState(initialCategoryState);
  const [isEditMode, setIsEditMode] = useState(false);
  const [topCategories, setTopCategories] = useState([]);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [errors, setErrors] = useState({ name: '', topCategory: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (location.state?.category) {
      const cat = location.state.category;
      setCategory({
        ...initialCategoryState,
        ...cat,
        megaMenu: Boolean(cat.megaMenu),
        showInNavbar:
          cat.showInNavbar !== undefined ? Boolean(cat.showInNavbar) : true,
        topCategory: cat.topCategory?._id || cat.topCategory || '',
        imageUrl: cat.parentImage || '',
      });
      setIsEditMode(true);
    }
  }, [location.state]);

  useEffect(() => {
    const fetchTopCategories = async () => {
      try {
        const data = await getTopCategories();
        setTopCategories(Array.isArray(data) ? data : []);
      } catch {
        toast.error('Failed to fetch top categories');
      }
    };
    fetchTopCategories();
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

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

    const nextErrors = { name: '', topCategory: '' };
    if ((category.name || '').trim().length < 3) {
      nextErrors.name = 'Category name must be at least 3 characters.';
    }
    if (!category.topCategory) {
      nextErrors.topCategory = 'Please select a Top Category.';
    }
    if (nextErrors.name || nextErrors.topCategory) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);

    const formData = new FormData();
    formData.append('name', category.name);
    formData.append('megaMenu', category.megaMenu);
    formData.append('showInNavbar', category.showInNavbar);
    formData.append('topCategory', category.topCategory);

    if (image) {
      formData.append('parentImage', image);
    }

    const url = isEditMode
      ? `${API_URL}/api/v1/parentcategories/${category._id}`
      : `${API_URL}/api/v1/parentcategories`;

    try {
      const response = await adminFetch(url, {
        method: isEditMode ? 'PUT' : 'POST',
        body: formData,
      });

      if (response.ok) {
        toast.success(
          isEditMode ? 'Category updated successfully!' : 'Category added successfully!'
        );
        setCategory(initialCategoryState);
        setImage(null);
        setImagePreview('');
        navigate('/parentcategories/view', {
          state: { message: `Category ${isEditMode ? 'updated' : 'added'} successfully` },
        });
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || 'Failed to add or update category');
      }
    } catch {
      toast.error('Error adding or updating category');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CategoryFormLayout
      formId="parent-category-form"
      onSubmit={handleSubmit}
      backTo="/parentcategories/view"
      backLabel="Back to Parent Categories"
      levelLabel="Level 2 · Parent Category"
      title={isEditMode ? 'Edit Parent Category' : 'Add Parent Category'}
      saveLabel={isEditMode ? 'Save Parent Category' : 'Add Parent Category'}
      mobileSaveLabel="Save"
      submitting={submitting}
      onCancel={() => navigate('/parentcategories/view')}
      detailsTitle="Parent Category Details"
      detailsContent={
        <>
          <Input
            label="Category Name"
            type="text"
            name="name"
            value={category.name}
            onChange={(e) => handleFieldChange('name', e.target.value)}
            placeholder="e.g. Footwear, Ethnic Wear"
            error={errors.name}
            required
            autoComplete="on"
            disabled={submitting}
          />

          <Select
            label="Top Category"
            name="topCategory"
            id="topCategory"
            value={category.topCategory}
            onChange={(e) => handleFieldChange('topCategory', e.target.value)}
            helperText="Assign this parent group to a Level 1 Top Category"
            error={errors.topCategory}
            required
            disabled={submitting}
          >
            <option value="">Select a Top Category</option>
            {topCategories.map((topCat) => (
              <option key={topCat._id} value={topCat._id}>
                {topCat.name}
              </option>
            ))}
          </Select>

          <div className="divide-y divide-border border-t border-border pt-2">
            <CategoryToggleSwitch
              id="megaMenu"
              label="Mega Menu"
              description="Display as a featured column inside the Top Category mega menu"
              checked={category.megaMenu}
              onChange={(checked) => handleFieldChange('megaMenu', checked)}
              disabled={submitting}
            />
            <CategoryToggleSwitch
              id="showInNavbar"
              label="Show in Navbar"
              description="Include this parent category in storefront navigation dropdowns"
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
          inputId="parentImage"
          inputName="parentImage"
          existingImageUrl={category.imageUrl}
          previewUrl={imagePreview}
          hasStagedFile={Boolean(image)}
          alt={category.name || 'Parent category preview'}
          onFileSelect={handleFileSelect}
          onClearStaged={handleClearStagedImage}
          disabled={submitting}
        />
      }
    />
  );
};

export default AddParentCategory;
