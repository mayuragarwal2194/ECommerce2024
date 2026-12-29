/* eslint-disable react/prop-types */
import { Link } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { Button, Card, CardContent, CardHeader } from '../../UI';

const CategoryFormLayout = ({
  formId,
  onSubmit,
  backTo,
  backLabel = 'Back to categories',
  levelLabel,
  title,
  saveLabel,
  mobileSaveLabel = 'Save',
  submitting = false,
  onCancel,
  detailsTitle = 'Category Details',
  detailsContent,
  imageContent,
}) => (
  <div className="space-y-4 md:space-y-6">
    {/* Form Header */}
    <section className="flex items-start justify-between gap-3 sm:items-center">
      <div className="flex min-w-0 items-start gap-3 sm:items-center">
        <Link
          to={backTo}
          aria-label={backLabel}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            arrow_back
          </span>
        </Link>
        <div className="min-w-0">
          <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
            {levelLabel}
          </span>
          <h2 className="mt-1 truncate type-headline-md md:type-headline-lg text-text-primary">
            {title}
          </h2>
        </div>
      </div>

      {/* Desktop Header Actions */}
      <div className="hidden shrink-0 items-center gap-3 sm:flex">
        <Button variant="ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" form={formId} loading={submitting}>
          {saveLabel}
        </Button>
      </div>

      {/* Mobile Compact Save Action */}
      <div className="shrink-0 sm:hidden">
        <Button type="submit" form={formId} size="sm" loading={submitting}>
          {mobileSaveLabel}
        </Button>
      </div>
    </section>

    {/* Two-Column Responsive Form */}
    <form
      id={formId}
      onSubmit={onSubmit}
      className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-12 lg:items-start"
    >
      <div className="lg:col-span-7">
        <Card>
          <CardHeader>
            <h3 className="type-title-sm sm:type-headline-md text-text-primary">
              {detailsTitle}
            </h3>
          </CardHeader>
          <CardContent className="space-y-5">{detailsContent}</CardContent>
        </Card>
      </div>

      <div className="lg:col-span-5">{imageContent}</div>

      {/* Mobile Bottom Full-Width Save */}
      <div className="sm:hidden">
        <Button type="submit" loading={submitting} className="w-full">
          {saveLabel}
        </Button>
      </div>
    </form>

    <ToastContainer position="bottom-right" />
  </div>
);

export default CategoryFormLayout;
