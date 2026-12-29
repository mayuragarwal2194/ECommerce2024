import React, { useEffect, useState } from 'react';
import './App.css';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import Shop from './Pages/Shop/Shop';
import ShopCategory from './Pages/ShopCategory';
import CategoryPage from './Pages/CategoryPage';
import Product from './Pages/Product';
import Cart from './Pages/Cart';
import Announcement from './Components/Announcement/Announcement';
import NavbarNew from './Components/NavbarNew/NavbarNew';
import "slick-carousel/slick/slick.css";
import "slick-carousel/slick/slick-theme.css";
import FooterNew from './Components/FooterNew/FooterNew';
import CartDrawer from './Components/NavbarNew/CartDrawer/CartDrawer';
import Contact from './Pages/Contact/Contact';
import Profile from './Components/Profile/Profile';
import Login from './Components/Login/Login';
import { PrivateRoute } from './Components/Utils/utils';
import Signup from './Components/Signup/Signup';
import PasswordReset from './Components/Profile/PasswordReset/PasswordReset';
import { ToastContainer } from 'react-toastify';
import { WishlistProvider } from './Context/WishlistContext';
import { CartProvider, useCart } from './Context/cartContext';
import { UserProvider } from './Context/UserContext';
import ScrollToTop from './Components/ScrollToTop/ScrollToTop';
import ScrollToTopBtn from './Components/ScrollToTopBtn/ScrollToTopBtn';
import LiveSearch from './Components/LiveSearch/LiveSearch';
import FloatingWhatsapp from './Components/FloatingWhatsapp/FloatingWhatsapp';
import ShopContextProvider from './Context/ShopContext';
import Home from './Pages/Home';
import CmsPage from './Pages/CmsPage';
import CheckOut from './Pages/Checkout/CheckOut';
import Thankyou from './Pages/Thankyou/Thankyou';

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <ShopContextProvider>
          <UserProvider>
            <CartProvider>
              <WishlistProvider>
                <AppContent />
              </WishlistProvider>
            </CartProvider>
          </UserProvider>
        </ShopContextProvider>
      </BrowserRouter>
    </div>
  );
}

function LegacyCategoryRedirect() {
  const { categoryId, parentId, childId } = useParams();
  const { search } = useLocation();
  const identifier = categoryId || parentId || childId;
  return <Navigate to={`/c/${encodeURIComponent(identifier || '')}${search}`} replace />;
}

function AppContent() {
  const { isCartOpen, closeCartDrawer } = useCart();

  const [isSticky, setIsSticky] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 20) {
        setIsSticky(true);
      } else {
        setIsSticky(false);
      }
    };

    window.addEventListener('scroll', handleScroll);

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  return (
    <>
      <ScrollToTop />
      <Announcement />
      <NavbarNew isSticky={isSticky} />
      <ToastContainer />
      <Routes>
        <Route path='/' element={<Home />} />
        <Route path='/shop' element={<Shop />} />
        <Route path='/:categoryId' element={<ShopCategory />} />
        <Route path='/product' element={<Product />} />
        <Route path='/product/:productId' element={<Product />} />
        <Route path='/cart' element={<Cart />} />
        <Route path='/checkout' element={<PrivateRoute element={<CheckOut />} />} />
        <Route path='/login' element={<Login />} />
        <Route path='/signup' element={<Signup />} />
        <Route path='/contact' element={<Contact />} />
        <Route path='/profile' element={<PrivateRoute element={<Profile />} />} />
        <Route path='/c/:idOrSlug' element={<CategoryPage />} />
        <Route path='/pages/:slug' element={<CmsPage />} />
        <Route path='/category/:categoryId' element={<LegacyCategoryRedirect />} />
        <Route path='/parentcat/:parentId' element={<LegacyCategoryRedirect />} />
        <Route path='/childcat/:childId' element={<LegacyCategoryRedirect />} />
        <Route path="/password-reset/:token" element={<PasswordReset />} />
        <Route path="/thank-you" element={<Thankyou />} />
      </Routes>
      <FooterNew />
      <CartDrawer isCartOpen={isCartOpen} onClose={closeCartDrawer} isSticky={isSticky} />
      <ScrollToTopBtn />
      <LiveSearch />
      <FloatingWhatsapp />
    </>
  );
}

export default App;