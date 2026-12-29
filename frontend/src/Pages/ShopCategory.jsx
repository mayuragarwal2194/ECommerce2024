import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import './CSS/ShopCategory.css';
import { fetchProductsByCategory } from '../services/api';
import ItemNew from '../Components/ItemNew/ItemNew';

const PAGE_STEP = 20;

const ShopCategory = () => {
  const { categoryId } = useParams(); // Category slug or ID from URL
  const [products, setProducts] = useState([]);
  const [sortOrder, setSortOrder] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    const fetchCategoryData = async () => {
      setProducts([]);
      setSortOrder('');
      setVisibleCount(PAGE_STEP);
      setLoading(true);
      setError(null);

      try {
        const unifiedResult = await fetchProductsByCategory(categoryId);
        if (!active) return;

        if (!unifiedResult) {
          setProducts([]);
        } else {
          setProducts(Array.isArray(unifiedResult.products) ? unifiedResult.products : []);
        }
      } catch (err) {
        if (!active) return;
        setError('Error fetching category data');
        console.error('Error fetching category data:', err);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchCategoryData();

    return () => {
      active = false;
    };
  }, [categoryId]);

  const sortedProducts = useMemo(() => {
    if (!sortOrder) return products;
    const copy = [...products];
    if (sortOrder === 'price-asc') {
      copy.sort((a, b) => (a.newPrice ?? 0) - (b.newPrice ?? 0));
    } else if (sortOrder === 'price-desc') {
      copy.sort((a, b) => (b.newPrice ?? 0) - (a.newPrice ?? 0));
    }
    return copy;
  }, [products, sortOrder]);

  const visibleProducts = sortedProducts.slice(0, visibleCount);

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
    <div className='shop-category mt-5'>
      <div className="container">
        <div className="shopcategory-indexsort my-4 d-flex align-items-center justify-content-between">
          <p className='mb-0'>
            <span className='fw-600'>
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
          <div className='shopcategory-loadmore text-center my-5 pb-5'>
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
              className='rounded-pill fw-500 px-5 py-3'
            >
              Explore More
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ShopCategory;