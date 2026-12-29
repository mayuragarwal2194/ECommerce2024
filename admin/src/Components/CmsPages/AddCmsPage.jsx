import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import {
  createCmsPage,
  getCmsPageById,
  updateCmsPage,
} from '../../Services/api';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  LoadingSpinner,
  Select,
  Textarea,
} from '../UI';

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

const AddCmsPage = () => {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const isEditMode = Boolean(id);

  const [form, setForm] = useState({
    title: '',
    slug: '',
    excerpt: '',
    content: '',
    status: 'draft',
    seoTitle: '',
    seoDescription: '',
  });
  const [slugTouched, setSlugTouched] = useState(isEditMode);
  const [showPreview, setShowPreview] = useState(false);
  const [loading, setLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({ title: '', slug: '' });

  useEffect(() => {
    if (!isEditMode) return;
    const statePage = location.state?.page;
    if (statePage && String(statePage._id) === String(id)) {
      setForm({
        title: statePage.title || '',
        slug: statePage.slug || '',
        excerpt: statePage.excerpt || '',
        content: statePage.content || '',
        status: statePage.status || 'draft',
        seoTitle: statePage.seo?.title || '',
        seoDescription: statePage.seo?.description || '',
      });
      setSlugTouched(true);
      setLoading(false);
      return;
    }

    const fetchPage = async () => {
      try {
        setLoading(true);
        const page = await getCmsPageById(id);
        setForm({
          title: page.title || '',
          slug: page.slug || '',
          excerpt: page.excerpt || '',
          content: page.content || '',
          status: page.status || 'draft',
          seoTitle: page.seo?.title || '',
          seoDescription: page.seo?.description || '',
        });
        setSlugTouched(true);
      } catch (err) {
        toast.error(err.message || 'Failed to load CMS page');
        navigate('/pages');
      } finally {
        setLoading(false);
      }
    };
    fetchPage();
  }, [id, isEditMode, location.state, navigate]);

  const handleFieldChange = (field, value) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (field === 'title' && !slugTouched && !isEditMode) {
      setForm((prev) => ({ ...prev, title: value, slug: slugify(value) }));
      return;
    }
    if (field === 'slug') {
      setSlugTouched(true);
    }
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = { title: '', slug: '' };
    const trimmedTitle = form.title.trim();
    if (trimmedTitle.length < 2) {
      nextErrors.title = 'Page title must be at least 2 characters.';
    }

    const normalizedSlug = form.slug.trim() ? slugify(form.slug) : slugify(trimmedTitle);
    if (!normalizedSlug) {
      nextErrors.slug = 'Please provide a valid URL slug (letters, numbers, hyphens).';
    }

    if (nextErrors.title || nextErrors.slug) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: trimmedTitle,
        slug: normalizedSlug,
        excerpt: form.excerpt.trim(),
        content: form.content,
        status: form.status,
        seo: {
          title: form.seoTitle.trim(),
          description: form.seoDescription.trim(),
        },
      };

      if (isEditMode) {
        await updateCmsPage(id, payload);
      } else {
        await createCmsPage(payload);
      }

      navigate('/pages', {
        state: {
          message: isEditMode ? 'Page updated successfully!' : 'Page created successfully!',
        },
      });
    } catch (err) {
      const msg = err.message || 'Failed to save page';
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
        <LoadingSpinner size="md" label="Loading CMS page..." />
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex items-start justify-between gap-3 sm:items-center">
        <div className="flex min-w-0 items-start gap-3 sm:items-center">
          <Link
            to="/pages"
            aria-label="Back to CMS Pages"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary hover:bg-surface-muted"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_back
            </span>
          </Link>
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
              {isEditMode ? 'Edit CMS Page' : 'New CMS Page'}
            </span>
            <h2 className="mt-1 truncate type-headline-md md:type-headline-lg text-text-primary">
              {isEditMode ? form.title || 'Edit Page' : 'Create Page'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Button variant="ghost" onClick={() => navigate('/pages')} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="cms-page-form" loading={submitting}>
            {isEditMode ? 'Save Changes' : 'Create Page'}
          </Button>
        </div>
      </section>

      <form
        id="cms-page-form"
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-12 lg:items-start"
      >
        <div className="lg:col-span-8 space-y-4 md:space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <h3 className="type-title-sm sm:type-headline-md text-text-primary">Page Content</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPreview((prev) => !prev)}
                >
                  {showPreview ? 'Edit Content' : 'Safe Text Preview'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                id="cms-page-title"
                label="Page Title"
                placeholder="e.g. About Us"
                value={form.title}
                onChange={(e) => handleFieldChange('title', e.target.value)}
                error={errors.title}
                required
              />

              <Input
                id="cms-page-slug"
                label="Slug"
                placeholder={slugify(form.title) || 'about-us'}
                hint="Public URL path: /pages/<slug>"
                value={form.slug}
                onChange={(e) => handleFieldChange('slug', e.target.value)}
                error={errors.slug}
                className="type-mono-md"
              />

              <Input
                id="cms-page-excerpt"
                label="Excerpt (Optional)"
                placeholder="Short summary for search or previews"
                value={form.excerpt}
                onChange={(e) => handleFieldChange('excerpt', e.target.value)}
              />

              {showPreview ? (
                <div className="space-y-1.5">
                  <span className="block type-label-md text-text-primary">
                    Safe Escaped Preview (Markdown / Plain Text)
                  </span>
                  <pre className="min-h-[240px] whitespace-pre-wrap break-words rounded-lg border border-border bg-surface-muted/40 p-4 font-sans type-body-md text-text-primary">
                    {form.content || '(No content yet)'}
                  </pre>
                </div>
              ) : (
                <Textarea
                  id="cms-page-content"
                  label="Content (Markdown / Plain Text)"
                  placeholder="Write page content in Markdown or plain text..."
                  rows={12}
                  value={form.content}
                  onChange={(e) => handleFieldChange('content', e.target.value)}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-4 space-y-4 md:space-y-6">
          <Card>
            <CardHeader>
              <h3 className="type-title-sm sm:type-headline-md text-text-primary">Publishing</h3>
            </CardHeader>
            <CardContent className="space-y-4">
              <Select
                id="cms-page-status"
                label="Status"
                value={form.status}
                onChange={(e) => handleFieldChange('status', e.target.value)}
                hint="Only published pages are visible on the Storefront and selectable in Navigation."
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="type-title-sm sm:type-headline-md text-text-primary">SEO Metadata</h3>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                id="cms-page-seo-title"
                label="SEO Title"
                placeholder="Optional meta title"
                value={form.seoTitle}
                onChange={(e) => handleFieldChange('seoTitle', e.target.value)}
              />
              <Textarea
                id="cms-page-seo-description"
                label="SEO Description"
                placeholder="Optional meta description"
                rows={3}
                value={form.seoDescription}
                onChange={(e) => handleFieldChange('seoDescription', e.target.value)}
              />
            </CardContent>
          </Card>
        </div>
      </form>

      <ToastContainer />
    </div>
  );
};

export default AddCmsPage;
