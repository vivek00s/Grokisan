import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductImage from '../components/ProductImage'
import { getWishlist, removeFromWishlist, shareProduct } from '../utils/wishlist'
import { addToCart } from '../utils/cart'
import { showToast } from '../components/Toast'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

export default function Wishlist() {
  const [items, setItems] = useState(getWishlist())

  useEffect(() => {
    const update = () => setItems(getWishlist())
    window.addEventListener('wishlist-updated', update)
    return () => window.removeEventListener('wishlist-updated', update)
  }, [])

  function handleRemove(productId, name) {
    removeFromWishlist(productId)
    showToast(`Removed "${name}" from Wishlist`, 'info')
  }

  function handleAddToCart(product) {
    addToCart(product, 1)
    showToast(`Added "${product.name}" to Cart! 🛒`, 'success')
  }

  async function handleShare(product) {
    const res = await shareProduct(product)
    if (res.shared) {
      showToast(res.method === 'clipboard' ? 'Link copied to clipboard! 📋' : 'Product shared!', 'success')
    }
  }

  return (
    <Layout>
      <div className="wishlist-page">
        <div className="wishlist-header">
          <div>
            <h1 className="page-title" style={{ margin: 0 }}>My Wishlist</h1>
            <p className="wishlist-sub">
              {items.length === 0 ? 'No items saved yet' : `${items.length} saved item${items.length > 1 ? 's' : ''}`}
            </p>
          </div>
          {items.length > 0 && (
            <Link to="/products" className="btn btn-ghost">
              Continue Shopping
            </Link>
          )}
        </div>

        {items.length === 0 ? (
          <div className="shop-empty">
            <div style={{ fontSize: 48, marginBottom: 16 }}>♡</div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--navy)', marginBottom: 8 }}>
              Your wishlist is empty
            </h2>
            <p style={{ color: 'var(--muted)', marginBottom: 20, maxWidth: 420, margin: '0 auto 20px' }}>
              Explore our wide range of seeds, crop protection, fertilizers, and farm tools. Save items you like by clicking the heart icon!
            </p>
            <Link to="/products" className="btn btn-success">
              Explore Products
            </Link>
          </div>
        ) : (
          <div className="wishlist-grid">
            {items.map((p) => {
              const sellPrice = p.offerActive && Number(p.offerPrice) > 0 ? Number(p.offerPrice) : p.price
              const hasDiscount = Number(p.discountPercent || 0) > 0 || (p.offerActive && Number(p.offerPrice) > 0)
              const outOfStock = p.stockQuantity != null && p.stockQuantity <= 0

              return (
                <div className="wishlist-card" key={`wishlist-${p.id}`}>
                  <div className="wishlist-card-thumb-wrap">
                    <Link to={`/products/${p.id}`} className="wishlist-thumb-link">
                      <ProductImage src={p.imageUrl} alt={p.name} fallbackText="Item" />
                    </Link>
                    <div className="wishlist-floating-actions">
                      <button
                        type="button"
                        className="wishlist-action-btn share-btn"
                        onClick={() => handleShare(p)}
                        title="Share this product"
                        aria-label="Share"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="22" y1="2" x2="11" y2="13" />
                          <polygon points="22 2 15 22 11 13 2 9 22 2" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="wishlist-action-btn remove-btn"
                        onClick={() => handleRemove(p.id, p.name)}
                        title="Remove from wishlist"
                        aria-label="Remove"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  <div className="wishlist-card-body">
                    <div className="wishlist-card-brand">{p.brand ? `By ${p.brand}` : p.category || 'GrowKisan'}</div>
                    <Link to={`/products/${p.id}`} className="wishlist-card-title" title={p.name}>
                      {p.name}
                    </Link>

                    <div className="wishlist-price-row">
                      <span className="wishlist-price">{money(sellPrice)}</span>
                      {hasDiscount && <span className="wishlist-mrp">{money(p.price)}</span>}
                    </div>

                    <div className="wishlist-card-actions">
                      <button
                        type="button"
                        className="btn btn-success btn-wishlist-cart"
                        onClick={() => handleAddToCart(p)}
                        disabled={outOfStock}
                      >
                        {outOfStock ? 'Out of Stock' : 'Add to Cart 🛒'}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Layout>
  )
}
