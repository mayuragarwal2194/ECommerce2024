import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Breadcrum from './Breadcrum';
import * as api from '../../services/api';

jest.mock('../../services/api', () => ({
  fetchCategoryByIdOrSlug: jest.fn(),
}));

describe('Breadcrum Category Lifecycle Guards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders ancestor and leaf links when category is active', async () => {
    api.fetchCategoryByIdOrSlug.mockResolvedValue({
      _id: 'cat-leaf',
      name: 'Sports Tshirts',
      slug: 'sports-tshirts',
      ancestors: [{ _id: 'cat-root', name: 'Men', slug: 'men' }],
    });

    render(
      <MemoryRouter>
        <Breadcrum
          product={{
            itemName: 'Runner Tee',
            category: { _id: 'cat-leaf', name: 'Sports Tshirts', isActive: true, status: 'active' },
          }}
        />
      </MemoryRouter>
    );

    expect(await screen.findByRole('link', { name: 'Men' })).toHaveAttribute('href', '/c/men');
    expect(screen.getByRole('link', { name: 'Sports Tshirts' })).toHaveAttribute('href', '/c/sports-tshirts');
    expect(screen.getByText('Runner Tee')).toBeInTheDocument();
  });

  test('hides archived or trashed category breadcrumbs safely without broken links', async () => {
    api.fetchCategoryByIdOrSlug.mockResolvedValue(null);

    render(
      <MemoryRouter>
        <Breadcrum
          product={{
            itemName: 'Legacy Order Tee',
            category: { _id: 'cat-trashed', name: 'Secret Trashed Cat', isActive: false, status: 'trashed' },
          }}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Legacy Order Tee')).toBeInTheDocument();
    });
    expect(screen.queryByText('Secret Trashed Cat')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/shop');
  });
});
