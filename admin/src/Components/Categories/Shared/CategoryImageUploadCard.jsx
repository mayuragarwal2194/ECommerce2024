/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../../../Services/api';
import StitchIcon from '../../../assets/icons/StitchIcon';
import { Card, CardContent, CardHeader } from '../../UI';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_EXTENSIONS = /\.(jpeg|jpg|png|webp|gif)$/i;

const normalizeImageUrl = (imagePath) => {
  if (!imagePath || typeof imagePath !== 'string') return '';
  if (/^https?:\/\//i.test(imagePath)) return imagePath;
  const normalized = imagePath.replace(/\\/g, '/').replace(/^\/+/, '');
  return normalized ? `${API_URL}/${normalized}` : '';
};

const validateImageFile = (file) => {
  if (!file) return '';
  const mime = (file.type || '').toLowerCase();
  const validMime = mime ? ALLOWED_MIME_TYPES.has(mime) : false;
  const validExt = ALLOWED_EXTENSIONS.test(file.name || '');

  if (!validMime || !validExt) {
    return 'Unsupported file type. Please upload JPEG, JPG, PNG, WEBP, or GIF.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return 'File size exceeds 5MB limit. Please choose a smaller image.';
  }
  return '';
};

const CategoryImageUploadCard = ({
  title = 'Category Image',
  inputId = 'category-image',
  inputName = 'image',
  existingImageUrl = '',
  previewUrl = '',
  hasStagedFile = false,
  alt = 'Category preview',
  onFileSelect,
  onClearStaged,
  onRemoveSavedImage,
  disabled = false,
}) => {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [imgError, setImgError] = useState(false);
  const [isSavedImageCleared, setIsSavedImageCleared] = useState(false);

  useEffect(() => {
    setIsSavedImageCleared(false);
    setImgError(false);
  }, [existingImageUrl]);

  const normalizedSavedUrl = normalizeImageUrl(existingImageUrl);
  const showSavedUrl = !isSavedImageCleared && !imgError ? normalizedSavedUrl : '';
  const displayUrl = previewUrl || showSavedUrl;
  const hasExistingImage = Boolean(normalizedSavedUrl);

  const processFile = (file) => {
    if (!file || disabled) return;
    const error = validateImageFile(file);
    if (error) {
      setValidationError(error);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }
    setValidationError('');
    setImgError(false);
    setIsSavedImageCleared(false);
    if (onRemoveSavedImage) {
      onRemoveSavedImage(false);
    }
    onFileSelect(file);
  };

  const handleInputChange = (e) => {
    const file = e.target.files?.[0];
    processFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const file = e.dataTransfer?.files?.[0];
    processFile(file);
  };

  const handleClear = () => {
    setValidationError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (hasStagedFile) {
      setIsSavedImageCleared(false);
      onClearStaged();
      return;
    }
    if (hasExistingImage) {
      setIsSavedImageCleared(true);
      if (onRemoveSavedImage) {
        onRemoveSavedImage(true);
      }
    }
  };

  const uploadHeadline =
    displayUrl || hasExistingImage ? 'Upload replacement image' : 'Upload category image';
  const mobileUploadHeadline =
    displayUrl || hasExistingImage ? 'Replace image' : 'Upload image';

  return (
    <Card>
      <CardHeader>
        <h3 className="type-title-sm sm:type-headline-md text-text-primary">{title}</h3>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3 sm:flex-col sm:items-stretch sm:gap-4">
          {/* Preview Box */}
          {displayUrl ? (
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-muted sm:mx-auto sm:h-48 sm:w-48">
              <img
                src={displayUrl}
                alt={alt}
                onError={() => {
                  if (!previewUrl) setImgError(true);
                }}
                className="h-full w-full object-cover object-top"
              />
              {displayUrl && (
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={disabled}
                  aria-label={
                    hasStagedFile
                      ? 'Clear selected replacement image'
                      : 'Clear saved image preview'
                  }
                  title={
                    hasStagedFile
                      ? hasExistingImage
                        ? 'Restore saved image'
                        : 'Remove selected image'
                      : 'Clear saved image preview'
                  }
                  className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-danger shadow-sm transition-colors hover:bg-danger-soft cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div
              className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-text-muted sm:mx-auto sm:h-44 sm:w-44"
              aria-hidden="true"
            >
              <StitchIcon name="category" className="h-8 w-8 sm:h-10 sm:w-10" />
            </div>
          )}

          {/* Upload / Dropzone Area */}
          <div className="min-w-0 flex-1">
            <input
              ref={fileInputRef}
              id={inputId}
              name={inputName}
              type="file"
              accept=".jpeg,.jpg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
              onChange={handleInputChange}
              disabled={disabled}
              className="sr-only"
            />
            <label
              htmlFor={inputId}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-3 py-4 text-center transition-colors sm:px-4 sm:py-5 ${
                isDragging
                  ? 'border-brand bg-accent-soft/60'
                  : 'border-border-strong bg-surface-muted/40 hover:bg-surface-muted'
              } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <span
                className="material-symbols-outlined mb-1.5 text-[22px] text-brand"
                aria-hidden="true"
              >
                cloud_upload
              </span>
              <span className="hidden sm:block type-label-md text-text-primary">
                {uploadHeadline}
              </span>
              <span className="sm:hidden type-label-md text-text-primary">
                {mobileUploadHeadline}
              </span>
              <span className="mt-0.5 type-body-sm text-text-secondary">
                JPEG, JPG, PNG, WEBP or GIF up to 5MB
              </span>
            </label>
          </div>
        </div>

        {hasStagedFile && hasExistingImage && (
          <p className="type-body-sm text-text-secondary">
            New image staged. Clear (×) to restore the currently saved image.
          </p>
        )}

        {!hasStagedFile && isSavedImageCleared && hasExistingImage && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/60 px-3 py-2">
            <span className="type-body-sm text-text-secondary">
              {onRemoveSavedImage
                ? 'Saved image will be removed when you save.'
                : 'Saved image cleared from preview (backend retains it unless replaced).'}
            </span>
            <button
              type="button"
              onClick={() => {
                setIsSavedImageCleared(false);
                if (onRemoveSavedImage) {
                  onRemoveSavedImage(false);
                }
              }}
              disabled={disabled}
              className="type-label-md text-primary hover:underline cursor-pointer disabled:opacity-50"
            >
              Restore
            </button>
          </div>
        )}

        {validationError && (
          <p role="alert" className="type-body-sm text-danger">
            {validationError}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default CategoryImageUploadCard;
