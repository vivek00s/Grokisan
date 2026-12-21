import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { isWishlisted, toggleWishlist, shareProduct } from '../utils/wishlist'
import { showToast } from './Toast'
import { addToCart } from '../utils/cart'
import ProductImage from './ProductImage'

function formatPrice(value) {
  return '₹' + Number(value).toLocaleString('en-IN')
}

// The price the buyer pays: offer price (if active) > discount price > MRP.
function effectivePrice(product) {
  const price = Number(product.price || 0)
  if (product.offerActive && Number(product.offerPrice) > 0) return Number(product.offerPrice)
  const disc = Number(product.discountPercent || 0)
  if (disc > 0) return Math.round((price - (price * disc) / 100) * 100) / 100
  return price
}

export default function ProductCard({ product }) {
  const [wishlisted, setWishlisted] = useState(() => isWishlisted(product.id))
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (!product?.id) return
    setWishlisted(isWishlisted(product.id))
    const update = () => setWishlisted(isWishlisted(product.id))
    window.addEventListener('wishlist-updated', update)
    return () => window.removeEventListener('wishlist-updated', update)
  }, [product?.id])

  function handleWishlist(e) {
    e.preventDefault()
    e.stopPropagation()
    if (!product?.id) return
    const { wishlisted: nowWishlisted } = toggleWishlist(product)
    setWishlisted(nowWishlisted)
    showToast(
      nowWishlisted ? `Added "${product.name}" to Wishlist! ❤️` : `Removed "${product.name}" from Wishlist`,
      nowWishlisted ? 'success' : 'info'
    )
  }

  async function handleShare(e) {
    e.preventDefault()
    e.stopPropagation()
    if (!product?.id) return
    const res = await shareProduct(product)
    if (res.shared) {
      showToast(res.method === 'clipboard' ? 'Link copied to clipboard! 📋' : 'Product shared!', 'success')
    }
  }

  const sell = effectivePrice(product)
  const hasOffer = product.offerActive && Number(product.offerPrice) > 0
  const hasDiscount = !hasOffer && Number(product.discountPercent || 0) > 0
  const showMrp = hasOffer || hasDiscount
  const outOfStock = product.stockQuantity != null && product.stockQuantity <= 0
  const badgeText = hasOffer ? product.offerLabel : product.badge

  function handleAdd(e) {
    e.preventDefault()
    e.stopPropagation()
    if (outOfStock || !product.id) return
    addToCart(product, 1)
  }

  return (
    <div
      className={`product-card ${touched ? 'is-touched' : ''}`}
      onTouchStart={() => {
        setTouched(true);
        if (window.__cardTouchTimer) clearTimeout(window.__cardTouchTimer);
        window.__cardTouchTimer = setTimeout(() => setTouched(false), 4500);
      }}
    >
      <Link to={product.id ? `/products/${product.id}` : '/products'} className="product-card-link">
        <div className="product-image">
          <ProductImage src={product.imageUrl} alt={product.name} fallbackText="GrowKisan" />
          {outOfStock && <span className="oos-overlay">Out of Stock</span>}

          {/* Card Wishlist & Share action buttons */}
          <div className="card-floating-actions" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
            <button
              type="button"
              className={`card-floating-btn card-wishlist-btn ${wishlisted ? 'active' : ''}`}
              onClick={handleWishlist}
              title={wishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
              aria-label={wishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill={wishlisted ? '#e11d48' : 'none'} stroke={wishlisted ? '#e11d48' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
            </button>
            <button
              type="button"
              className="card-floating-btn card-share-btn"
              onClick={handleShare}
              title="Share this product"
              aria-label="Share this product"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </button>
          </div>
        </div>
        <h3 className="product-name">{product.name}</h3>
        <div className="product-price-row">
          <span className="price">{formatPrice(sell)}</span>
          {showMrp && <span className="mrp">{formatPrice(product.price)}</span>}
          {badgeText && (
            <span className={'badge ' + (hasOffer ? 'badge-offer' : badgeClass(badgeText))}>{badgeText}</span>
          )}
        </div>
      </Link>
      <button
        className={'add-cart-btn' + (outOfStock ? ' disabled' : '')}
        onClick={handleAdd}
        disabled={outOfStock || !product.id}
      >
        {outOfStock ? 'Out of Stock' : 'Add to Cart'}
      </button>
    </div>
  )
}

function badgeClass(badge) {
  const b = String(badge).toUpperCase()
  if (b.includes('BEST')) return 'badge-best'
  if (b.includes('NEW')) return 'badge-new'
  if (b.includes('SAVE')) return 'badge-save'
  return 'badge-off'
}
