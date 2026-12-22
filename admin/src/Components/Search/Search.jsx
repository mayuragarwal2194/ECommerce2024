/* eslint-disable react/prop-types */
import { Input } from '../UI';

const Search = ({ searchQuery, setSearchQuery }) => {
  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
  };

  return (
    <div className="relative w-full sm:max-w-xs">
      <i
        className="ri-search-line pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-base"
        aria-hidden="true"
      />
      <Input
        id="search"
        name="search"
        type="text"
        value={searchQuery}
        onChange={handleSearchChange}
        placeholder="Search products..."
        aria-label="Search products"
        className="pl-9"
      />
    </div>
  );
};

export default Search;
