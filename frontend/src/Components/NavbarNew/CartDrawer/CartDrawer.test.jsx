import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CartDrawer from './CartDrawer';
import { useCart } from '../../../Context/cartContext';

jest.mock('../../../Context/cartContext', () => ({
  useCart: jest.fn(),
}));

const renderDrawer = () =>
  render(
    <MemoryRouter>
      <CartDrawer isCartOpen={true} onClose={jest.fn()} isSticky={false} />
    </MemoryRouter>
  );

describe('CartDrawer — P3 Total & Coupon Display', () => {
  test('displays discounted final total and coupon discount when a coupon is applied', () => {
    useCart.mockReturnValue({
      cart: {
        items: [],
        totalPrice: 1000,
        coupon: { code: 'SAVE20', discountAmount: 200 },
        finalTotal: 800,
      },
      removeItemFromCart: jest.fn(),
      getTotalPrice: 1000,
      getFinalPrice: 800,
      shippingCharges: 0,
      updateItemQuantity: jest.fn(),
      closeCartDrawer: jest.fn(),
    });

    renderDrawer();
    expect(screen.getByText('₹1000.00')).toBeInTheDocument();
    expect(screen.getByText('Discount (SAVE20)')).toBeInTheDocument();
    expect(screen.getByText('-₹200.00')).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('₹800.00')).toBeInTheDocument();
  });

  test('handles zero total and no-coupon cart correctly', () => {
    useCart.mockReturnValue({
      cart: {
        items: [],
        totalPrice: 0,
        coupon: null,
        finalTotal: 0,
      },
      removeItemFromCart: jest.fn(),
      getTotalPrice: 0,
      getFinalPrice: 0,
      shippingCharges: 0,
      updateItemQuantity: jest.fn(),
      closeCartDrawer: jest.fn(),
    });

    renderDrawer();
    expect(screen.queryByText(/Discount/)).not.toBeInTheDocument();
    expect(screen.getAllByText('₹0.00').length).toBeGreaterThanOrEqual(2);
  });
});
