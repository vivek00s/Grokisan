import { NavLink, useNavigate } from 'react-router-dom'
import Logo from './Logo'
import { ShieldCheckIcon } from './Icons'
import { getAdmin, clearAdmin } from '../utils/adminAuth'
import './AdminLayout.css'

// Admin shell: dark-blue top bar (GROWKISAN ADMIN) + left sidebar + content.
export default function AdminLayout({ children }) {
  const navigate = useNavigate()
  const admin = getAdmin()?.admin

  function handleLogout() {
    clearAdmin()
    navigate('/admin/login', { replace: true })
  }

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-topbar-brand">
          <span className="login-logo-circle" style={{ width: 32, height: 32 }}><Logo size={20} /></span>
          GROWKISAN ADMIN
        </div>
        <div className="admin-topbar-right">
          <span>{admin?.name || admin?.username || 'Admin'}</span>
          <button className="btn-admin-logout" onClick={handleLogout}>Logout</button>
        </div>
      </header>

      <div className="admin-body">
        <aside className="admin-sidebar">
          <NavLink to="/admin" end className={({ isActive }) => 'admin-nav' + (isActive ? ' active' : '')}>
            Dashboard
          </NavLink>
          <NavLink to="/admin/products" className={({ isActive }) => 'admin-nav' + (isActive ? ' active' : '')}>
            Products
          </NavLink>
          <NavLink to="/admin/sellers" className={({ isActive }) => 'admin-nav' + (isActive ? ' active' : '')}>
            Sellers
          </NavLink>
          <NavLink to="/admin/shipments" className={({ isActive }) => 'admin-nav' + (isActive ? ' active' : '')}>
            Shipments
          </NavLink>
          <NavLink to="/admin/product-quality" className={({ isActive }) => 'admin-nav' + (isActive ? ' active' : '')}>
            <ShieldCheckIcon size={17} />
            <span>Quality Product Assurance</span>
          </NavLink>
          <a className="admin-nav" href="/" target="_blank" rel="noreferrer">
            View Store ↗
          </a>
        </aside>

        <main className="admin-content">
          <div className="admin-page-content">{children}</div>
          <footer className="admin-footer">
            <span>© {new Date().getFullYear()} GrowKisan Admin</span>
            <span>Seller &amp; product management portal</span>
          </footer>
        </main>
      </div>
    </div>
  )
}
