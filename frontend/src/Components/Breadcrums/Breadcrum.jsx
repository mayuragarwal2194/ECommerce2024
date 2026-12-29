import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './Breadcrum.css';
import { fetchCategoryByIdOrSlug } from '../../services/api';

const Breadcrum = ({ product }) => {
  const [categoryDetail, setCategoryDetail] = useState(null);
  const [categoryUnavailable, setCategoryUnavailable] = useState(false);
  const categoryId = product?.category?._id || product?.category;
  const isPopulatedNonActive =
    Boolean(product?.category && typeof product.category === 'object') &&
    (product.category.isActive === false ||
      product.category.status === 'archived' ||
      product.category.status === 'trashed' ||
      Boolean(product.category.deletedAt));
  const fallbackName = !isPopulatedNonActive ? product?.category?.name || '' : '';

  useEffect(() => {
    let active = true;
    if (!categoryId || isPopulatedNonActive) {
      setCategoryDetail(null);
      setCategoryUnavailable(Boolean(isPopulatedNonActive));
      return undefined;
    }

    setCategoryDetail(null);
    setCategoryUnavailable(false);
    fetchCategoryByIdOrSlug(categoryId)
      .then((data) => {
        if (!active) return;
        if (data) {
          setCategoryDetail(data);
          setCategoryUnavailable(false);
        } else {
          setCategoryDetail(null);
          setCategoryUnavailable(true);
        }
      })
      .catch(() => {
        if (active) {
          setCategoryDetail(null);
        }
      });

    return () => {
      active = false;
    };
  }, [categoryId, isPopulatedNonActive]);

  const ancestors = Array.isArray(categoryDetail?.ancestors) ? categoryDetail.ancestors : [];
  const leafName = categoryDetail?.name || (!categoryUnavailable ? fallbackName : '');
  const leafTarget = categoryDetail?.slug || categoryId;

  return (
    <div className="breadcrum d-flex align-items-center flex-wrap gap-2 fw-500 text-capitalize mb-3">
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
          <Link to={`/c/${anc.slug || anc._id}`} className="text-decoration-none text-dark">
            {anc.name}
          </Link>
        </React.Fragment>
      ))}
      {leafName && (
        <>
          <i className="ri-arrow-right-s-line"></i>
          <Link to={`/c/${leafTarget}`} className="text-decoration-none text-dark">
            {leafName}
          </Link>
        </>
      )}
      <i className="ri-arrow-right-s-line"></i>
      <span>{product?.itemName}</span>
    </div>
  );
};

export default Breadcrum;
