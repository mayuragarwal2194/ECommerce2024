/* eslint-disable react/prop-types */
import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import './AdminPanel.css';
import ProductForm from './ProductForm/ProductForm';
import ViewProducts from './ViewProduct/ViewProduct';
import { getAllProducts } from '../Services/api';

const AdminPanel = ({ activeTab: initialTab }) => {
  const [products, setProducts] = useState([]);
  const [activeTab, setActiveTab] = useState(initialTab);
  const { productId } = useParams();

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (products.length === 0) fetchProducts();
    if (productId) {
      setActiveTab('editProduct');
    }
  }, [productId, products.length]);

  const fetchProducts = async () => {
    try {
      const data = await getAllProducts();
      setProducts(data);
    } catch (error) {
      console.error('Error fetching products:', error);
      throw error;
    }
  };

  return (
    <div>
      {activeTab === 'addProduct' && (
        <ProductForm fetchProducts={fetchProducts} />
      )}
      {activeTab === 'editProduct' && (
        <ProductForm fetchProducts={fetchProducts} productId={productId} />
      )}
      {activeTab === 'viewProducts' && (
        <ViewProducts
          products={products}
          fetchProducts={fetchProducts}
        />
      )}
    </div>
  );
};

export default AdminPanel;
