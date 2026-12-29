/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { adminFetch, API_URL, getCategories } from '../../Services/api';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import StitchIcon from '../../assets/icons/StitchIcon';
import ProductTable from '../ProductTable/ProductTable';
import { PRODUCT_DEMO_ITEMS } from './productDemoData';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingSpinner,
  Modal,
  Select,
} from '../UI';

// Toggle to false to disable static demo fallback when the database has no products.
const USE_DEMO_FALLBACK = true;
const PAGE_SIZE = 6;

const STOCK_BADGE_VARIANT = {
  'In Stock': 'success',
  'Low Stock': 'warning',
  'Out of Stock': 'error',
};

const computeVariantStock = (variants = []) =>
  variants.reduce((total, variant) => {
    const sizeCounts = Object.values(variant?.sizeStock || {});
    const variantTotal = sizeCounts.reduce((sum, count) => sum + (Number(count) || 0), 0);
    return total + variantTotal;
  }, 0);

const normalizeStockStatus = (rawStatus, stockCount) => {
  const statusValue = Array.isArray(rawStatus) ? rawStatus[0] : rawStatus;
  if (statusValue === 'Out Of Stock' || statusValue === 'Out of Stock' || stockCount === 0) {
    return 'Out of Stock';
  }
  if (stockCount > 0 && stockCount <= 5) {
    return 'Low Stock';
  }
  if (statusValue === 'In Stock' || stockCount > 0) {
    return 'In Stock';
  }
  return 'Out of Stock';
};

const normalizeRealProduct = (prod, categoryById = {}) => {
  const variants = Array.isArray(prod.variants) ? prod.variants : [];
  const stock = computeVariantStock(variants);
  const catId = prod.category?._id || prod.category;
  const unifiedCat = catId ? categoryById[String(catId)] : null;
  const childName = prod.category?.name || unifiedCat?.name || 'Uncategorized';
  const catStatus = prod.category?.status || unifiedCat?.status;
  const statusSuffix =
    catStatus === 'trashed' || prod.category?.deletedAt
      ? ' (Trashed)'
      : catStatus === 'archived' || prod.category?.isActive === false || unifiedCat?.isActive === false
        ? ' (Archived)'
        : '';
  const ancestorNames = (unifiedCat?.ancestors || [])
    .map((aid) => categoryById[String(aid)]?.name)
    .filter(Boolean);
  const categoryLabel =
    (ancestorNames.length > 0
      ? [...ancestorNames, childName].join(' › ')
      : childName) + statusSuffix;
  const rootOrParentLabel = ancestorNames[0] || childName;
  const primarySku = variants[0]?.sku || '';
  const searchableSkus = variants.map((v) => v?.sku).filter(Boolean);

  return {
    key: prod._id || String(prod.id),
    _id: prod._id,
    id: String(prod.id ?? ''),
    sku: primarySku || String(prod.id ?? ''),
    searchableSkus,
    name: prod.itemName || 'Untitled Product',
    image: prod.featuredImage ? `${API_URL}/uploads/featured/${prod.featuredImage}` : null,
    category: categoryLabel,
    filterCategory: rootOrParentLabel,
    mobileCategory: rootOrParentLabel,
    price: Number(prod.newPrice) || 0,
    originalPrice: prod.oldPrice ? Number(prod.oldPrice) : null,
    variantCount: variants.length,
    stock,
    stockStatus: normalizeStockStatus(prod.stockStatus, stock),
    isDemo: false,
  };
};

const formatPrice = (value) => {
  const num = Number(value);
  return Number.isFinite(num) ? `$${num.toFixed(2)}` : '—';
};

const buildPageItems = (currentPage, totalPages) => {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages = [1];
  if (currentPage > 3) pages.push('ellipsis-start');
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (currentPage < totalPages - 2) pages.push('ellipsis-end');
  pages.push(totalPages);
  return pages;
};

