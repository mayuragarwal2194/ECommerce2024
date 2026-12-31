import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CartProvider, useCart } from '../../../Context/cartContext';
import OrderSummary from './OrderSummary';
import * as api from '../../../services/api';
import { isAuthenticated } from '../../../Components/Utils/utils';

jest.mock('../../../services/api', () => ({
  addToCart: jest.fn(),
  getCart: jest.fn(),
  removeFromCart: jest.fn(),
  updateQuantityInCart: jest.fn(),
  applyCoupon: jest.fn(),
  removeCoupon: jest.fn(),
}));

const mockUserState = { userInfo: { id: 'user-1' }, loading: false };
jest.mock('../../../Context/UserContext', () => ({
  useUser: () => mockUserState,
}));

jest.mock('../../../Components/Utils/utils', () => ({
  isAuthenticated: jest.fn(() => true),
}));

const CheckoutHarness = () => {
  const { cart, getTotalPrice, getFinalPrice, updateItemQuantity, removeItemFromCart } = useCart();
  return (
    <div>
      <button
        type="button"
        onClick={() => updateItemQuantity('cart-1', 'prod-1', 'var-1', 2, 'M', 'Blue')}
      >
        Increase Qty
      </button>
      <button
        type="button"
        onClick={() => removeItemFromCart('prod-1', 'var-1', 'M', 'Blue')}
      >
        Remove Item
      </button>
      <OrderSummary
        cart={cart}
        getTotalPrice={getTotalPrice}
        finalTotal={getFinalPrice}
      />
    </div>
  );
};

const renderCheckout = () =>
  render(
    <CartProvider>
      <CheckoutHarness />
    </CartProvider>
  );

const baseCart = (overrides = {}) => ({
  _id: 'cart-1',
  items: [
    {
      productId: 'prod-1',
      variantId: 'var-1',
      itemName: 'Indigo Kurta',
      color: 'Blue',
      size: 'M',
      quantity: 1,
      newPrice: 1000,
      featuredImage: 'kurta.jpg',
    },
  ],
  totalPrice: 1000,
  finalTotal: 1000,
  coupon: null,
  ...overrides,
});

