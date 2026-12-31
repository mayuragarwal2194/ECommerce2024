import React, { useEffect, useState } from "react";
import { useCart } from "../../../Context/cartContext";

const OrderSummary = ({ cart, getTotalPrice, finalTotal, setFinalTotal }) => {
  const { applyCoupon, removeCoupon, isCouponLoading, getFinalPrice } = useCart();

  const [promoCode, setPromoCode] = useState(cart?.coupon?.code || '');
  const [couponFeedback, setCouponFeedback] = useState(null);

  const discount = Math.max(0, Number(cart?.coupon?.discountAmount) || 0);
  const displayedSubtotal = Math.max(0, Number(getTotalPrice) || 0);
  const displayedFinalTotal = Math.max(
    0,
    Number(finalTotal !== undefined && finalTotal !== null ? finalTotal : getFinalPrice) || 0
  );

  useEffect(() => {
    const syncedTotal = Math.max(
      0,
      Number(cart?.finalTotal !== undefined && cart?.finalTotal !== null ? cart.finalTotal : getTotalPrice) || 0
    );
    if (typeof setFinalTotal === 'function') {
      setFinalTotal(syncedTotal);
    }
    setPromoCode(cart?.coupon?.code || '');
  }, [cart?.coupon?.code, cart?.coupon?.discountAmount, cart?.finalTotal, getTotalPrice, setFinalTotal]);

  const handleApplyCoupon = async () => {
    if (isCouponLoading) return;
    setCouponFeedback(null);
    const trimmed = promoCode.trim().toUpperCase();
    if (!trimmed) {
      setCouponFeedback({ type: 'danger', text: 'Please enter a promo code.' });
      return;
    }

    const result = await applyCoupon(trimmed);
    if (result.success) {
      if (typeof setFinalTotal === 'function') {
        setFinalTotal(result.finalTotal);
      }
      setCouponFeedback({ type: 'success', text: `Coupon "${result.code}" applied successfully!` });
    } else {
      setCouponFeedback({ type: 'danger', text: result.error || 'Failed to apply coupon.' });
    }
  };

  const handleRemoveCoupon = async () => {
    if (isCouponLoading) return;
    setCouponFeedback(null);

    const result = await removeCoupon();
    if (result.success) {
      setPromoCode('');
      if (typeof setFinalTotal === 'function') {
        setFinalTotal(result.finalTotal);
      }
      setCouponFeedback({ type: 'success', text: 'Coupon removed successfully!' });
    } else {
      setCouponFeedback({ type: 'danger', text: result.error || 'Failed to remove coupon.' });
    }
  };

  return (
    <div className="order-summary">
      <h3>Order Summary</h3>
      <ul>
        {(cart?.items || []).map((item) => (
          <li key={item.variantId} className="d-flex justify-content-between mb-3">
            <div className="d-flex gap-3">
              <div className="product-image border rounded position-relative">
                <img
                  src={`${process.env.REACT_APP_API_URL}/uploads/variants/featured/${item.featuredImage}`}
                  alt={item.itemName || "Product image"}
                  className="w-100 h-100 object-cover object-position-top rounded"
                />
                <span className="d-flex align-items-center justify-content-center rounded-circle text-white position-absolute">
                  {item.quantity}
                </span>
              </div>
              <div>
                <div>{item.itemName} - {item.color}</div>
                <div>{item.size}</div>
                <font size="2">
                  Get it by{" "}
                  <font size="3" className="text-success">
                    Tuesday, 14 January
                  </font>
                </font>
              </div>
            </div>
            <p>₹ {(item.quantity * item.newPrice).toFixed(2)}</p>
          </li>
        ))}
      </ul>
      <div className="my-3">
        {cart?.coupon?.code ? (
          <div className="d-flex align-items-center">
            <span className="badge bg-success me-2">
              Coupon &quot;{cart.coupon.code}&quot; applied
            </span>
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={handleRemoveCoupon}
              disabled={isCouponLoading}
            >
              <i className="bi bi-x-lg"></i> {isCouponLoading ? 'Removing...' : 'Remove'}
            </button>
          </div>
        ) : (
          <div className="d-flex">
            <input
              type="text"
              className="form-control me-3"
              id="promoCode"
              placeholder="Discount code"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              disabled={isCouponLoading}
            />
            <button
              type="button"
              className="btn btn-outline-dark btn-sm"
              onClick={handleApplyCoupon}
              disabled={isCouponLoading}
            >
              {isCouponLoading ? 'Applying...' : 'Apply'}
            </button>
          </div>
        )}
      </div>

      {couponFeedback && (
        <p className={`text-${couponFeedback.type}`} role="status">
          {couponFeedback.text}
        </p>
      )}
      <ul>
        <li className="d-flex justify-content-between">
          <span>Subtotal:</span>
          <span>₹ {displayedSubtotal.toFixed(2)}</span>
        </li>
        <li className="d-flex justify-content-between">
          <span>Shipping:</span>
          <span>Free</span>
        </li>
        {discount > 0 && (
          <li className="d-flex justify-content-between">
            <span>Discount:</span>
            <span>-₹ {discount.toFixed(2)}</span>
          </li>
        )}
        <li className="d-flex justify-content-between border-top mt-3 pt-3">
          <span>Total:</span>
          <span>₹ {displayedFinalTotal.toFixed(2)}</span>
        </li>
      </ul>
    </div>
  );
};

export default OrderSummary;