import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import usePayment from './usePayment';

const PaymentHarness = ({ finalTotal }) => {
  const { handleCheckout, isLoading } = usePayment({ name: 'Test', email: 'test@example.com' });
  return (
    <button type="button" disabled={isLoading} onClick={() => handleCheckout(finalTotal)}>
      Pay Now
    </button>
  );
};

describe('usePayment — P3 Error Propagation', () => {
  const originalFetch = global.fetch;
  const originalAlert = window.alert;
  const originalRazorpay = window.Razorpay;

  beforeEach(() => {
    jest.clearAllMocks();
    window.alert = jest.fn();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    window.alert = originalAlert;
    window.Razorpay = originalRazorpay;
    jest.restoreAllMocks();
  });

  test('surfaces backend 400 coupon error message on checkout', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ success: false, message: 'This coupon has expired.' }),
    });

    render(<PaymentHarness finalTotal={900} />);
    userEvent.click(screen.getByRole('button', { name: 'Pay Now' }));

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith('This coupon has expired.');
    });
  });

  test('uses safe fallback when checkout returns malformed non-JSON error', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('Unexpected token <');
      },
    });

    render(<PaymentHarness finalTotal={900} />);
    userEvent.click(screen.getByRole('button', { name: 'Pay Now' }));

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith('Failed to initiate checkout. Please try again.');
    });
  });

  test('surfaces backend 409 coupon limit error message on payment verification', async () => {
    let capturedHandler = null;
    window.Razorpay = jest.fn().mockImplementation((options) => ({
      open: () => {
        capturedHandler = options.handler;
      },
    }));

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          order: { id: 'order_1', amount: 80000, currency: 'INR' },
          key: 'rzp_test_1',
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          success: false,
          message: 'This coupon has reached its usage limit',
        }),
      });

    render(<PaymentHarness finalTotal={800} />);
    userEvent.click(screen.getByRole('button', { name: 'Pay Now' }));
    await waitFor(() => {
      expect(typeof capturedHandler).toBe('function');
    });
    await capturedHandler({
      razorpay_order_id: 'order_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: 'sig_1',
    });

    expect(window.alert).toHaveBeenCalledWith('This coupon has reached its usage limit');
  });
});
