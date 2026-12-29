import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CmsPage from './CmsPage';
import * as api from '../services/api';

jest.mock('../services/api', () => ({
  fetchPublicPageBySlug: jest.fn(),
}));

const renderAtRoute = (initialEntry) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/pages/:slug" element={<CmsPage />} />
      </Routes>
    </MemoryRouter>
  );

describe('CmsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    document.title = 'Marwar Shop';
  });

  test('renders published page safely and updates document title', async () => {
    api.fetchPublicPageBySlug.mockResolvedValue({
      _id: 'page-1',
      title: 'About Us',
      slug: 'about-us',
      excerpt: 'Handcrafted quality from Rajasthan.',
      content: '## Our Story\n\n- Ethically sourced\n- Made to last\n\n<script>alert("xss")</script>',
      seo: {
        title: 'About Marwar Shop',
        description: 'Learn about Marwar Shop.',
      },
    });

    const { unmount } = renderAtRoute('/pages/about-us');

    expect(screen.getByRole('status')).toBeInTheDocument();

    expect(await screen.findByRole('heading', { level: 1, name: 'About Us' })).toBeInTheDocument();
    expect(screen.getByText('Handcrafted quality from Rajasthan.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Our Story' })).toBeInTheDocument();
    expect(screen.getByText('Ethically sourced')).toBeInTheDocument();
    expect(screen.getByText('Made to last')).toBeInTheDocument();
    expect(screen.getByText('<script>alert("xss")</script>')).toBeInTheDocument();
    expect(screen.getByText('<script>alert("xss")</script>').tagName).toBe('P');
    await waitFor(() => {
      expect(document.title).toBe('About Marwar Shop');
    });

    unmount();
    expect(document.title).toBe('Marwar Shop');
  });

  test('renders not-found state when page is missing or unpublished (404)', async () => {
    api.fetchPublicPageBySlug.mockResolvedValue(null);

    renderAtRoute('/pages/missing-page');

    expect(await screen.findByRole('heading', { level: 1, name: 'Page Not Found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
  });

  test('renders clean fallback when published content is empty', async () => {
    api.fetchPublicPageBySlug.mockResolvedValue({
      _id: 'page-2',
      title: 'Privacy Policy',
      slug: 'privacy-policy',
      excerpt: '',
      content: '   ',
      seo: {},
    });

    renderAtRoute('/pages/privacy-policy');

    expect(await screen.findByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByText('No content available for this page yet.')).toBeInTheDocument();
  });

  test('renders error state when API request fails', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    api.fetchPublicPageBySlug.mockRejectedValue(new Error('Network error'));

    renderAtRoute('/pages/terms');

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Failed to load this page. Please try again later.');
    });
    consoleErrorSpy.mockRestore();
  });
});
