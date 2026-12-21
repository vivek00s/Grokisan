import { useEffect, useState } from 'react'
import { clearAuth, getAuth, getToken } from './utils/auth'
import api from './services/api'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import ScrollToTop from './components/ScrollToTop'
import Toast from './components/Toast'
import Home from './pages/Home'
import Login from './pages/Login'
import VerifyOtp from './pages/VerifyOtp'
import Products from './pages/Products'
import ProductDetails from './pages/ProductDetails'
import Cart from './pages/Cart'
import Wishlist from './pages/Wishlist'
import Profile from './pages/Profile'
import Checkout from './pages/Checkout'
import OrderSuccess from './pages/OrderSuccess'
import Orders from './pages/Orders'
import OrderTracking from './pages/OrderTracking'
import AdminLogin from './pages/admin/AdminLogin'
import AdminDashboard from './pages/admin/AdminDashboard'
import AdminProducts from './pages/admin/AdminProducts'
import AdminProductQuality from './pages/admin/AdminProductQuality'
import AdminSellers from './pages/admin/AdminSellers'
import AdminShipments from './pages/admin/AdminShipments'
import AdminRoute from './components/AdminRoute'
import SellerRegister from './pages/seller/register'
import SellerLogin from './pages/seller/login'
import SellerDashboard from './pages/seller/dashboard'
import SellerProducts from './pages/seller/products'
import SellerShipments from './pages/seller/shipments'
import RequireSeller from './components/RequireSeller'

export default function App() {
  const { pathname } = useLocation()
  const buyerPage = !/^\/(admin|seller)(\/|$)/.test(pathname) && pathname !== '/sell-with-us'
  const [checking, setChecking] = useState(Boolean(getAuth()))
  const [unavailable, setUnavailable] = useState(false)
  const [retry, setRetry] = useState(0)
  const [, refreshAccount] = useState(0)

  useEffect(() => {
    if (!buyerPage) return
    let active = true
    let sequence = 0
    async function checkSession() {
      const check = ++sequence
      const auth = getAuth()
      const current = () => active && check === sequence && getToken() === (auth?.token || null)
      let completed = true
      try {
        if (auth) {
          if (!auth.token || !auth.user?.mobile) clearAuth()
          else {
            const { data } = await api.get('/auth/session', { timeout: 10000 })
            if (current() && data.mobile !== auth.user.mobile) clearAuth()
          }
        }
        if (active && check === sequence) setUnavailable(false)
      } catch (error) {
        if (!current()) return
        if (error.response?.status === 401) {
          clearAuth()
          setUnavailable(false)
        } else {
          completed = false
          setUnavailable(true)
        }
      } finally {
        if (active && check === sequence && completed) setChecking(false)
      }
    }
    function onAuthChange() {
      refreshAccount(n => n + 1)
      setUnavailable(false)
    }
    function onStorage(event) {
      if (event.key === 'kisanfarm_auth' || event.key === null) {
        setChecking(Boolean(getAuth()))
        onAuthChange()
        checkSession()
      }
    }
    checkSession()
    window.addEventListener('auth-changed', onAuthChange)
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', checkSession)
    window.addEventListener('online', checkSession)
    return () => {
      active = false
      window.removeEventListener('auth-changed', onAuthChange)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', checkSession)
      window.removeEventListener('online', checkSession)
    }
  }, [buyerPage, retry])

  if (buyerPage && checking && !unavailable) return <p className="shop-empty" role="status">Checking your login?</p>
  if (buyerPage && unavailable && checking && !['/login', '/verify'].includes(pathname)) {
    return <div className="shop-empty">Could not verify your login. <button type="button" className="btn btn-ghost" onClick={() => setRetry(n => n + 1)}>Retry</button></div>
  }
  return (
    <>
      <ScrollToTop />
      <Toast />
      <Routes>
        {/* ---------- Buyer ---------- */}
        <Route path="/" element={<Home />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:id" element={<ProductDetails />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/wishlist" element={<Wishlist />} />
        <Route path="/profile" element={<Profile key={getToken()} />} />
        <Route path="/addresses" element={<Profile key={getToken()} />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/order-success" element={<OrderSuccess />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:orderNumber" element={<OrderTracking />} />
        <Route path="/login" element={<Login />} />
        <Route path="/verify" element={<VerifyOtp />} />

        {/* ---------- Seller ---------- */}
        <Route path="/sell-with-us" element={<SellerRegister />} />
        <Route path="/seller/register" element={<SellerRegister />} />
        <Route path="/seller/login" element={<SellerLogin />} />
        <Route path="/seller/dashboard" element={<RequireSeller><SellerDashboard /></RequireSeller>} />
        <Route path="/seller/products" element={<RequireSeller><SellerProducts /></RequireSeller>} />
        <Route path="/seller/shipments" element={<RequireSeller><SellerShipments /></RequireSeller>} />

        {/* ---------- Admin ---------- */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/admin/products" element={<AdminRoute><AdminProducts /></AdminRoute>} />
        <Route path="/admin/product-quality" element={<AdminRoute><AdminProductQuality /></AdminRoute>} />
        <Route path="/admin/sellers" element={<AdminRoute><AdminSellers /></AdminRoute>} />
        <Route path="/admin/shipments" element={<AdminRoute><AdminShipments /></AdminRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
