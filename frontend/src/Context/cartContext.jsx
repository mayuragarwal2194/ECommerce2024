import React, { createContext, useState, useContext, useEffect, useCallback, useMemo, useRef } from 'react';
import { addToCart as addToCartAPI, getCart, removeFromCart as removeFromCartAPI, updateQuantityInCart, applyCoupon as applyCouponAPI, removeCoupon as removeCouponAPI } from '../services/api';
import Cookies from 'js-cookie';
import { useUser } from './UserContext';
import { isAuthenticated } from '../Components/Utils/utils';

// Create the CartContext
const CartContext = createContext();

// Create a provider component
export const CartProvider = ({ children }) => {
  const [cart, setCart] = useState({ items: [], totalPrice: 0, totalWeight: 0, finalTotal: 0, coupon: null });
  const [loading, setLoading] = useState(false);
  const [isCouponLoading, setIsCouponLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const couponRequestInFlightRef = useRef(false);
  const { userInfo, loading: userLoading } = useUser();

  // Matches backend SHIPPING_CHARGES_PAISE = 0 and Checkout UI Free shipping
  const shippingCharges = 0;

  const couponDiscount = useMemo(() => {
    return Math.max(0, Number(cart?.coupon?.discountAmount) || 0);
  }, [cart?.coupon?.discountAmount]);

  // Function to open the cart drawer
  const openCartDrawer = useCallback(() => {
    setIsCartOpen(true);
  }, []);

  // Function to close the cart drawer
  const closeCartDrawer = useCallback(() => {
    setIsCartOpen(false);
  }, []);

  // Function to toggle the cart drawer
  const toggleCartDrawer = useCallback(() => {
    setIsCartOpen((prev) => !prev);
  }, []);

  // Fetch cart data
  const fetchCart = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await getCart(); // Ensure this returns the correct data format
      setCart(data);
    } catch (error) {
      console.error('Error fetching cart:', error.message);
      setError(error.message || 'Error fetching cart');
    } finally {
      setLoading(false);
    }
  }, []);


  // Function to update the quantity of an item in the cart
  const updateItemQuantity = useCallback(async (cartId, productId, variantId, newQuantity, selectedSize, selectedColor) => {
    setLoading(true);
    setError(null);

    try {
      // Call the API to update the quantity
      await updateQuantityInCart(cartId, productId, variantId, newQuantity, selectedSize, selectedColor);

      // Update the cart state with the new cart data
      const finalUpdatedCart = await getCart();
      setCart(finalUpdatedCart); // Assuming the response contains the updated cart
    } catch (error) {
      console.error('Error updating quantity:', error.message);
      setError(error.message || 'Failed to update item quantity.');
    } finally {
      setLoading(false);
    }
  }, []);





  // Function to add an item to the cart and refresh the cart
  const addItemToCart = useCallback(async (productId, variantId, quantity, selectedSize, selectedColor) => {
    try {
      setLoading(true);

      const token = Cookies.get('authToken');
      if (!token) {
        alert('You need to log in to add products to your cart.');
        return;
      }

      // Validate the quantity
      if (typeof quantity !== 'number' || quantity <= 0) {
        alert('Please select a valid quantity greater than 0.');
        return;
      }

      if (!selectedSize) {
        alert('Please select a valid size.');
        return;
      }

      // Construct the payload to send to the API
      const payload = { productId, variantId, quantity, selectedSize, selectedColor };

      // Make the API call to add item to the cart
      const response = await addToCartAPI(payload);

      if (response && response.cart) {
        // Refetch the updated cart to get full product details and update the state
        const updatedCart = await getCart();

        setCart(updatedCart); // Update the cart with the new data
        openCartDrawer(); // Open the cart drawer after adding the item
      }

    } catch (error) {
      console.error("Error adding to cart:", error);
      alert(error.message || 'Failed to add product to cart. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [openCartDrawer]);


  // Function to remove an item from the cart
  const removeItemFromCart = useCallback(async (productId, variantId, selectedSize, selectedColor) => {
    try {
      setLoading(true);

      const token = Cookies.get('authToken');
      if (!token) {
        alert('You need to log in to remove products from your cart.');
        return;
      }

      // Construct payload for the API call
      const payload = { productId, variantId, selectedSize, selectedColor };

      // Call the remove API
      const response = await removeFromCartAPI(payload);

      if (response && response.cart) {
        // Refetch the updated cart to get full product details and update the state
        const updatedCart = await getCart();
        setCart(updatedCart); // Update the cart after item is removed
      }

    } catch (error) {
      console.error("Error removing from cart:", error);
      alert(error.message || 'Failed to remove product from cart. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch cart data when authentication is ready
  useEffect(() => {
    if (userLoading) {
      return;
    }

    if (isAuthenticated()) {
      fetchCart();
    } else {
      setCart({ items: [], totalPrice: 0, totalWeight: 0, finalTotal: 0, coupon: null });
      setError(null);
      setLoading(false);
    }
  }, [userInfo, userLoading, fetchCart]);


  const applyCoupon = useCallback(async (rawCode) => {
    const normalizedCode = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    if (!normalizedCode) {
      return { success: false, error: 'Please enter a promo code.' };
    }
    if (!Array.isArray(cart?.items) || cart.items.length === 0) {
      return { success: false, error: 'Cannot apply a coupon to an empty cart.' };
    }
    if (couponRequestInFlightRef.current) {
      return { success: false, error: 'A coupon request is already in progress.' };
    }

    couponRequestInFlightRef.current = true;
    setIsCouponLoading(true);
    setError(null);

    try {
      const result = await applyCouponAPI(normalizedCode);
      const discountAmount = Math.max(0, Number(result?.discountAmount) || 0);
      const appliedCode = result?.code || normalizedCode;
      const fallbackTotal = Math.max(0, (Number(cart?.totalPrice) || 0) - discountAmount + shippingCharges);
      const finalTotal = Math.max(
        0,
        result?.finalTotal !== undefined && result?.finalTotal !== null
          ? Number(result.finalTotal)
          : fallbackTotal
      );

      setCart((prevCart) => ({
        ...prevCart,
        coupon: { code: appliedCode, discountAmount },
        finalTotal,
      }));

      return { success: true, code: appliedCode, discountAmount, finalTotal };
    } catch (err) {
      const message = err?.message || 'Failed to apply coupon.';
      setError(message);
      return { success: false, error: message };
    } finally {
      couponRequestInFlightRef.current = false;
      setIsCouponLoading(false);
    }
  }, [cart?.items, cart?.totalPrice, shippingCharges]);

  const removeCoupon = useCallback(async () => {
    if (couponRequestInFlightRef.current) {
      return { success: false, error: 'A coupon request is already in progress.' };
    }

    couponRequestInFlightRef.current = true;
    setIsCouponLoading(true);
    setError(null);

    try {
      const result = await removeCouponAPI();
      const fallbackTotal = Math.max(0, (Number(cart?.totalPrice) || 0) + shippingCharges);
      const finalTotal = Math.max(
        0,
        result?.finalTotal !== undefined && result?.finalTotal !== null
          ? Number(result.finalTotal)
          : fallbackTotal
      );

      setCart((prevCart) => ({
        ...prevCart,
        coupon: null,
        finalTotal,
      }));

      return { success: true, finalTotal };
    } catch (err) {
      const message = err?.message || 'Failed to remove coupon.';
      setError(message);
      return { success: false, error: message };
    } finally {
      couponRequestInFlightRef.current = false;
      setIsCouponLoading(false);
    }
  }, [cart?.totalPrice, shippingCharges]);




  // Function to get the total number of items in the cart
  const getTotalCartItems = useMemo(() => {
    return (cart?.items || []).reduce((total, item) => total + item.quantity, 0);
  }, [cart?.items]);

  // Memoize total price and total weight calculations
  const getTotalPrice = useMemo(() => {
    return (cart?.items || []).reduce((total, item) => total + item.newPrice * item.quantity, 0);
  }, [cart?.items]);

  // Calculate the total price including shipping
  const getFinalPrice = useMemo(() => {
    const rawFinal =
      cart?.finalTotal !== undefined && cart?.finalTotal !== null
        ? Number(cart.finalTotal)
        : getTotalPrice - couponDiscount + shippingCharges;
    return Math.max(0, Number.isFinite(rawFinal) ? rawFinal : 0);
  }, [cart?.finalTotal, getTotalPrice, couponDiscount, shippingCharges]);

  const updateCart = (updatedCartData) => {
    setCart((prevCart) => ({ ...prevCart, ...updatedCartData }));
  };

  const getTotalWeight = useMemo(() => {
    return (cart?.items || []).reduce((total, item) => total + item.weight * item.quantity, 0);
  }, [cart?.items]);

  const contextValue = useMemo(() => ({
    cart,
    updateItemQuantity,
    addItemToCart,
    removeItemFromCart,
    applyCoupon,
    removeCoupon,
    isCouponLoading,
    couponDiscount,
    loading,
    error,
    shippingCharges,
    isCartOpen,
    openCartDrawer,
    closeCartDrawer,
    toggleCartDrawer,
    getTotalCartItems,
    getTotalPrice,
    getFinalPrice,
    getTotalWeight,
    updateCart,
  }), [cart, updateItemQuantity, addItemToCart, removeItemFromCart, applyCoupon, removeCoupon, isCouponLoading, couponDiscount, loading, error, shippingCharges, isCartOpen, openCartDrawer, closeCartDrawer, toggleCartDrawer, getTotalCartItems, getTotalPrice, getFinalPrice, getTotalWeight]);

  return (
    <CartContext.Provider value={contextValue}>
      {children}
    </CartContext.Provider>
  );
};

// Create a custom hook to use the CartContext
export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};