import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ProductImage from './ProductImage'
import { getProducts } from '../services/productService'
import { addToCart } from '../utils/cart'
import { isWishlisted, toggleWishlist, shareProduct } from '../utils/wishlist'
import { showToast } from './Toast'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

// Compute relevance score between current product and candidate product
function calculateMatchScore(current, candidate) {
  if (!current || !candidate || current.id === candidate.id) return -1
  let score = 0

  // Same category: +50 pts
  if (current.category && candidate.category &&
      current.category.trim().toLowerCase() === candidate.category.trim().toLowerCase()) {
    score += 50
  }

  // Same subcategory: +30 pts
  if (current.subcategory && candidate.subcategory &&
      current.subcategory.trim().toLowerCase() === candidate.subcategory.trim().toLowerCase()) {
    score += 30
  }

  // Same brand: +25 pts
  if (current.brand && candidate.brand &&
      current.brand.trim().toLowerCase() === candidate.brand.trim().toLowerCase()) {
    score += 25
  }

  // Common keywords in title/name: +15 pts per match
  const curWords = (current.name || '').toLowerCase().split(/\s+/).filter(w => w.length > 2)
  const candWords = (candidate.name || '').toLowerCase().split(/\s+/).filter(w => w.length > 2)
  curWords.forEach(w => {
    if (candWords.includes(w)) score += 15
  })

  // Popular products with high ratings get bonus
  if (candidate.rating && Number(candidate.rating) >= 4) {
    score += 10
  }

  return score
}

