import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Logo from './Logo'
import { getUser, clearAuth } from '../utils/auth'
import { cartCount as readCartCount } from '../utils/cart'

// Shared storefront header with a bilingual offer strip and shopping controls.
export default function Header({ search = '', onSearch }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(getUser())
  const [cartCount, setCartCount] = useState(readCartCount())
  const [language, setLanguage] = useState('en')

  // Keep the header in sync with login/logout and cart changes anywhere.
  useEffect(() => {
    const update = () => { setUser(getUser()); setCartCount(readCartCount()) }
    window.addEventListener('auth-changed', update)
    window.addEventListener('cart-updated', update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener('auth-changed', update)
      window.removeEventListener('cart-updated', update)
      window.removeEventListener('storage', update)
    }
  }, [])

  function handleLogout() {
    clearAuth()
    navigate('/')
  }

  function handleSearch(event) {
    event.preventDefault()
    navigate('/products', { state: { search } })
  }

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
            <Link to="/cart" className="header-action" aria-label={`Cart, ${cartCount} items`}>
              <span className="header-action-icon cart-icon" aria-hidden="true">
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
                  <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 1.9-1.4L22 8H7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="10" cy="20" r="1.5" fill="currentColor" />
                  <circle cx="18" cy="20" r="1.5" fill="currentColor" />
                </svg>
                {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
              </span>
              <span>Cart</span>
            </Link>
            {user ? (
              <div className="header-action header-account">
                <Link to="/login" className="account-link" aria-label={`Account: ${user.name || user.mobile}`}>
                  <svg width="25" height="25" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="7" r="4" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M4 21v-2a8 8 0 0 1 16 0v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </Link>
                <button className="link-btn header-logout" onClick={handleLogout}>Logout</button>
              </div>
            ) : (
              <Link to="/login" className="header-action">
                <svg width="25" height="25" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="7" r="4" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M4 21v-2a8 8 0 0 1 16 0v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span>Login</span>
              </Link>
            )}
          </div>
        </div>
      </header>
    </>
  )
}
