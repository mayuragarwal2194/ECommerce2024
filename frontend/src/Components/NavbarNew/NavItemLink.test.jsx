import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NavItemLink, { sanitizeNavUrl } from './NavItemLink';
import Hamburger from './Hamburger/Hamburger';
import * as api from '../../services/api';

jest.mock('../../services/api', () => ({
  fetchPublicNavigation: jest.fn(),
  fetchCategories: jest.fn(),
}));

describe('NavItemLink & Mobile Hamburger Security', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('sanitizeNavUrl rejects protocol-relative, backslash, and unsafe schemes while preserving valid routes', () => {
    expect(sanitizeNavUrl('//evil.com')).toEqual({ safe: false, type: 'invalid', href: '' });
    expect(sanitizeNavUrl('/\\evil.com')).toEqual({ safe: false, type: 'invalid', href: '' });
    expect(sanitizeNavUrl(['java', 'script:alert(1)'].join(''))).toEqual({
      safe: false,
      type: 'invalid',
      href: '',
    });
    expect(sanitizeNavUrl('data:text/html,<script>')).toEqual({ safe: false, type: 'invalid', href: '' });

    expect(sanitizeNavUrl('/c/men')).toEqual({ safe: true, type: 'internal', href: '/c/men' });
    expect(sanitizeNavUrl('https://marwar.example/info')).toEqual({
      safe: true,
      type: 'external',
      href: 'https://marwar.example/info',
    });
  });

  test('NavItemLink renders safe internal Link, external anchor with rel, and inert span for unsafe URLs', () => {
    render(
      <MemoryRouter>
        <NavItemLink to="/c/men">Men</NavItemLink>
        <NavItemLink to="https://partner.example" openInNewTab>
          Partner
        </NavItemLink>
        <NavItemLink to="//evil.example">Bad Redirect</NavItemLink>
      </MemoryRouter>
    );

    const menLink = screen.getByRole('link', { name: 'Men' });
    expect(menLink).toHaveAttribute('href', '/c/men');
    expect(menLink).not.toHaveAttribute('target');

    const partnerLink = screen.getByRole('link', { name: 'Partner' });
    expect(partnerLink).toHaveAttribute('href', 'https://partner.example');
    expect(partnerLink).toHaveAttribute('target', '_blank');
    expect(partnerLink).toHaveAttribute('rel', 'noopener noreferrer');

    const badNode = screen.getByText('Bad Redirect');
    expect(badNode.tagName).toBe('SPAN');
    expect(badNode).not.toHaveAttribute('href');
  });

  test('Hamburger mobile navigation handles external URLs, openInNewTab, and cyclic nested items safely', async () => {
    const cyclicNode = {
      _id: 'node-child-1',
      label: 'Child Safe',
      resolvedUrl: 'https://docs.example',
      openInNewTab: true,
      children: [],
    };
    const selfRefChild = {
      _id: 'node-loop',
      label: 'Loop Node',
      resolvedUrl: '/c/loop',
      children: [],
    };
    const nestedKey = 'children';
    selfRefChild[nestedKey] = [selfRefChild];

    api.fetchPublicNavigation.mockResolvedValue({
      menu: { _id: 'm1', name: 'Mobile', location: 'mobile' },
      items: [
        {
          _id: 'node-ext',
          label: 'External Partner',
          resolvedUrl: 'https://external.example',
          openInNewTab: true,
          children: [],
        },
        {
          _id: 'node-parent',
          label: 'Parent Menu',
          resolvedUrl: '/c/parent',
          children: [cyclicNode, selfRefChild],
        },
      ],
    });

    render(
      <MemoryRouter>
        <Hamburger />
      </MemoryRouter>
    );

    const extLink = await screen.findByRole('link', { name: 'External Partner' });
    expect(extLink).toHaveAttribute('href', 'https://external.example');
    expect(extLink).toHaveAttribute('target', '_blank');
    expect(extLink).toHaveAttribute('rel', 'noopener noreferrer');

    const childLink = screen.getByRole('link', { name: 'Child Safe' });
    expect(childLink).toHaveAttribute('href', 'https://docs.example');
    expect(childLink).toHaveAttribute('target', '_blank');
    expect(childLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.getByText('Loop Node')).toBeInTheDocument();
  });
});