const ViewProducts = ({ products = [], fetchProducts }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission } = useAdminAuth();
  const canCreateProduct = hasPermission('products.create');
  const canUpdateProduct = hasPermission('products.update');
  const canDeleteProduct = hasPermission('products.delete');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(products.length === 0);
  const [error, setError] = useState('');
  const [viewProduct, setViewProduct] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [unifiedCategories, setUnifiedCategories] = useState([]);

  useEffect(() => {
    getCategories()
      .then((data) => setUnifiedCategories(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (location.state?.message) {
      toast.success(location.state.message);
      navigate(location.pathname, { replace: true });
    }
  }, [location.state, location.pathname, navigate]);

  const loadProducts = async () => {
    try {
      setLoading(true);
      setError('');
      await fetchProducts();
    } catch (err) {
      setError(err?.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categoryById = useMemo(() => {
    const map = {};
    unifiedCategories.forEach((cat) => {
      if (cat?._id) {
        map[String(cat._id)] = cat;
      }
    });
    return map;
  }, [unifiedCategories]);

  const usingDemoData = USE_DEMO_FALLBACK && !loading && !error && products.length === 0;

  const normalizedProducts = useMemo(() => {
    if (usingDemoData) {
      return PRODUCT_DEMO_ITEMS.map((item) => ({
        ...item,
        key: item.id,
        searchableSkus: [item.sku, item.id].filter(Boolean),
      }));
    }
    return products.map((prod) => normalizeRealProduct(prod, categoryById));
  }, [usingDemoData, products, categoryById]);

  const categoryOptions = useMemo(() => {
    const unique = new Set();
    normalizedProducts.forEach((item) => {
      if (item.filterCategory) unique.add(item.filterCategory);
    });
    return Array.from(unique);
  }, [normalizedProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return normalizedProducts.filter((item) => {
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.searchableSkus.some((sku) => sku.toLowerCase().includes(q));
      const matchesCategory = categoryFilter === 'all' || item.filterCategory === categoryFilter;
      const matchesStock = stockFilter === 'all' || item.stockStatus === stockFilter;
      return matchesQuery && matchesCategory && matchesStock;
    });
  }, [normalizedProducts, searchQuery, categoryFilter, stockFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, stockFilter, usingDemoData]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedProducts = useMemo(() => {
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    return filteredProducts.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredProducts, currentPage]);

  const startCount = filteredProducts.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const endCount = Math.min(currentPage * PAGE_SIZE, filteredProducts.length);
  const pageItems = buildPageItems(currentPage, totalPages);

  const handleEdit = (item) => {
    if (item.isDemo || !item._id) return;
    navigate(`/edit/${item._id}`);
  };

  const handleRequestDelete = (item) => {
    if (item.isDemo || !item._id) return;
    setDeleteTarget(item);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteTarget.isDemo || !deleteTarget._id) return;
    setDeleting(true);
    try {
      const response = await adminFetch(`${API_URL}/products/${deleteTarget._id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast.success('Product deleted successfully');
        setDeleteTarget(null);
        await fetchProducts();
      } else {
        toast.error('Failed to delete product');
      }
    } catch (err) {
      console.error('Error deleting product:', err);
      toast.error('Error deleting product');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCatalog = () => {
    if (filteredProducts.length === 0) return;
    const headers = ['ID', 'Name', 'Category', 'Price', 'Original Price', 'Variants', 'Stock', 'Stock Status'];
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredProducts.map((item) =>
      [
        item.sku || item.id,
        item.name,
        item.category,
        item.price,
        item.originalPrice ?? '',
        item.variantCount,
        item.stock,
        item.stockStatus,
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'marwar-shop-products.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const hasActiveFilters = Boolean(searchQuery.trim()) || categoryFilter !== 'all' || stockFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStockFilter('all');
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <section className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h2 className="type-headline-md md:type-headline-lg text-text-primary">Products</h2>
            <span className="hidden md:inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 type-label-md text-on-accent-soft tabular-nums">
              {normalizedProducts.length} items
            </span>
          </div>
          <p className="mt-0.5 hidden md:block type-body-md text-text-secondary">
            Manage catalog items, pricing, stock availability, and variant configurations.
          </p>
          <p className="md:hidden type-body-sm text-text-secondary tabular-nums">
            {normalizedProducts.length} items in catalog
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden md:block">
            <Button
              variant="outline"
              onClick={handleExportCatalog}
              disabled={filteredProducts.length === 0}
              className="whitespace-nowrap"
            >
              <StitchIcon name="download" className="h-[14px] w-[14px]" />
              Export Catalog
            </Button>
          </div>
          {canCreateProduct && (
            <Link to="/addproduct">
              <Button className="max-md:h-8 max-md:px-3 max-md:type-label-md max-md:gap-1.5 whitespace-nowrap">
                <StitchIcon name="add" className="h-[18px] w-[18px]" />
                Add Product
              </Button>
            </Link>
          )}
        </div>
      </section>

      {error && (
        <ErrorAlert
          title="Unable to load products"
          message={error}
          onRetry={loadProducts}
          onDismiss={() => setError('')}
        />
      )}

      {loading && products.length === 0 ? (
        <Card className="flex items-center justify-center py-12">
          <LoadingSpinner size="md" label="Loading products..." />
        </Card>
      ) : (
        <>
          {/* Mobile Search & Filter Controls */}
          <div className="flex flex-col gap-2 md:hidden">
            <Input
              id="mobile-product-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products or SKUs..."
              aria-label="Search products"
              leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
            />
            <div className="grid grid-cols-2 gap-2">
              <Select
                aria-label="Category filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="type-body-sm"
              >
                <option value="all">All Categories</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Stock filter"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
                className="type-body-sm"
              >
                <option value="all">All Stock</option>
                <option value="In Stock">In Stock</option>
                <option value="Low Stock">Low Stock</option>
                <option value="Out of Stock">Out of Stock</option>
              </Select>
            </div>
          </div>

          {/* Desktop Unified Filter Toolbar + Table + Pagination Card */}
          <Card className="hidden md:block overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
              <div className="min-w-[240px] max-w-md flex-1">
                <Input
                  id="product-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by product name or ID..."
                  aria-label="Search products"
                  leadingIcon={<StitchIcon name="search" className="h-[18px] w-[18px]" />}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  id="category-filter"
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  containerClassName="w-44"
                >
                  <option value="all">All Categories</option>
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
                <Select
                  id="stock-filter"
                  aria-label="Filter by stock status"
                  value={stockFilter}
                  onChange={(e) => setStockFilter(e.target.value)}
                  containerClassName="w-44"
                >
                  <option value="all">All Stock Status</option>
                  <option value="In Stock">In Stock</option>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Out of Stock">Out of Stock</option>
                </Select>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon="ri-shopping-bag-3-line"
                  title={hasActiveFilters ? 'No matching products' : 'No products yet'}
                  description={
                    hasActiveFilters
                      ? 'No products match the current search or filter criteria.'
                      : 'Add your first product to start building your catalog.'
                  }
                  action={
                    hasActiveFilters ? (
                      <Button variant="outline" onClick={resetFilters}>
                        Clear filters
                      </Button>
                    ) : (
                      <Link to="/addproduct">
                        <Button>Add Product</Button>
                      </Link>
                    )
                  }
                />
              </div>
            ) : (
              <>
                <ProductTable
                  products={paginatedProducts}
                  onView={(item) => setViewProduct(item)}
                  onEdit={canUpdateProduct ? handleEdit : undefined}
                  onDelete={canDeleteProduct ? handleRequestDelete : undefined}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
                  <span className="type-body-sm text-text-secondary tabular-nums">
                    Showing {startCount}–{endCount} of {filteredProducts.length} products
                  </span>
                  <nav aria-label="Pagination" className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="rounded-md border border-border px-3 py-1.5 type-label-md text-text-primary transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted cursor-pointer"
                    >
                      Previous
                    </button>
                    {pageItems.map((item) =>
                      typeof item === 'string' ? (
                        <span key={item} className="px-1 type-body-sm text-text-secondary">
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          aria-current={item === currentPage ? 'page' : undefined}
                          onClick={() => setCurrentPage(item)}
                          className={`h-8 w-8 rounded-md type-label-md tabular-nums transition-colors cursor-pointer ${
                            item === currentPage
                              ? 'bg-primary text-primary-fg'
                              : 'text-text-primary hover:bg-surface-muted'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded-md border border-border px-3 py-1.5 type-label-md text-text-primary transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted cursor-pointer"
                    >
                      Next
                    </button>
                  </nav>
                </div>
              </>
            )}
          </Card>

          {/* Mobile Product Cards + Pagination */}
          <div className="space-y-3 md:hidden">
            {filteredProducts.length === 0 ? (
              <EmptyState
                icon="ri-shopping-bag-3-line"
                title={hasActiveFilters ? 'No matching products' : 'No products yet'}
                description={
                  hasActiveFilters
                    ? 'No products match the current search or filter criteria.'
                    : 'Add your first product to start building your catalog.'
                }
                action={
                  hasActiveFilters ? (
                    <Button variant="outline" onClick={resetFilters}>
                      Clear filters
                    </Button>
                  ) : (
                    <Link to="/addproduct">
                      <Button>Add Product</Button>
                    </Link>
                  )
                }
              />
            ) : (
              <>
                <section aria-label="Product list" className="flex flex-col gap-3">
                  {paginatedProducts.map((prod) => {
                    const badgeVariant = STOCK_BADGE_VARIANT[prod.stockStatus] || 'neutral';
                    return (
                      <article
                        key={prod.key}
                        className="rounded-lg border border-border bg-surface p-3"
                      >
                        <div className="flex items-start gap-3">
                          {prod.image ? (
                            <img
                              src={prod.image}
                              alt={prod.name}
                              className="h-14 w-14 shrink-0 rounded border border-border object-cover object-top"
                            />
                          ) : (
                            <div
                              className="flex h-14 w-14 shrink-0 items-center justify-center rounded border border-border bg-surface-muted text-text-muted"
                              aria-hidden="true"
                            >
                              <span className="material-symbols-outlined text-[22px]">
                                inventory_2
                              </span>
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="truncate type-title-sm text-text-primary">
                                {prod.name}
                              </h3>
                              <span className="shrink-0 type-body-md text-text-primary tabular-nums">
                                {formatPrice(prod.price)}
                              </span>
                            </div>
                            <span className="block truncate type-mono-sm text-text-secondary">
                              {prod.sku || prod.id} · {prod.mobileCategory}
                            </span>
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <Badge variant={badgeVariant} className="type-label-sm">
                                {prod.stockStatus}
                              </Badge>
                              <div className="flex items-center gap-1">
                                {canUpdateProduct && (
                                  <button
                                    type="button"
                                    aria-label={`Edit ${prod.name}`}
                                    disabled={prod.isDemo}
                                    title={
                                      prod.isDemo
                                        ? 'Demo product — add a real product to edit'
                                        : `Edit ${prod.name}`
                                    }
                                    onClick={() => handleEdit(prod)}
                                    className="flex h-8 w-8 items-center justify-center rounded text-text-muted hover:bg-surface-muted disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                                  >
                                    <StitchIcon name="edit" className="h-[15px] w-[15px]" />
                                  </button>
                                )}
                                {canDeleteProduct && (
                                  <button
                                    type="button"
                                    aria-label={`Delete ${prod.name}`}
                                    disabled={prod.isDemo}
                                    title={
                                      prod.isDemo
                                        ? 'Demo product — add a real product to delete'
                                        : `Delete ${prod.name}`
                                    }
                                    onClick={() => handleRequestDelete(prod)}
                                    className="flex h-8 w-8 items-center justify-center rounded text-danger hover:bg-danger-soft disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                                  >
                                    <StitchIcon name="delete" className="h-[15px] w-[15px]" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </section>

                <nav aria-label="Pagination" className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="rounded-md border border-border bg-surface px-3 py-1.5 type-label-md text-text-primary disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="type-body-sm text-text-secondary tabular-nums">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-md border border-border bg-surface px-3 py-1.5 type-label-md text-text-primary disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted cursor-pointer"
                  >
                    Next
                  </button>
                </nav>
              </>
            )}
          </div>
        </>
      )}

      {/* Read-only Quick View Modal */}
      <Modal
        isOpen={Boolean(viewProduct)}
        onClose={() => setViewProduct(null)}
        title={viewProduct?.name || 'Product Details'}
        size="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setViewProduct(null)}>
              Close
            </Button>
            {viewProduct && !viewProduct.isDemo && canUpdateProduct && (
              <Button
                onClick={() => {
                  const target = viewProduct;
                  setViewProduct(null);
                  handleEdit(target);
                }}
              >
                Edit Product
              </Button>
            )}
          </div>
        }
      >
        {viewProduct && (
          <div className="space-y-4">
            <div className="flex items-start gap-4">
              {viewProduct.image ? (
                <img
                  src={viewProduct.image}
                  alt={viewProduct.name}
                  className="h-20 w-20 shrink-0 rounded-md border border-border object-cover object-top"
                />
              ) : (
                <div
                  className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-border bg-surface-muted text-text-muted"
                  aria-hidden="true"
                >
                  <span className="material-symbols-outlined text-[28px]">inventory_2</span>
                </div>
              )}
              <div className="min-w-0 space-y-1">
                <p className="type-mono-md text-text-secondary">{viewProduct.sku || viewProduct.id}</p>
                <p className="type-body-md text-text-secondary">{viewProduct.category}</p>
                <div className="flex items-center gap-2 pt-1">
                  <span className="type-title-sm text-text-primary tabular-nums">
                    {formatPrice(viewProduct.price)}
                  </span>
                  {viewProduct.originalPrice ? (
                    <span className="type-body-sm text-text-secondary line-through tabular-nums">
                      {formatPrice(viewProduct.originalPrice)}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/50 px-3 py-2.5">
              <span className="type-body-sm text-text-secondary">
                {viewProduct.variantCount} {viewProduct.variantCount === 1 ? 'variant' : 'variants'} · {viewProduct.stock} in stock
              </span>
              <Badge variant={STOCK_BADGE_VARIANT[viewProduct.stockStatus] || 'neutral'} dot>
                {viewProduct.stockStatus}
              </Badge>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Product"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
            : 'Are you sure you want to delete this product?'
        }
        confirmLabel="Delete"
        destructive
        loading={deleting}
      />
      <ToastContainer />
    </div>
  );
};

export default ViewProducts;
