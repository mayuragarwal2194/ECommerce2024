import React, { useEffect, useState } from "react";
import { applyCoupon, removeCoupon } from "../../../services/api";

const OrderSummary = ({ cart, getTotalPrice, updateCart, finalTotal, setFinalTotal }) => {

  // **New States for Coupon**
  const [promoCode, setPromoCode] = useState(cart?.coupon?.code || '');
  const [discount, setDiscount] = useState(cart?.coupon?.discountAmount || 0);
  const [couponMessage, setCouponMessage] = useState(null);

  // UseEffect to sync the discount with cart updates
  useEffect(() => {
    // Sync state with cart data from backend
    setDiscount(cart?.coupon?.discountAmount || 0);
    setFinalTotal(cart?.finalTotal || getTotalPrice);
    setPromoCode(cart?.coupon?.code || ''); // Pre-fill promo code input box
    setCouponMessage(
      cart?.coupon?.code
        ? `Coupon "${cart.coupon.code}" applied successfully!`
        : null
    ); // Show a success message if a coupon is applied
  }, [cart, getTotalPrice]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApplyCoupon = async () => {
    setCouponMessage(null); // Clear previous messages
    if (!promoCode) {
      setCouponMessage('Please enter a promo code.');
      return;
    }

    try {
      const data = await applyCoupon(promoCode);
      const { discountAmount, finalTotal: updatedTotal } = data;

      setDiscount(discountAmount); // Update discount amount
      setFinalTotal(updatedTotal); // Update final total
      setCouponMessage('Coupon applied successfully!');

      // Update the cart state with applied coupon info
      updateCart({ coupon: { code: promoCode, discountAmount }, finalTotal: updatedTotal });
    } catch (error) {
      console.error('Error applying coupon:', error);
      setCouponMessage(error.message || 'Failed to apply coupon.');
    }
  };

  const handleRemoveCoupon = async () => {
    setCouponMessage(null); // Clear previous messages

    try {
      const data = await removeCoupon(); // Call the API to remove the coupon
      const { finalTotal: updatedTotal } = data;

      setDiscount(0); // Reset the discount amount
      setFinalTotal(updatedTotal); // Update final total to the original amount
      setCouponMessage('Coupon removed successfully!');

      // Update the cart state to remove coupon info
      updateCart({ coupon: null, finalTotal: updatedTotal });
    } catch (error) {
      console.error('Error removing coupon:', error);
      setCouponMessage(error.message || 'Failed to remove coupon.');
    }
  };

  return (
    <div className="order-summary">
      <h3>Order Summary</h3>
      <ul>
        {cart.items.map((item) => (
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
              Coupon "{cart.coupon.code}" applied
            </span>
            <button
              className="btn btn-outline-danger btn-sm"
              onClick={handleRemoveCoupon}
            >
              <i className="bi bi-x-lg"></i> Remove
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
            />
            <button
              className="btn btn-outline-dark btn-sm"
              onClick={handleApplyCoupon}
            >
              Apply
            </button>
          </div>
        )}
      </div>

      {couponMessage && (
        <p
          className={`text-${couponMessage.includes("successfully") ? "success" : "danger"
            }`}
        >
          {couponMessage}
        </p>
      )}
      <ul>
        <li className="d-flex justify-content-between">
          <span>Subtotal:</span>
          <span>₹ {getTotalPrice.toFixed(2)}</span>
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
          <span>₹ {finalTotal.toFixed(2)}</span>
        </li>
      </ul>
    </div>
  );
};

export default OrderSummary;