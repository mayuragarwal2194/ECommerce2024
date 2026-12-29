import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import './CSS/ShopCategory.css';
import {
  fetchCategoryByIdOrSlug,
  fetchProductsByCategory,
} from '../services/api';
import ItemNew from '../Components/ItemNew/ItemNew';

const PAGE_STEP = 15;

const CategoryPage = () => {
  const { idOrSlug } = useParams();
  const identifier = idOrSlug;

  const [category, setCategory] = useState(null);
  const [products, setProducts] = useState([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const [sortOrder, setSortOrder] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    const loadCategoryAndProducts = async () => {
      if (!identifier) return;
      setLoading(true);
      setError(null);
      setProducts([]);
      setCategory(null);
      setVisibleCount(PAGE_STEP);

      try {
        // 1. Try unified descendant-inclusive endpoint first (supports ID or slug at any depth)
        const [unifiedCat, unifiedResult] = await Promise.all([
          fetchCategoryByIdOrSlug(identifier),
          fetchProductsByCategory(identifier),
        ]);

        if (!active) return;

        if (unifiedResult && Array.isArray(unifiedResult.products)) {
          setCategory(unifiedCat || unifiedResult.category || null);
          setProducts(unifiedResult.products);
          return;
        }
      } catch (err) {
        if (!active) return;
        console.error('Failed to fetch category products:', err);
        setError('Failed to fetch products for this category.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadCategoryAndProducts();
    return () => {
      active = false;
    };
  }, [identifier]);

  const sortedProducts = React.useMemo(() => {
    const list = [...products];
    if (sortOrder === 'price-asc') {
      list.sort((a, b) => (a.newPrice || 0) - (b.newPrice || 0));
    } else if (sortOrder === 'price-desc') {
      list.sort((a, b) => (b.newPrice || 0) - (a.newPrice || 0));
    }
    return list;
  }, [products, sortOrder]);

  const visibleProducts = sortedProducts.slice(0, visibleCount);
  const ancestors = Array.isArray(category?.ancestors) ? category.ancestors : [];

  if (loading) {
    return (
      <div className="shop-category mt-5">
        <div className="container py-5 text-center">Loading products...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="shop-category mt-5">
        <div className="container py-5 text-center">{error}</div>
      </div>
    );
  }

  return (
    <div className="shop-category mt-4">
      <div className="container">
        {/* Dynamic Category Breadcrumbs */}
        <nav aria-label="breadcrumb" className="mb-3">
          <div className="breadcrum d-flex align-items-center flex-wrap gap-2 fw-500 text-capitalize">
            <Link to="/" className="text-decoration-none text-dark">
              Home
            </Link>
            <i className="ri-arrow-right-s-line"></i>
            <Link to="/shop" className="text-decoration-none text-dark">
              Shop
            </Link>
            {ancestors.map((anc) => (
              <React.Fragment key={anc._id}>
                <i className="ri-arrow-right-s-line"></i>
                <Link
                  to={`/c/${anc.slug || anc._id}`}
                  className="text-decoration-none text-dark"
                >
                  {anc.name}
                </Link>
              </React.Fragment>
            ))}
            {category?.name && (
              <>
                <i className="ri-arrow-right-s-line"></i>
                <span>{category.name}</span>
              </>
            )}
          </div>
        </nav>

        <div className="shopcategory-indexsort my-4 d-flex align-items-center justify-content-between">
          <p className="mb-0">
            <span className="fw-600">
              Showing {visibleProducts.length > 0 ? 1 : 0}-{visibleProducts.length}
            </span>{' '}
            Out of {sortedProducts.length} products
          </p>
          <select
            aria-label="Sort products"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="shopcategory-sort rounded-pill px-4 py-2 bg-white"
          >
            <option value="">Sort By</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </div>

        <div className="shopcategory-products">
          <div className="row row-cols-2 row-cols-md-5 g-4">
            {visibleProducts.length > 0 ? (
              visibleProducts.map((item) => (
                <ItemNew
                  key={item._id}
                  id={item._id}
                  image={item.featuredImage}
                  itemName={item.itemName}
                  newPrice={item.newPrice}
                  oldPrice={item.oldPrice}
                  tag={item.tag}
                />
              ))
            ) : (
              <p>No products found for this category.</p>
            )}
          </div>
        </div>

        {visibleCount < sortedProducts.length && (
          <div className="shopcategory-loadmore text-center my-5 pb-5">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
              className="rounded-pill fw-500 px-5 py-3"
            >
              Explore More
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default CategoryPage;
