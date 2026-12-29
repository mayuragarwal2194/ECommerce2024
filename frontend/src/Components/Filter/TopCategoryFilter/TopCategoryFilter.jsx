import React from 'react';

const TopCategoryFilter = ({ categories, selectedFilters, onCheckboxChange }) => (
  <div className="mb-4">
    <h4 className='border-bottom pb-2'>Categories</h4>
    {categories.map((category) => {
      const depth = Number.isFinite(category.depth) ? category.depth : (category.level || 0);
      return (
        <div
          key={category._id}
          className="filter-item d-flex align-items-start gap-2"
          style={depth > 0 ? { paddingLeft: `${depth * 16}px` } : undefined}
        >
          <input
            type="checkbox"
            id={`category-${category._id}`}
            className="mt-1 flex-shrink-0"
            checked={selectedFilters.includes(category._id)}
            onChange={() => onCheckboxChange('categories', category._id)}
          />
          <label
            htmlFor={`category-${category._id}`}
            className="text-capitalize cursor-pointer user-select-none text-break min-w-0"
            style={{ overflowWrap: 'anywhere' }}
          >
            {category.name}
          </label>
        </div>
      );
    })}
  </div>
);

export default TopCategoryFilter;