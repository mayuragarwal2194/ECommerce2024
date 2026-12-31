import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './CartDrawer.css';
import { useCart } from '../../../Context/cartContext'; // Updated to use the CartContext
import { API_URL } from '../../../services/api';

const CartDrawer = ({ isCartOpen, onClose, isSticky }) => {
  const { cart, removeItemFromCart, getFinalPrice, updateItemQuantity, closeCartDrawer } = useCart(); // Updated to use the CartContext
  const [isMobile, setIsMobile] = useState(false);

  // Function to determine screen size
  const updateScreenSize = () => {
    setIsMobile(window.innerWidth <= 768); // 768px is generally the breakpoint for mobile
  };

  // Call the updateScreenSize function when the component mounts and when window resizes
  useEffect(() => {
    updateScreenSize(); // Initial check
    window.addEventListener('resize', updateScreenSize); // Listen for resize events

    return () => {
      window.removeEventListener('resize', updateScreenSize); // Cleanup the event listener
    };
  }, []);

  // Set drawer height based on screen size and sticky state
  const drawerHeight = isSticky
    ? isMobile
      ? '100dvh'
      : '100dvh'
    : isMobile
      ? 'calc(100dvh - 52.4px)'
      : '100dvh';

  const TopPositionOfDrawer = isSticky
    ? isMobile
      ? '0'
      : '0'
    : isMobile
      ? '52.4px'
      : '0';

  useEffect(() => {
    if (isCartOpen) {
      document.body.classList.add('no-scroll');
    } else {
      document.body.classList.remove('no-scroll');
    }
    return () => {
      document.body.classList.remove('no-scroll');
    };
  }, [isCartOpen]);

  // Functions to increase and decrease quantity
  const increaseQuantity = (cartId, productId, variantId, quantity, selectedSize, selectedColor) => {
    updateItemQuantity(cartId, productId, variantId, quantity + 1, selectedSize, selectedColor);
  };

  const decreaseQuantity = (cartId, productId, variantId, quantity, selectedSize, selectedColor) => {
    if (quantity > 1) {
      updateItemQuantity(cartId, productId, variantId, quantity - 1, selectedSize, selectedColor);
    }
  };

  return (
    <>
      <div
        className={`cart-drawer text-dark ${isCartOpen ? 'open' : ''}`}
        style={{ height: drawerHeight, top: TopPositionOfDrawer }}
      >
        <div className="cart-drawer-header">
          <Link
            to={'/cart'}
            onClick={onClose}
            className="text-dark fw-bold text-uppercase cursor-pointer text-decoration-none"
          >
            Cart
          </Link>
          <div
            onClick={onClose}
            className="close-btn cursor-pointer line-height-normal"
            aria-label="Close cart drawer"
          >
            <i className="ri-close-large-fill text-dark"></i>
          </div>
        </div>

        <div className="cart-drawer-body pb-5">
          {Array.isArray(cart.items) && cart.items.length > 0 ? (
            cart.items.map((item) => {
              {/* console.log('Item Size Stock:', item.sizeStock); // Debugging stock availability */}

              return (
                <div key={item.variantId} className="cart-item align-items-start w-100">
                  {/* Product Image */}
                  <Link to={`/product/${item.productId}`} onClick={closeCartDrawer}>
                    <div className="cart-item-image">
                      <img
                        src={`${API_URL}/uploads/variants/featured/${item.featuredImage}`}
                        alt={item.itemName || 'Product image'}
                        className="w-100 h-100 object-cover object-position-top"
                      />
                    </div>
                  </Link>

                  <div className='ms-3 flex-1'>
                    <div className='d-flex align-items-start w-100'>
                      {/* Product Details */}
                      <div className="cart-item-details d-flex flex-column gap-1 mb-2">
                        {/* Product Name */}
                        <h6 className="">{item.itemName}</h6>
                        <p className="text-muted mb-0">Color: {item.color}</p>
                        <p className="text-muted mb-0">Size: {item.size}</p>
                      </div>
                      {/* Remove Item Button */}
                      <button
                        onClick={() =>
                          removeItemFromCart(item.productId, item.variantId, item.size, item.color)
                        }
                        className="delete-btn ms-3 line-height-normal ms-auto ps-5"
                      >
                        <i className="ri-close-line"></i>
                      </button>
                    </div>
                    <div className="d-flex align-items-center justify-content-between">

                      {/* Quantity Control */}
                      <div className="cart-quantity-controls d-flex align-items-center">
                        <button
                          onClick={() =>
                            decreaseQuantity(
                              item.cartId,
                              item.productId,
                              item.variantId,
                              item.quantity,
                              item.size,
                              item.color
                            )
                          }
                          className="decrease-qty-btn bg-transparent border border-end-0"
                          aria-label="Decrease Quantity"
                          disabled={item.quantity <= 1} // Disable when quantity is 1
                        >
                          -
                        </button>
                        <span
                          className="cartitems-quantity border-top border-bottom border-start-0 border-end-0"
                          aria-label="Selected Quantity"
                        >
                          {item.quantity}
                        </span>
                        <button
                          onClick={() =>
                            increaseQuantity(
                              item.cartId,
                              item.productId,
                              item.variantId,
                              item.quantity,
                              item.size,
                              item.color
                            )
                          }
                          className="increase-qty-btn bg-transparent border border-start-0"
                          aria-label="Increase Quantity"
                          disabled={item.quantity >= item.sizeStock} // Disable when quantity reaches stock
                        >
                          +
                        </button>
                      </div>
                      <strong className="mb-1">₹{item.newPrice}</strong>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <p>Your cart is empty.</p>
          )}
        </div>


        <div className="cart-drawer-footer">
          <div className="total-section">
            <span>Subtotal</span>
            <span>₹{cart.totalPrice ? cart.totalPrice.toFixed(2) : '0.00'}</span>
          </div>
          {Number(cart?.coupon?.discountAmount) > 0 && (
            <div className="total-section">
              <span>Discount ({cart.coupon.code})</span>
              <span>-₹{Number(cart.coupon.discountAmount).toFixed(2)}</span>
            </div>
          )}
          <div className="total-section">
            <span>Shipping</span>
            <span>Free</span>
          </div>
          <div className="total-section">
            <span><strong>Total</strong></span>
            <span><strong>₹{Math.max(0, Number(getFinalPrice) || 0).toFixed(2)}</strong></span>
          </div>
          <Link to={'/checkout'} className="ff-btn ff-btn-fill-dark text-capitalize text-decoration-none d-inline-block w-100 text-center" onClick={onClose}>
            Proceed to Checkout
          </Link>
        </div>
      </div>
      {isCartOpen && (
        <div
          className="cart-overlay"
          onClick={onClose}
          style={{ height: drawerHeight, top: TopPositionOfDrawer }}
        ></div>
      )}
    </>
  );
};

export default CartDrawer;