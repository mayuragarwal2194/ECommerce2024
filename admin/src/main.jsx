import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import ShopContextProvider from './Context/ShopContext';
import { ThemeProvider } from './Context/ThemeContext';
import { AdminAuthProvider } from './Context/AdminAuthContext';

ReactDOM.createRoot(document.getElementById('root')).render(
  <ThemeProvider>
    <AdminAuthProvider>
      <ShopContextProvider>
        <App />
      </ShopContextProvider>
    </AdminAuthProvider>
  </ThemeProvider>
)
