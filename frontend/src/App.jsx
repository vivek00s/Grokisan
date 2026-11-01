import { Routes, Route, Navigate } from 'react-router-dom'
import Home from './pages/Home'
import Login from './pages/Login'
import VerifyOtp from './pages/VerifyOtp'
import Products from './pages/Products'
import ProductDetails from './pages/ProductDetails'
import Cart from './pages/Cart'
import Checkout from './pages/Checkout'
import OrderSuccess from './pages/OrderSuccess'
import AdminLogin from './pages/admin/AdminLogin'
import AdminDashboard from './pages/admin/AdminDashboard'
import AdminProducts from './pages/admin/AdminProducts'
import AdminProductQuality from './pages/admin/AdminProductQuality'
import AdminSellers from './pages/admin/AdminSellers'
import AdminRoute from './components/AdminRoute'
import SellerRegister from './pages/seller/register'
import SellerLogin from './pages/seller/login'
import SellerDashboard from './pages/seller/dashboard'
import SellerProducts from './pages/seller/products'
import RequireSeller from './components/RequireSeller'

export default function App() {
  return (
    <Routes>
      {/* ---------- Buyer ---------- */}
      <Route path="/" element={<Home />} />
      <Route path="/products" element={<Products />} />
      <Route path="/products/:id" element={<ProductDetails />} />
      <Route path="/cart" element={<Cart />} />
      <Route path="/checkout" element={<Checkout />} />
      <Route path="/order-success" element={<OrderSuccess />} />
      <Route path="/login" element={<Login />} />
      <Route path="/verify" element={<VerifyOtp />} />

      {/* ---------- Seller ---------- */}
      <Route path="/sell-with-us" element={<SellerRegister />} />
      <Route path="/seller/register" element={<SellerRegister />} />
      <Route path="/seller/login" element={<SellerLogin />} />
      <Route path="/seller/dashboard" element={<RequireSeller><SellerDashboard /></RequireSeller>} />
      <Route path="/seller/products" element={<RequireSeller><SellerProducts /></RequireSeller>} />

      {/* ---------- Admin ---------- */}
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
      <Route path="/admin/products" element={<AdminRoute><AdminProducts /></AdminRoute>} />
      <Route path="/admin/product-quality" element={<AdminRoute><AdminProductQuality /></AdminRoute>} />
      <Route path="/admin/sellers" element={<AdminRoute><AdminSellers /></AdminRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
