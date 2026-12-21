import { NavLink, useNavigate } from 'react-router-dom'
import Logo from './Logo'
import { getSeller, clearSeller } from '../utils/sellerAuth'
import '../pages/seller/dashboard/style.css'

// Seller shell: green top bar + left sidebar + content. Separate from the admin
// shell so seller and admin UIs stay independent.
export default function SellerLayout({ children }) {
  const navigate = useNavigate()
  const seller = getSeller()

  function logout() {
    clearSeller()
    navigate('/seller/login', { replace: true })
  }

  return (
    <div className="seller-shell">
      <header className="seller-topbar">
        <div className="seller-topbar-brand">
          <span className="login-logo-circle" style={{ width: 32, height: 32 }}><Logo size={20} /></span>
          GROWKISAN SELLER
        </div>
        <div className="seller-topbar-right">
          <span>{seller?.businessName || seller?.ownerName || seller?.email || 'Seller'}</span>
          <button className="btn-seller-logout" onClick={logout}>Logout</button>
        </div>
      </header>

      <div className="seller-body">
        <aside className="seller-sidebar">
          <NavLink to="/seller/dashboard" end className={({ isActive }) => 'seller-nav' + (isActive ? ' active' : '')}>Dashboard</NavLink>
          <NavLink to="/seller/products" className={({ isActive }) => 'seller-nav' + (isActive ? ' active' : '')}>My Products</NavLink>
          <NavLink to="/seller/shipments" className={({ isActive }) => 'seller-nav' + (isActive ? ' active' : '')}>Orders &amp; Shipments</NavLink>
          <a className="seller-nav" href="/" target="_blank" rel="noreferrer">View Store ↗</a>
        </aside>
        <main className="seller-content">{children}</main>
      </div>
    </div>
  )
}
