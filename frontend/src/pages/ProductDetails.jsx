import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Layout from '../components/Layout'
import PincodeChecker from '../components/PincodeChecker'
import ProductImage from '../components/ProductImage'
import CustomerReviews from '../components/CustomerReviews'
import ImageLightboxModal from '../components/ImageLightboxModal'
import SimilarProducts from '../components/SimilarProducts'
import { CartOutlineIcon, LightningCartIcon, CheckIcon } from '../components/Icons'
import { getProduct } from '../services/productService'
import { getProductReviews } from '../services/reviewService'
import { addToCart } from '../utils/cart'
import { isWishlisted, toggleWishlist, shareProduct } from '../utils/wishlist'
import { showToast } from '../components/Toast'
import { findDummyProduct } from '../data/dummyProducts'
import FarmerVideoPlayer from '../components/FarmerVideoPlayer'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

export default function ProductDetails() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [product, setProduct] = useState(null)
  const [qty, setQty] = useState(1)
  const [notFound, setNotFound] = useState(false)
  const [added, setAdded] = useState(false)
  const [selectedImage, setSelectedImage] = useState('')
  const [reviewSummary, setReviewSummary] = useState(null)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [wishlisted, setWishlisted] = useState(false)
  const [showVideoMain, setShowVideoMain] = useState(false)

  useEffect(() => {
    if (!product?.id) return
    setWishlisted(isWishlisted(product.id))
    const update = () => setWishlisted(isWishlisted(product.id))
    window.addEventListener('wishlist-updated', update)
    return () => window.removeEventListener('wishlist-updated', update)
  }, [product?.id])

  function handleWishlistClick(e) {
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

  async function handleShareClick(e) {
    e.preventDefault()
    e.stopPropagation()
    if (!product?.id) return
    const res = await shareProduct(product)
    if (res.shared) {
      showToast(res.method === 'clipboard' ? 'Link copied to clipboard! 📋' : 'Product shared!', 'success')
    }
  }

  useEffect(() => {
    getProduct(id)
      .then((data) => {
        if (!data || (data.approvalStatus && String(data.approvalStatus).toUpperCase() !== 'APPROVED')) {
          const dummy = findDummyProduct(id)
          if (dummy) {
            setProduct(dummy)
            setNotFound(false)
          } else {
            setNotFound(true)
          }
        } else {
          // Hardcoded enrichment for painting product (id 10) as requested
          let enriched = { ...data }
          if (String(id) === '10' || data.name?.toLowerCase().includes('painting')) {
            const paintingImages = [
              '/uploads/product-images/10536803a41f41db93646fc14a1358ac.jpg',
              '/uploads/product-images/7703c3383c8e4978ac68d0fd49563164.jpg',
              '/uploads/product-images/01fd715b43a441cba7566d1c2f3027e3.jpg',
              '/uploads/product-images/81789654ba0e4c4c8408f58996823c6c.jpg'
            ]
            enriched = {
              ...enriched,
              images: (enriched.images && (Array.isArray(enriched.images) ? enriched.images.length > 1 : String(enriched.images).length > 25)) ? enriched.images : paintingImages,
              imageList: (enriched.imageList && enriched.imageList.length > 1) ? enriched.imageList : paintingImages,
            }
          }
          setProduct(enriched)
          setNotFound(false)
        }
      })
      .catch(() => {
        const dummy = findDummyProduct(id)
        if (dummy) {
          setProduct(dummy)
          setNotFound(false)
        } else {
          setNotFound(true)
        }
      })
  }, [id])

  useEffect(() => {
    if (!id) return
    let cancelled = false
    getProductReviews(id)
      .then((res) => {
        if (!cancelled && res) setReviewSummary(res)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [id])

  const images = useMemo(() => {
    if (!product) return []
    const list = []
    if (Array.isArray(product.imageList) && product.imageList.length > 0) {
      list.push(...product.imageList)
    } else if (Array.isArray(product.images) && product.images.length > 0) {
      list.push(...product.images)
    } else if (typeof product.images === 'string' && product.images.trim()) {
      try {
        const parsed = JSON.parse(product.images)
        if (Array.isArray(parsed)) list.push(...parsed)
      } catch {
        list.push(...product.images.split(',').map((s) => s.trim()).filter(Boolean))
      }
    }
    if (product.imageUrl && !list.includes(product.imageUrl)) {
      list.unshift(product.imageUrl)
    }
    return list.filter(Boolean)
  }, [product])

  useEffect(() => {
    if (images.length > 0) {
      setSelectedImage(images[0])
    } else if (product?.imageUrl) {
      setSelectedImage(product.imageUrl)
    }
  }, [images, product?.imageUrl])

  if (notFound) {
    return (
      <Layout>
        <div className="shop-empty">
          <p style={{ marginBottom: 14 }}>Product not found or unavailable.</p>
          <button className="btn btn-primary" onClick={() => navigate('/products')}>
            Back to Products
          </button>
        </div>
      </Layout>
    )
  }

  if (!product) {
    return (
      <Layout>
        <p className="shop-empty">Loading product details…</p>
      </Layout>
    )
  }

  const maxQty = Math.max(1, product.stockQuantity || 1)
  const outOfStock = !product.inStock
  const sell = product.effectivePrice ?? product.price
  const hasOffer = product.offerActive && product.offerPrice
  const disc = Number(product.discountPercent || 0)

  function handleAdd() {
    addToCart(product, qty)
    setAdded(true)
    setTimeout(() => setAdded(false), 2000)
  }

  function handleBuyNow() {
    addToCart(product, qty)
    navigate('/cart')
  }

  function scrollToReviews(e) {
    if (e) e.preventDefault()
    const el = document.getElementById('customer-reviews')
    if (el) {
      const headerOffset = 110
      const elementPosition = el.getBoundingClientRect().top
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset
      window.scrollTo({
        top: Math.max(0, offsetPosition),
        behavior: 'smooth'
      })
    }
  }

  const videoUrl = product.videoUrl?.trim()
  const instructions = product.usageInstructions?.trim()
  const precautions = product.precautions?.trim()
  const hasGuideText = Boolean(instructions || precautions)
  const guideTitle = videoUrl && hasGuideText ? 'Usage Guide & Video Demonstration'
    : videoUrl ? 'Video Demonstration' : 'Usage Guide'

  const currentAvgRating = Number(reviewSummary?.averageRating || product.rating || 0).toFixed(1)
  const currentReviewCount = Number(reviewSummary?.reviewCount || product.reviewCount || 0)

  return (
    <Layout>
      <h1 className="page-title">Product Details</h1>

      <div className="pd-grid">
        <div className="pd-gallery-section">
          {(images.length > 1 || (images.length > 0 && product.videoUrl)) && (
            <div className="pd-thumbnails-vertical" role="tablist" aria-label="Product image thumbnails">
              {images.map((imgUrl, index) => {
                const isActive = !showVideoMain && imgUrl === selectedImage
                return (
                  <button
                    type="button"
                    key={`thumb-${index}`}
                    className={`pd-thumb-btn ${isActive ? 'active' : ''}`}
                    onClick={() => { setShowVideoMain(false); setSelectedImage(imgUrl); }}
                    onMouseEnter={() => { setShowVideoMain(false); setSelectedImage(imgUrl); }}
                    aria-label={`View image ${index + 1}`}
                  >
                    <ProductImage
                      src={imgUrl}
                      alt={`${product.name} ${index + 1}`}
                      fallbackText={`${index + 1}`}
                    />
                  </button>
                )
              })}

              {/* Video thumbnail placed LAST so the first picture is always first */}
              {product.videoUrl && (
                <button
                  type="button"
                  className={`pd-thumb-btn pd-thumb-video-btn ${showVideoMain ? 'active' : ''}`}
                  onClick={() => setShowVideoMain(true)}
                  onMouseEnter={() => setShowVideoMain(true)}
                  title="Watch Demonstration Video"
                  aria-label="Watch Demonstration Video"
                >
                  <div className="pd-thumb-video-inner">
                    <div className="pd-thumb-video-icon">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="6 4 20 12 6 20 6 4" />
                      </svg>
                    </div>
                    <span className="pd-thumb-video-label">VIDEO</span>
                  </div>
                </button>
              )}
            </div>
          )}

          <div
            className="pd-image"
            onClick={() => !showVideoMain && setLightboxOpen(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setLightboxOpen(true) }}
            title="Click to view full screen preview"
          >
            <div className="pd-floating-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={`pd-floating-btn pd-wishlist-btn ${wishlisted ? 'active' : ''}`}
                onClick={handleWishlistClick}
                title={wishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
                aria-label={wishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill={wishlisted ? '#e11d48' : 'none'} stroke={wishlisted ? '#e11d48' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
              </button>
              <button
                type="button"
                className="pd-floating-btn pd-share-btn"
                onClick={handleShareClick}
                title="Share this product"
                aria-label="Share this product"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </div>

            <div className="pd-image-inner">
              {showVideoMain && product.videoUrl ? (
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }} onClick={(e) => e.stopPropagation()}>
                  <FarmerVideoPlayer
                    videoUrl={product.videoUrl}
                    title={product.name}
                    autoPlay={true}
                    className="main-view-player"
                  />
                </div>
              ) : (
                <ProductImage
                  src={selectedImage || product.imageUrl}
                  alt={product.name}
                  fallbackText="GrowKisan Product"
                />
              )}
            </div>
            {!showVideoMain && (
              <div className="pd-zoom-hint" aria-hidden="true" title="Zoom image">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  <line x1="11" y1="8" x2="11" y2="14" />
                  <line x1="8" y1="11" x2="14" y2="11" />
                </svg>
              </div>
            )}
            {hasOffer && <span className="pd-offer-flag">{product.offerLabel}</span>}
          </div>
        </div>

        <div className="pd-info">
          <h2 className="pd-name">{product.name}</h2>
          
          <div className="pd-meta">
            {product.brand && <span>Brand: {product.brand}</span>}
            {product.category && <span>Category: {product.category}</span>}
            <span className={outOfStock ? 'pd-oos' : 'pd-instock'}>
              {outOfStock ? 'Out of Stock' : `In Stock (${product.stockQuantity})`}
            </span>
          </div>

          {/* Flipkart-style rating pill directly below brand metadata */}
          <div className="pd-rating-flipkart-row">
            {currentReviewCount > 0 ? (
              <a
                href="#customer-reviews"
                className="flipkart-rating-pill-link"
                onClick={scrollToReviews}
                title="View customer ratings and reviews"
              >
                <span className="flipkart-rating-badge">
                  <span>{currentAvgRating}</span>
                  <span className="flipkart-star-icon">★</span>
                </span>
                <span className="flipkart-rating-divider">|</span>
                <span className="flipkart-rating-count-text">
                  {currentReviewCount.toLocaleString('en-IN')} Ratings &amp; Reviews
                </span>
              </a>
            ) : (
              <a
                href="#customer-reviews"
                className="flipkart-no-rating-link"
                onClick={scrollToReviews}
                title="Be the first to rate"
              >
                <span className="flipkart-rating-badge muted">
                  <span>0.0</span>
                  <span className="flipkart-star-icon">★</span>
                </span>
                <span className="flipkart-rating-divider">|</span>
                <span className="flipkart-no-rating-text">No ratings yet • Rate this product</span>
              </a>
            )}
          </div>

          <div className="pd-price-row">
            <span className="pd-price">{money(sell)}</span>
            {(hasOffer || disc > 0) && <span className="mrp">{money(product.price)}</span>}
            {hasOffer && <span className="badge badge-offer">{product.offerLabel}</span>}
            {!hasOffer && disc > 0 && <span className="badge badge-off">{disc}% OFF</span>}
          </div>

          <PincodeChecker productId={product.id} />

          {product.description && (
            <>
              <h4 className="pd-section">Description</h4>
              <p className="pd-desc">{product.description}</p>
            </>
          )}

          {product.specifications && (
            <>
              <h4 className="pd-section">Specifications</h4>
              <p className="pd-desc">{product.specifications}</p>
            </>
          )}

          <h4 className="pd-section" style={{ marginTop: 20 }}>Quantity</h4>
          <div className="pd-actions">
            <div className="qty-control">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                disabled={outOfStock || qty <= 1}
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span>{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                disabled={outOfStock || qty >= maxQty}
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>

            <button
              type="button"
              className="btn btn-pd-cart"
              onClick={handleAdd}
              disabled={outOfStock}
              title="Add to your cart"
            >
              {added ? (
                <>
                  <CheckIcon size={18} />
                  <span>ADDED ✓</span>
                </>
              ) : (
                <>
                  <CartOutlineIcon size={18} />
                  <span>ADD TO CART</span>
                </>
              )}
            </button>

            <button
              type="button"
              className="btn btn-pd-buy"
              onClick={handleBuyNow}
              disabled={outOfStock}
              title="Buy now with instant checkout"
            >
              <LightningCartIcon size={18} />
              <span>BUY NOW</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Farmer Usage Guide & Video Demonstration */}
      {(videoUrl || hasGuideText) && (
        <section className="pd-farmer-guide-card" id="farmer-usage-guide">
          <div className="pd-farmer-guide-head">
            <div className="pd-guide-title-box">
              <div className="pd-guide-icon-badge">🌾</div>
              <h3 className="pd-farmer-guide-heading">{guideTitle}</h3>
            </div>
          </div>

          <div className={`pd-guide-grid ${!videoUrl || !hasGuideText ? 'no-video' : ''}`}>
            {videoUrl && (
              <div className="pd-guide-col-video">
                <FarmerVideoPlayer videoUrl={videoUrl} title={`${product.name} - Demonstration`} compact />
              </div>
            )}
            {hasGuideText && (
              <div className="pd-guide-col-usage">
                {/* How to Use Instructions */}
                {instructions && (
                  <div className="pd-guide-usage-body">
                    <div className="pd-guide-subtitle">📋 How to Use</div>
                    <p className="pd-guide-text">
                      {instructions}
                    </p>
                  </div>
                )}

                {/* Safety & Precautions */}
                {precautions && (
                  <div className="pd-guide-precaution-strip">
                    <span className="pd-precaution-icon">⚠️</span>
                    <div>
                      <strong className="pd-precaution-label">Safety Note: </strong>
                      <span className="pd-precaution-desc">{precautions}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Customer Reviews Section matching FNP reference */}
      <CustomerReviews
        product={product}
        reviewSummary={reviewSummary}
        onReviewAdded={(newSummary) => {
          setReviewSummary(newSummary)
          if (newSummary?.averageRating) {
            setProduct((prev) => ({
              ...prev,
              rating: newSummary.averageRating,
              reviewCount: newSummary.reviewCount,
            }))
          }
        }}
      />

      {/* Similar & Recommended Products Carousel */}
      <SimilarProducts currentProduct={product} />
      {lightboxOpen && (
        <ImageLightboxModal
          images={images.length > 0 ? images : [product.imageUrl].filter(Boolean)}
          initialImage={selectedImage || product.imageUrl}
          productName={product.name}
          onClose={() => setLightboxOpen(false)}
          onSelectImage={(newImg) => setSelectedImage(newImg)}
        />
      )}
    </Layout>
  )
}