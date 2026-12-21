import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Logo from './Logo'
import { getUser, clearAuth } from '../utils/auth'
import { cartCount as readCartCount } from '../utils/cart'
import { getWishlist } from '../utils/wishlist'

// Shared storefront header with a bilingual offer strip, search, cart, and Amazon/Flipkart-style My Profile dropdown.
export default function Header({ search = '', onSearch }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(getUser())
  const [cartCount, setCartCount] = useState(readCartCount())
  const [wishlistCount, setWishlistCount] = useState(() => getWishlist().length)
  const [language, setLanguage] = useState('en')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const dropdownRef = useRef(null)

  // Keep the header in sync with login/logout and cart changes anywhere.
  useEffect(() => {
    const update = () => {
      setUser(getUser())
      setCartCount(readCartCount())
      setWishlistCount(getWishlist().length)
    }
    window.addEventListener('auth-changed', update)
    window.addEventListener('cart-updated', update)
    window.addEventListener('wishlist-updated', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('auth-changed', update)
      window.removeEventListener('cart-updated', update)
      window.removeEventListener('wishlist-updated', update)
      window.removeEventListener('storage', update)
    }
  }, [])

  // Close dropdown on click outside or escape key
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setDropdownOpen(false)
      }
    }
    if (dropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [dropdownOpen])

  function handleLogoutClick() {
    setDropdownOpen(false)
    setShowLogoutConfirm(true)
  }

  function confirmLogout() {
    setShowLogoutConfirm(false)
    clearAuth()
    navigate('/')
  }

  function handleSearch(event) {
    event.preventDefault()
    navigate('/products', { state: { search } })
  }

  // Initials for avatar
  const displayName = user?.name?.trim() || ''
  const displayGreeting = displayName ? displayName.split(' ')[0] : 'My Profile'
  const userInitial = displayName ? displayName[0].toUpperCase() : 'U'

  return (
    <>
      <div className="topbar">
        <div className="topbar-inner">
          <div className="promo-marquee" aria-label={language === 'en' ? 'Store offers' : 'स्टोर ऑफ़र'}>
            <div className="promo-marquee-track" key={language}>
              <span>{language === 'en'
                ? 'Extra savings on online payments • Great offers on farm essentials • Grow more, spend less'
                : 'ऑनलाइन भुगतान पर अतिरिक्त बचत • खेती के ज़रूरी सामान पर शानदार ऑफ़र • बेहतर उपज, बेहतर बचत'}</span>
              <span aria-hidden="true">{language === 'en'
                ? 'Extra savings on online payments • Great offers on farm essentials • Grow more, spend less'
                : 'ऑनलाइन भुगतान पर अतिरिक्त बचत • खेती के ज़रूरी सामान पर शानदार ऑफ़र • बेहतर उपज, बेहतर बचत'}</span>
            </div>
          </div>
          <nav className="topbar-links">
            <label className="language-picker">
              <span className="sr-only">Select language</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Select language">
                <option value="en">EN</option>
                <option value="hi">हिंदी</option>
              </select>
            </label>
            <Link to="/seller/register" className="topbar-sell-pill">Sell with us</Link>
          </nav>
        </div>
      </div>

      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="brand" aria-label="GrowKisan home">
            <span className="brand-logo"><Logo size={48} /></span>
            <span className="brand-text">
              <span className="brand-name">GROWKISAN</span>
              <span className="brand-tagline">Grow &bull; Protect &bull; Harvest</span>
            </span>
          </Link>

          <form className="search" onSubmit={handleSearch}>
            <input
              type="text"
              placeholder="Search for products, crops, brands..."
              aria-label="Search"
              value={search}
              onChange={(e) => onSearch && onSearch(e.target.value)}
            />
            <button type="submit" aria-label="Search">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="2" />
                <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </form>

          <div className="header-actions">
            {/* Orders Link */}
            <Link to="/orders" className="header-action" aria-label="My Orders">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M21 8.5 12 4 3 8.5v7L12 20l9-4.5v-7Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <path d="m3 8.5 9 4.5 9-4.5M12 13v7" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              </svg>
              <span>Orders</span>
            </Link>

            {/* Wishlist Link */}
            <Link to="/wishlist" className="header-action" aria-label={`Wishlist, ${wishlistCount} items`}>
              <span className="header-action-icon cart-icon" aria-hidden="true">
                <svg width="25" height="25" viewBox="0 0 24 24" fill={wishlistCount > 0 ? '#e11d48' : 'none'} stroke={wishlistCount > 0 ? '#e11d48' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                {wishlistCount > 0 && <span className="cart-count">{wishlistCount}</span>}
              </span>
              <span>Wishlist</span>
            </Link>

            {/* Cart Link */}
            <Link to="/cart" className="header-action header-cart-link" aria-label={`Cart, ${cartCount} items`}>
              <span className="header-action-icon cart-icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                  <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 1.9-1.4L22 8H7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="10" cy="20" r="1.5" fill="currentColor" />
                  <circle cx="18" cy="20" r="1.5" fill="currentColor" />
                </svg>
                {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
              </span>
              <span className="cart-label">Cart</span>
            </Link>

            {/* Profile Dropdown (Amazon & Flipkart style) */}
            <div className="profile-dropdown-container" ref={dropdownRef}>
              <button
                type="button"
                className={`profile-trigger-btn ${dropdownOpen ? 'open' : ''}`}
                onClick={() => setDropdownOpen((prev) => !prev)}
                aria-expanded={dropdownOpen}
                aria-haspopup="true"
                aria-label="My Account and Profile Menu"
              >
                <span className="profile-avatar-circle">
                  {user ? (
                    displayName ? userInitial : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="7" r="4" />
                        <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
                      </svg>
                    )
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="7" r="4" />
                      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
                    </svg>
                  )}
                </span>
                <span className="profile-name-text">
                  {user ? displayGreeting : 'Login'}
                </span>
                <svg
                  className={`profile-chevron ${dropdownOpen ? 'rotated' : ''}`}
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {dropdownOpen && (
                <div className="profile-dropdown-menu">
                  {user ? (
                    <>
                      {/* User Header Card */}
                      <div className="dropdown-user-header">
                        <div className="dropdown-avatar-large">
                          {userInitial}
                        </div>
                        <div className="dropdown-user-info">
                          <div className="dropdown-user-name">
                            {user.name || 'GrowKisan Customer'}
                          </div>
                          <div className="dropdown-user-mobile">
                            +91 {user.mobile || ''}
                          </div>
                          {user.email && (
                            <div className="dropdown-user-email">
                              {user.email}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="dropdown-divider" />

                      {/* Dropdown Options */}
                      <div className="dropdown-menu-list">
                        <Link
                          to="/profile"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <circle cx="12" cy="7" r="4" />
                            <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
                          </svg>
                          <span>My Profile</span>
                        </Link>

                        <Link
                          to="/orders"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M21 8.5 12 4 3 8.5v7L12 20l9-4.5v-7Z" strokeLinejoin="round" />
                            <path d="m3 8.5 9 4.5 9-4.5M12 13v7" strokeLinejoin="round" />
                          </svg>
                          <span>Orders</span>
                        </Link>

                        <Link
                          to="/wishlist"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                          </svg>
                          <span className="dropdown-item-with-badge">
                            Wishlist
                            {wishlistCount > 0 && <span className="dropdown-badge">{wishlistCount}</span>}
                          </span>
                        </Link>

                        <Link
                          to="/profile?tab=addresses"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                            <circle cx="12" cy="10" r="3" />
                          </svg>
                          <span>Saved Addresses</span>
                        </Link>
                      </div>

                      <div className="dropdown-divider" />

                      {/* Logout Action */}
                      <button
                        type="button"
                        className="dropdown-item dropdown-logout-btn"
                        onClick={handleLogoutClick}
                      >
                        <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                          <polyline points="16 17 21 12 16 7" />
                          <line x1="21" y1="12" x2="9" y2="12" />
                        </svg>
                        <span>Logout</span>
                      </button>
                    </>
                  ) : (
                    <>
                      {/* Guest Sign-In Header */}
                      <div className="dropdown-guest-box">
                        <div className="dropdown-guest-title">Welcome to GrowKisan</div>
                        <p className="dropdown-guest-sub">To manage orders, wishlist &amp; saved addresses</p>
                        <Link
                          to="/login"
                          className="btn btn-success btn-block dropdown-login-btn"
                          onClick={() => setDropdownOpen(false)}
                        >
                          LOGIN / SIGN UP
                        </Link>
                      </div>

                      <div className="dropdown-divider" />

                      <div className="dropdown-menu-list">
                        <Link
                          to="/orders"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M21 8.5 12 4 3 8.5v7L12 20l9-4.5v-7Z" strokeLinejoin="round" />
                            <path d="m3 8.5 9 4.5 9-4.5M12 13v7" strokeLinejoin="round" />
                          </svg>
                          <span>Track Orders</span>
                        </Link>

                        <Link
                          to="/wishlist"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                          </svg>
                          <span>Wishlist</span>
                        </Link>

                        <Link
                          to="/seller/register"
                          className="dropdown-item"
                          onClick={() => setDropdownOpen(false)}
                        >
                          <svg className="dropdown-item-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                          </svg>
                          <span>Sell on GrowKisan</span>
                        </Link>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <div className="modal-overlay" onClick={() => setShowLogoutConfirm(false)}>
          <div className="modal-dialog logout-confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="logout-confirm-icon-box">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#d32f2f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </div>
            <h3 className="logout-confirm-title">Sign out of GrowKisan?</h3>
            <p className="logout-confirm-desc">
              Are you sure you want to log out? You can easily sign back in anytime using your mobile number.
            </p>
            <div className="logout-confirm-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowLogoutConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger-action"
                onClick={confirmLogout}
              >
                Yes, Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