export default function SimilarProducts({ currentProduct }) {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [addedMap, setAddedMap] = useState({})
  const [, setWishlistTick] = useState(0)

  useEffect(() => {
    const onWishlist = () => setWishlistTick((t) => t + 1)
    window.addEventListener('wishlist-updated', onWishlist)
    return () => window.removeEventListener('wishlist-updated', onWishlist)
  }, [])
  const scrollRef = useRef(null)

  useEffect(() => {
    if (!currentProduct?.id) return
    let cancelled = false
    setLoading(true)

    getProducts()
      .then((all) => {
        if (cancelled) return
        if (!Array.isArray(all)) {
          setProducts([])
          return
        }

        // Filter out current product and inactive products
        const candidates = all.filter(
          (p) => p && p.id !== currentProduct.id && (p.approvalStatus ? p.approvalStatus.toUpperCase() === 'APPROVED' : true)
        )

        // Rank by similarity score
        candidates.sort((a, b) => {
          const scoreA = calculateMatchScore(currentProduct, a)
          const scoreB = calculateMatchScore(currentProduct, b)
          if (scoreA !== scoreB) return scoreB - scoreA
          // fallback to rating or id
          const ratingA = Number(a.rating || 0)
          const ratingB = Number(b.rating || 0)
          return ratingB - ratingA
        })

        // Pick top recommendations (up to 8)
        setProducts(candidates.slice(0, 8))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [currentProduct?.id, currentProduct?.category, currentProduct?.brand])

  function scroll(direction) {
    if (scrollRef.current) {
      const offset = direction === 'left' ? -360 : 360
      scrollRef.current.scrollBy({ left: offset, behavior: 'smooth' })
    }
  }

  function handleQuickAdd(e, product) {
    e.preventDefault()
    e.stopPropagation()
    addToCart(product, 1)

    // Trigger instant global cart update
    window.dispatchEvent(new Event('cart-updated'))

    setAddedMap((prev) => ({ ...prev, [product.id]: true }))
    setTimeout(() => {
      setAddedMap((prev) => ({ ...prev, [product.id]: false }))
    }, 1800)
  }

  function toggleWishlist(e, productId) {
    e.preventDefault()
    e.stopPropagation()
    const updated = wishlist.includes(productId)
      ? wishlist.filter((id) => id !== productId)
      : [...wishlist, productId]
    setWishlist(updated)
    try {
      localStorage.setItem('gk_wishlist', JSON.stringify(updated))
    } catch {}
  }

  if (loading || products.length === 0) return null

  return (
    <section className="similar-products-section" aria-label="Similar Products">
      <div className="similar-products-header">
        <div>
          <div className="similar-eyebrow">Recommendations For You</div>
          <h2 className="similar-title">Similar Products You May Like</h2>
          <p className="similar-subtitle">
            Handpicked agricultural products based on what other farmers and buyers frequently explore
          </p>
        </div>

        <div className="similar-header-actions">
          <Link to="/products" className="similar-view-all" onClick={() => window.scrollTo(0, 0)}>
            See All Products →
          </Link>
        </div>
      </div>

      <div className="similar-carousel-wrapper">
        {products.length > 3 && (
          <button
            type="button"
            className="similar-nav-arrow left"
            onClick={() => scroll('left')}
            aria-label="Scroll left"
          >
            ‹
          </button>
        )}

        <div className="similar-track" ref={scrollRef}>
          {products.map((p) => {
            const sellPrice = p.effectivePrice ?? p.price
            const originalPrice = p.price
            const discount = Number(p.discountPercent || 0)
            const hasDiscount = discount > 0 || (p.offerActive && p.offerPrice)
            const rating = Number(p.rating || 0).toFixed(1)
            const reviews = Number(p.reviewCount || 0)
            const isAdded = Boolean(addedMap[p.id])
            const isFavorite = isWishlisted(p.id)

            return (
              <div className="similar-card" key={`similar-${p.id}`}>
                <div className="similar-card-thumb-wrap">
                  <Link
                    to={`/products/${p.id}`}
                    className="similar-card-thumb-link"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    title={p.name}
                  >
                    <ProductImage
                      src={p.imageUrl}
                      alt={p.name}
                      fallbackText={p.name}
                    />
                  </Link>

                  {/* Discount / Offer Badge */}
                  {hasDiscount && (
                    <span className="similar-discount-badge">
                      {p.offerLabel || `${discount}% OFF`}
                    </span>
                  )}

                  {/* Wishlist Heart Button */}
                  <button
                    type="button"
                    className={`similar-wishlist-btn ${isFavorite ? 'active' : ''}`}
                    onClick={(e) => toggleWishlist(e, p.id)}
                    aria-label={isFavorite ? 'Remove from wishlist' : 'Add to wishlist'}
                    title={isFavorite ? 'Saved to wishlist' : 'Save to wishlist'}
                  >
                    {isFavorite ? '♥' : '♡'}
                  </button>
                </div>

                <div className="similar-card-content">
                  {/* Category / Brand tag */}
                  <div className="similar-card-brand">
                    {p.brand ? `By ${p.brand}` : p.category || 'GrowKisan'}
                  </div>

                  {/* Product Title */}
                  <h3 className="similar-card-name">
                    <Link
                      to={`/products/${p.id}`}
                      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                      title={p.name}
                    >
                      {p.name}
                    </Link>
                  </h3>

                  {/* Flipkart-Style Rating Badge */}
                  <div className="similar-card-rating-row">
                    {reviews > 0 || Number(rating) > 0 ? (
                      <span className="similar-rating-badge">
                        <span>{rating}</span>
                        <span className="similar-rating-star">★</span>
                      </span>
                    ) : (
                      <span className="similar-rating-badge new">
                        <span>New</span>
                      </span>
                    )}
                    {reviews > 0 && (
                      <span className="similar-rating-count">
                        ({reviews.toLocaleString('en-IN')})
                      </span>
                    )}
                    <span className="similar-stock-tag">
                      {p.stockQuantity > 0 ? '✓ In Stock' : 'Out of Stock'}
                    </span>
                  </div>

                  {/* Pricing row with MRP strikethrough & Savings */}
                  <div className="similar-price-row">
                    <span className="similar-sell-price">{money(sellPrice)}</span>
                    {hasDiscount && originalPrice && (
                      <span className="similar-mrp-price">{money(originalPrice)}</span>
                    )}
                  </div>

                  {/* Quick Add To Cart Button */}
                  <div className="similar-card-action">
                    <button
                      type="button"
                      className={`btn-similar-add ${isAdded ? 'added' : ''}`}
                      onClick={(e) => handleQuickAdd(e, p)}
                      disabled={p.stockQuantity <= 0}
                      title="Add 1 to cart"
                    >
                      {isAdded ? (
                        <>
                          <span className="add-check">✓</span>
                          <span>Added to Cart</span>
                        </>
                      ) : (
                        <>
                          <span className="add-plus">+</span>
                          <span>Add to Cart</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {products.length > 3 && (
          <button
            type="button"
            className="similar-nav-arrow right"
            onClick={() => scroll('right')}
            aria-label="Scroll right"
          >
            ›
          </button>
        )}
      </div>
    </section>
  )
}
