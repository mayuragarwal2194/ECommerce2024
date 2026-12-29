import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ShopCategory from './ShopCategory';
import * as api from '../services/api';

jest.mock('../services/api', () => ({
  API_URL: 'http://localhost:4000',
  fetchProductsByCategory: jest.fn(),
}));

const renderAtRoute = (initialEntry) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/:categoryId" element={<ShopCategory />} />
      </Routes>
    </MemoryRouter>
  );

describe('ShopCategory', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders products with accurate count and supports price sorting', async () => {
    api.fetchProductsByCategory.mockResolvedValue({
      category: { _id: 'cat-1', name: 'Sports Tshirts', slug: 'sports-tshirts' },
      products: [
        { _id: 'p1', itemName: 'Expensive Tee', newPrice: 900, oldPrice: 1200, featuredImage: '' },
        { _id: 'p2', itemName: 'Budget Tee', newPrice: 300, oldPrice: 500, featuredImage: '' },
      ],
    });

    renderAtRoute('/sports-tshirts');

    expect(await screen.findByText('Expensive Tee')).toBeInTheDocument();
    expect(screen.getByText('Budget Tee')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-2')).toBeInTheDocument();
    expect(screen.getByText(/Out of 2 products/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Sort products'), {
      target: { value: 'price-asc' },
    });

    const cards = screen.getAllByRole('heading', { level: 6 });
    expect(cards[0]).toHaveTextContent('Budget Tee');
    expect(cards[1]).toHaveTextContent('Expensive Tee');
  });

  test('renders clean empty state for missing or inactive categories', async () => {
    api.fetchProductsByCategory.mockResolvedValue(null);

    renderAtRoute('/missing-cat');

    await waitFor(() => {
      expect(screen.getByText('No products found for this category.')).toBeInTheDocument();
    });
    expect(screen.getByText('Showing 0-0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Explore More' })).not.toBeInTheDocument();
  });
});
