import React, { createContext, useState, useEffect } from 'react';
import { getAllProducts, getParentCategories, getChildCategories } from '../Services/api';

export const ShopContext = createContext(null);

const ShopContextProvider = ({ children }) => {
  const [allProducts, setAllProducts] = useState([]);
  const [parentCategories, setParentCategories] = useState([]);
  const [childCategories, setChildCategories] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState('');
  const [cartItems, setCartItems] = useState({});

  useEffect(() => {
    const loadInitialProducts = async () => {
      try {
        setProductsLoading(true);
        setProductsError('');
        const products = await getAllProducts();
        setAllProducts(Array.isArray(products) ? products : []);
      } catch (error) {
        console.error('Error fetching products', error);
        setProductsError(error.message || 'Failed to load products.');
      } finally {
        setProductsLoading(false);
      }
    };

    const fetchCategories = async () => {
      try {
        setCategoriesLoading(true);
        setCategoriesError('');
        const [parents, children] = await Promise.all([
          getParentCategories(),
          getChildCategories(),
        ]);
        setParentCategories(Array.isArray(parents) ? parents : []);
        setChildCategories(Array.isArray(children) ? children : []);
      } catch (error) {
        console.error('Error fetching categories', error);
        setCategoriesError(error.message || 'Failed to load categories.');
      } finally {
        setCategoriesLoading(false);
      }
    };

    loadInitialProducts();
    fetchCategories();
  }, []);

  const getDefaultCart = (products) => {
    let cart = {};
    products.forEach(product => {
      cart[product._id] = 0; // Ensure you are using the correct ID field
    });
    return cart;
  };

  useEffect(() => {
    if (allProducts.length > 0) {
      setCartItems(getDefaultCart(allProducts));
    }
  }, [allProducts]);

  const addToCart = (itemId) => {
    setCartItems((prev) => ({
      ...prev,
      [itemId]: (prev[itemId] || 0) + 1,
    }));
  };

  const removeFromCart = (itemId) => {
    setCartItems((prev) => {
      if (prev[itemId] > 1) {
        return { ...prev, [itemId]: prev[itemId] - 1 };
      } else {
        const newCart = { ...prev };
        delete newCart[itemId];
        return newCart;
      }
    });
  };

  const deleteFromCart = (itemId) => {
    setCartItems((prev) => {
      const newCart = { ...prev };
      delete newCart[itemId];
      return newCart;
    });
  };

  const getTotalCartItems = () => {
    return Object.values(cartItems).reduce((total, num) => total + num, 0);
  };

  const fetchProducts = async () => {
    try {
      setProductsLoading(true);
      setProductsError('');
      const products = await getAllProducts();
      setAllProducts(Array.isArray(products) ? products : []);
    } catch (error) {
      console.error('Error fetching products', error);
      setProductsError(error.message || 'Failed to load products.');
    } finally {
      setProductsLoading(false);
    }
  };

  const contextValue = {
    allProducts,
    parentCategories,
    childCategories,
    productsLoading,
    productsError,
    categoriesLoading,
    categoriesError,
    cartItems,
    addToCart,
    removeFromCart,
    deleteFromCart,
    getTotalCartItems,
    fetchProducts, // Expose fetchProducts in the context
  };

  return (
    <ShopContext.Provider value={contextValue}>
      {children}
    </ShopContext.Provider>
  );
};

export default ShopContextProvider;