import React, { useEffect, useState } from 'react';
import {
  fetchCategories,
  getAllSizes,
  getAllProducts,
} from '../../services/api';
import TopCategoryFilter from './TopCategoryFilter/TopCategoryFilter';
import SizeFilter from './SizeFilter/SizeFilter';
import ColorFilter from './ColorFilter/ColorFilter';
import PriceFilter from './PriceFilter/PriceFilter'; // Import the PriceFilter
import './Filter.css';
import SortBy from './SortBy/SortBy';

const orderCategoriesHierarchically = (list = []) => {
  const byParent = new Map();
  list.forEach((cat) => {
    const pKey = cat.parent ? String(cat.parent) : 'root';
    if (!byParent.has(pKey)) byParent.set(pKey, []);
    byParent.get(pKey).push(cat);
  });

  const sortSiblings = (items) =>
    [...items].sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        (a.name || '').localeCompare(b.name || '')
    );

  const ordered = [];
  const visited = new Set();

  const visit = (node, depth) => {
    const id = String(node._id);
    if (visited.has(id)) return;
    visited.add(id);
    ordered.push({ ...node, depth });
    sortSiblings(byParent.get(id) || []).forEach((child) => visit(child, depth + 1));
  };

  sortSiblings(byParent.get('root') || []).forEach((root) => visit(root, 0));

  // Include active categories whose parent is inactive or missing as fallback roots
  sortSiblings(list).forEach((cat) => {
    if (!visited.has(String(cat._id))) {
      visit(cat, 0);
    }
  });

  return ordered;
};

const Filter = ({ filters, onApplyFilter }) => {
  const [categories, setCategories] = useState([]);
  const [sizes, setSizes] = useState([]);
  const [colors, setColors] = useState([]);
  const [selectedFilters, setSelectedFilters] = useState({
    ...filters,
    priceRange: filters.priceRange || { min: 0, max: 30000 }, // Default price range
  });
  const [selectedSort, setSelectedSort] = useState(filters.sortBy || '');

  useEffect(() => {
    setSelectedFilters({
      ...filters,
      priceRange: filters.priceRange || { min: 0, max: 30000 },
    });
    setSelectedSort(filters.sortBy || '');
  }, [filters]);

  useEffect(() => {
    const fetchFilters = async () => {
      try {
        const [unified, allSizes, products] = await Promise.all([
          fetchCategories({ activeOnly: true }),
          getAllSizes(),
          getAllProducts(),
        ]);

        if (Array.isArray(unified) && unified.length > 0) {
          setCategories(orderCategoriesHierarchically(unified));
        } else {
          setCategories([]);
        }
        setSizes(allSizes);

        // Extract unique colors
        const uniqueColors = [];
        products.forEach((product) => {
          product.variants.forEach((variant) => {
            if (!uniqueColors.includes(variant.attributes.color)) {
              uniqueColors.push(variant.attributes.color);
            }
          });
        });

        setColors(uniqueColors.map((color) => ({ _id: color, name: color })));
      } catch (error) {
        console.error('Error fetching filters:', error);
      }
    };

    fetchFilters();
  }, []);

  const handleCheckboxChange = (filterType, id) => {
    setSelectedFilters((prevFilters) => {
      const updatedFilters = [...prevFilters[filterType]];
      if (updatedFilters.includes(id)) {
        return {
          ...prevFilters,
          [filterType]: updatedFilters.filter((filterId) => filterId !== id),
        };
      } else {
        updatedFilters.push(id);
        return { ...prevFilters, [filterType]: updatedFilters };
      }
    });
  };

  const handlePriceChange = (newPriceRange) => {
    setSelectedFilters((prevFilters) => ({
      ...prevFilters,
      priceRange: newPriceRange,
      sortBy: selectedSort
    }));
  };

  const handleSortChange = (sortOption) => {
    setSelectedSort(sortOption);
    const updatedFilters = { ...selectedFilters, sortBy: sortOption };
    onApplyFilter(updatedFilters); // Apply the updated filters immediately
  };


  const handleApplyFilter = () => {
    onApplyFilter(selectedFilters);
  };

  return (
    <div className="filter-component">
      <SortBy selectedSort={filters.sortBy} onSortChange={handleSortChange} />
      <TopCategoryFilter
        categories={categories}
        selectedFilters={selectedFilters.categories || []}
        onCheckboxChange={handleCheckboxChange}
      />
      <SizeFilter
        sizes={sizes}
        selectedFilters={selectedFilters.sizes}
        onCheckboxChange={handleCheckboxChange}
      />
      <ColorFilter
        colors={colors}
        selectedFilters={selectedFilters.colors}
        onCheckboxChange={handleCheckboxChange}
      />
      <PriceFilter
        minPrice={selectedFilters.priceRange.min}
        maxPrice={selectedFilters.priceRange.max}
        onPriceChange={handlePriceChange}
      />
      <button className="ff-btn ff-btn-small ff-btn-fill-dark blog-btn text-capitalize text-decoration-none d-inline-block w-fit-content mt-3" onClick={handleApplyFilter}>
        Apply Filter
      </button>
    </div>
  );
};

export default Filter;