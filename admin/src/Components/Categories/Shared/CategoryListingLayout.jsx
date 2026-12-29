/* eslint-disable react/prop-types */
import { Link } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import StitchIcon from '../../../assets/icons/StitchIcon';
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
} from '../../UI';
import CategoryMobileCard from './CategoryMobileCard';

const CategoryListingLayout = ({
  levelLabel,
  title,
  subtitle,
  mobileSubtitle,
  addTo,
  addLabel,
  mobileAddLabel,
  searchId = 'category-search',
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search categories...',
  searchAriaLabel = 'Search categories',
  desktopFilters = null,
  mobileFilters = null,
  countLabel,
  items = [],
  columns = [],
  rowKey = '_id',
  renderMobileCardProps,
  loading = false,
  loadingLabel = 'Loading categories...',
  error = '',
  errorTitle = 'Unable to load categories',
  onRetry,
  onDismissError,
  emptyState,
  deleteDialog,
  listAriaLabel = 'Category list',
}) => {
  const renderedEmptyState = emptyState ? (
    <EmptyState
      icon={emptyState.icon}
      title={emptyState.title}
      description={emptyState.description}
      action={emptyState.action}
    />
  ) : null;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <section className="flex items-start justify-between gap-3 sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-sm text-on-accent-soft">
              {levelLabel}
            </span>
            {subtitle && (
              <span className="hidden md:inline type-body-sm text-text-secondary">
                {subtitle}
              </span>
            )}
          </div>
          <h2 className="mt-1 type-headline-md md:type-headline-lg text-text-primary">
            {title}
          </h2>
          {(mobileSubtitle || subtitle) && (
            <p className="mt-0.5 md:hidden type-body-sm text-text-secondary">
              {mobileSubtitle || subtitle}
            </p>
          )}
        </div>

        {addTo && (
          <Link to={addTo} className="shrink-0">
            <Button className="max-md:h-9 max-md:px-3 max-md:type-label-md max-md:gap-1.5 whitespace-nowrap">
              <StitchIcon name="add" className="h-[16px] w-[16px]" />
              <span className="hidden sm:inline">{addLabel}</span>
              <span className="sm:hidden">{mobileAddLabel || addLabel}</span>
            </Button>
          </Link>
        )}
      </section>

      {error && (
        <ErrorAlert
          title={errorTitle}
          message={error}
          onRetry={onRetry}
          onDismiss={onDismissError}
        />
      )}

      {loading ? (
        <Card className="flex items-center justify-center py-12">
          <LoadingSpinner size="md" label={loadingLabel} />
        </Card>
      ) : (
        <>
          {/* Mobile Search & Filter Controls */}
          <div className="flex flex-col gap-2 md:hidden">
            <Input
              id={`mobile-${searchId}`}
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchAriaLabel}
              leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
            />
            {mobileFilters}
          </div>

          {/* Desktop Unified Toolbar + DataTable Card */}
          <Card className="hidden md:block overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div className="flex flex-1 flex-wrap items-center gap-3 min-w-0">
                <div className="min-w-[220px] max-w-sm flex-1">
                  <Input
                    id={searchId}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label={searchAriaLabel}
                    leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
                  />
                </div>
                {desktopFilters}
              </div>
              {countLabel && (
                <span className="type-body-sm text-text-secondary tabular-nums whitespace-nowrap">
                  {countLabel}
                </span>
              )}
            </div>

            {items.length === 0 ? (
              <div className="p-6">{renderedEmptyState}</div>
            ) : (
              <DataTable
                withCard={false}
                columns={columns}
                data={items}
                rowKey={rowKey}
                ariaLabel={listAriaLabel}
              />
            )}
          </Card>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.length === 0 ? (
              renderedEmptyState
            ) : (
              <section aria-label={listAriaLabel} className="flex flex-col gap-3">
                {items.map((item, idx) => {
                  const cardProps = renderMobileCardProps(item, idx);
                  const key = typeof rowKey === 'function' ? rowKey(item, idx) : item?.[rowKey] ?? idx;
                  return <CategoryMobileCard key={key} {...cardProps} />;
                })}
              </section>
            )}
          </div>
        </>
      )}

      {deleteDialog && (
        <ConfirmDialog
          isOpen={deleteDialog.isOpen}
          onClose={deleteDialog.onClose}
          onConfirm={deleteDialog.onConfirm}
          title={deleteDialog.title}
          description={deleteDialog.description}
          confirmLabel={deleteDialog.confirmLabel || 'Delete'}
          destructive
          loading={deleteDialog.loading}
        />
      )}
      <ToastContainer position="bottom-right" />
    </div>
  );
};

export default CategoryListingLayout;
