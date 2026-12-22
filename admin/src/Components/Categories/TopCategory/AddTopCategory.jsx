import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { adminFetch, API_URL } from '../../../Services/api';
import { Input } from '../../UI';
import CategoryFormLayout from '../Shared/CategoryFormLayout';
import CategoryImageUploadCard from '../Shared/CategoryImageUploadCard';
import CategoryToggleSwitch from '../Shared/CategoryToggleSwitch';

const initialCategoryState = {
  name: '',
  megaMenu: false,
  showInNavbar: true,
  topImage: null,
  imageUrl: '',
};

const AddTopCategory = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [category, setCategory] = useState(initialCategoryState);
  const [isEditMode, setIsEditMode] = useState(false);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [nameError, setNameError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (location.state?.category) {
      setCategory({
        ...initialCategoryState,
        ...location.state.category,
        megaMenu: Boolean(location.state.category.megaMenu),
        showInNavbar:
          location.state.category.showInNavbar !== undefined
            ? Boolean(location.state.category.showInNavbar)
            : true,
        imageUrl: location.state.category.topImage || '',
      });
      setIsEditMode(true);
    }
  }, [location.state]);

  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const handleNameChange = (e) => {
    if (nameError) setNameError('');
    setCategory((prev) => ({ ...prev, name: e.target.value }));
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

    const trimmedName = (category.name || '').trim();
    if (trimmedName.length < 3) {
      setNameError('Category name must be at least 3 characters.');
      return;
    }

    setSubmitting(true);

    const formData = new FormData();
    formData.append('name', category.name);
    formData.append('megaMenu', category.megaMenu);
    formData.append('showInNavbar', category.showInNavbar);
    if (image) {
      formData.append('topImage', image);
    }

    const url = isEditMode
      ? `${API_URL}/api/v1/topcategories/${category._id}`
      : `${API_URL}/api/v1/topcategories`;

    try {
      const response = await adminFetch(url, {
        method: isEditMode ? 'PUT' : 'POST',
        body: formData,
      });

      if (response.ok) {
        const successMessage = isEditMode
          ? 'Top category updated successfully!'
          : 'Top category added successfully!';

        setCategory(initialCategoryState);
        setImage(null);
        setImagePreview('');
        navigate('/viewtopcategory', { state: { message: successMessage } });
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || 'Failed to add or update top category');
      }
    } catch {
      toast.error('Error adding or updating top category');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CategoryFormLayout
      formId="top-category-form"
      onSubmit={handleSubmit}
      backTo="/viewtopcategory"
      backLabel="Back to Top Categories"
      levelLabel="Level 1 · Top Category"
      title={isEditMode ? 'Edit Top Category' : 'Add Top Category'}
      saveLabel={isEditMode ? 'Save Top Category' : 'Add Top Category'}
      mobileSaveLabel="Save"
      submitting={submitting}
      onCancel={() => navigate('/viewtopcategory')}
      detailsTitle="Category Details"
      detailsContent={
        <>
          <Input
            label="Category Name"
            type="text"
            name="name"
            value={category.name}
            onChange={handleNameChange}
            placeholder="e.g. Men, Women, Accessories"
            error={nameError}
            required
            autoComplete="on"
            disabled={submitting}
          />

          <div className="divide-y divide-border border-t border-border pt-2">
            <CategoryToggleSwitch
              id="megaMenu"
              label="Mega Menu"
              description="Expand child columns inside storefront mega menu"
              checked={category.megaMenu}
              onChange={(checked) =>
                setCategory((prev) => ({ ...prev, megaMenu: checked }))
              }
              disabled={submitting}
            />
            <CategoryToggleSwitch
              id="showInNavbar"
              label="Show in Navbar"
              description="Display in primary storefront header navigation"
              checked={category.showInNavbar}
              onChange={(checked) =>
                setCategory((prev) => ({ ...prev, showInNavbar: checked }))
              }
              disabled={submitting}
            />
          </div>
        </>
      }
      imageContent={
        <CategoryImageUploadCard
          title="Category Image"
          inputId="topImage"
          inputName="topImage"
          existingImageUrl={category.imageUrl}
          previewUrl={imagePreview}
          hasStagedFile={Boolean(image)}
          alt={category.name || 'Top category preview'}
          onFileSelect={handleFileSelect}
          onClearStaged={handleClearStagedImage}
          disabled={submitting}
        />
      }
    />
  );
};

export default AddTopCategory;