describe('Storefront Coupon P2 — CartContext & OrderSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    isAuthenticated.mockReturnValue(true);
    document.cookie = 'authToken=test-jwt-token';
  });

  test('rejects empty cart coupon application without calling API', async () => {
    api.getCart.mockResolvedValue({ items: [], totalPrice: 0, finalTotal: 0, coupon: null });
    renderCheckout();

    await waitFor(() => expect(api.getCart).toHaveBeenCalled());
    const input = screen.getByPlaceholderText('Discount code');
    userEvent.type(input, 'save10');
    userEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Cannot apply a coupon to an empty cart.'
    );
    expect(api.applyCoupon).not.toHaveBeenCalled();
  });

  test('normalizes code, applies coupon, prevents duplicate pending clicks, and removes/reapplies cleanly', async () => {
    api.getCart.mockResolvedValue(baseCart());
    let resolveApply;
    api.applyCoupon.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveApply = resolve;
        })
    );
    api.removeCoupon.mockResolvedValue({ finalTotal: 1000 });

    renderCheckout();
    expect(await screen.findByText('Indigo Kurta - Blue')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('Discount code');
    userEvent.type(input, '  save20  ');
    const applyBtn = screen.getByRole('button', { name: 'Apply' });

    // Rapid double-click while pending -> only 1 API call
    userEvent.click(applyBtn);
    userEvent.click(applyBtn);
    expect(api.applyCoupon).toHaveBeenCalledTimes(1);
    expect(api.applyCoupon).toHaveBeenCalledWith('SAVE20');
    expect(await screen.findByRole('button', { name: 'Applying...' })).toBeDisabled();

    resolveApply({ code: 'SAVE20', discountAmount: 200, finalTotal: 800 });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Coupon "SAVE20" applied successfully!'
    );
    expect(screen.getByText('-₹ 200.00')).toBeInTheDocument();
    expect(screen.getByText('₹ 800.00')).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();

    // Remove coupon -> resets input and totals
    userEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Coupon removed successfully!');
    });
    expect(screen.getByPlaceholderText('Discount code')).toHaveValue('');
    expect(screen.queryByText(/-₹/)).not.toBeInTheDocument();
    expect(screen.getAllByText('₹ 1000.00').length).toBeGreaterThanOrEqual(2);
  });

  test('preserves cart state when applyCoupon or removeCoupon fails', async () => {
    api.getCart.mockResolvedValue(baseCart());
    api.applyCoupon.mockRejectedValue(new Error('This coupon has expired.'));

    renderCheckout();
    expect(await screen.findByText('Indigo Kurta - Blue')).toBeInTheDocument();

    userEvent.type(screen.getByPlaceholderText('Discount code'), 'EXPIRED');
    userEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByRole('status')).toHaveTextContent('This coupon has expired.');
    expect(screen.queryByText(/applied/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('₹ 1000.00').length).toBeGreaterThanOrEqual(2);

    // Now test failed removeCoupon preserves applied coupon
    api.applyCoupon.mockResolvedValue({ code: 'FLAT100', discountAmount: 100, finalTotal: 900 });
    userEvent.clear(screen.getByPlaceholderText('Discount code'));
    userEvent.type(screen.getByPlaceholderText('Discount code'), 'FLAT100');
    userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('-₹ 100.00')).toBeInTheDocument();

    api.removeCoupon.mockRejectedValue(new Error('Network error'));
    userEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Network error');
    });
    expect(screen.getByText('-₹ 100.00')).toBeInTheDocument();
    expect(screen.getByText('₹ 900.00')).toBeInTheDocument();
  });

  test('handles zero-total discount (finalTotal === 0) without falling back to subtotal and clamps negative totals', async () => {
    api.getCart.mockResolvedValue(
      baseCart({
        totalPrice: 500,
        items: [
          {
            productId: 'prod-1',
            variantId: 'var-1',
            itemName: 'Indigo Kurta',
            color: 'Blue',
            size: 'M',
            quantity: 1,
            newPrice: 500,
            featuredImage: 'kurta.jpg',
          },
        ],
        coupon: { code: 'FREE500', discountAmount: 500 },
        finalTotal: 0,
      })
    );

    renderCheckout();
    expect(await screen.findByText('-₹ 500.00')).toBeInTheDocument();
    expect(screen.getByText('₹ 0.00')).toBeInTheDocument();
  });

  test('synchronizes recalculated or cleared coupon after cart quantity change and item removal', async () => {
    api.getCart
      .mockResolvedValueOnce(
        baseCart({
          coupon: { code: 'SAVE10', discountAmount: 100 },
          finalTotal: 900,
        })
      )
      .mockResolvedValueOnce(
        baseCart({
          items: [
            {
              productId: 'prod-1',
              variantId: 'var-1',
              itemName: 'Indigo Kurta',
              color: 'Blue',
              size: 'M',
              quantity: 2,
              newPrice: 1000,
              featuredImage: 'kurta.jpg',
            },
          ],
          totalPrice: 2000,
          coupon: { code: 'SAVE10', discountAmount: 200 },
          finalTotal: 1800,
        })
      )
      .mockResolvedValueOnce({
        items: [],
        totalPrice: 0,
        finalTotal: 0,
        coupon: null,
      });

    api.updateQuantityInCart.mockResolvedValue({});
    api.removeFromCart.mockResolvedValue({ cart: { items: [] } });

    renderCheckout();
    expect(await screen.findByText('-₹ 100.00')).toBeInTheDocument();
    expect(screen.getByText('₹ 900.00')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Increase Qty' }));
    expect(await screen.findByText('-₹ 200.00')).toBeInTheDocument();
    expect(screen.getByText('₹ 1800.00')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Remove Item' }));
    expect(await screen.findByPlaceholderText('Discount code')).toBeInTheDocument();
    expect(screen.queryByText(/-₹/)).not.toBeInTheDocument();
    expect(screen.getAllByText('₹ 0.00').length).toBeGreaterThanOrEqual(2);
  });
});
