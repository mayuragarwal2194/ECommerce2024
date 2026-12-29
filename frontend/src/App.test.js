import { render, screen } from '@testing-library/react';
import App from './App';

test('renders storefront navigation and homepage landmarks', () => {
  render(<App />);
  const logoLinks = screen.getAllByRole('link', { name: /visit fashionfusion homepage/i });
  expect(logoLinks.length).toBeGreaterThan(0);
  expect(screen.getByText(/browse by/i)).toBeInTheDocument();
});
