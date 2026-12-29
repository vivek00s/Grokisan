import ImageLightboxModal, { VideoThumbnail } from './ImageLightboxModal'
import { useRef, useState } from 'react'
import ReviewModal from './ReviewModal'
import { getBackendAssetUrl } from '../utils/backendUrl'

// Predefined avatar color palette for customer initials
const AVATAR_COLORS = [
  '#4a5568', '#2b6cb0', '#2c7a7b', '#2f855a', '#6b46c1',
  '#b7791f', '#c53030', '#744210', '#4c51bf', '#319795'
]

function getAvatarColor(name = '') {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  const index = Math.abs(hash) % AVATAR_COLORS.length
  return AVATAR_COLORS[index]
}

function getInitials(name = '') {
  if (!name.trim()) return 'GK'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

function formatReviewTime(review) {
  if (review.timeAgo) return review.timeAgo
  if (!review.createdAt) return 'Recently'
  try {
    const diffMs = Date.now() - new Date(review.createdAt).getTime()
    const diffDays = Math.floor(diffMs / 86400000)
    if (diffDays <= 0) return 'Today'
    if (diffDays === 1) return '1 day ago'
    if (diffDays < 7) return `${diffDays} days ago`
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} week${Math.floor(diffDays / 7) > 1 ? 's' : ''} ago`
    return new Date(review.createdAt).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    })
  } catch {
    return 'Recently'
  }
}

export default function CustomerReviews({
  product,
  reviewSummary,
  onReviewAdded,
}) {
  const [modalOpen, setModalOpen] = useState(false)
  const [mediaPreview, setMediaPreview] = useState(null)
  const scrollRef = useRef(null)

  const reviews = reviewSummary?.reviews || []
  const count = reviewSummary?.reviewCount || 0
  const avg = Number(reviewSummary?.averageRating || 0).toFixed(1)

  function scroll(dir) {
    if (scrollRef.current) {
      const amount = dir === 'left' ? -340 : 340
      scrollRef.current.scrollBy({ left: amount, behavior: 'smooth' })
    }
  }

  return (
    <section id="customer-reviews" className="fnp-reviews-container">
      <div className="fnp-reviews-header">
        <div>
          <h2 className="fnp-reviews-title">Customer Reviews</h2>
          {count > 0 ? (
            <div className="fnp-reviews-sub">
              <span className="fnp-overall-pill">
                <strong>{avg}</strong>
                <span className="fnp-pill-star">★</span>
              </span>
              <span className="fnp-overall-text">
                Based on <strong>{count}</strong> customer rating{count > 1 ? 's' : ''}
              </span>
            </div>
          ) : (
            <p className="fnp-reviews-sub-empty">No reviews yet for this product. Be the first to share your experience!</p>
          )}
        </div>

        <div className="fnp-reviews-header-actions">
          <button
            type="button"
            className="btn btn-outline-fnp"
            onClick={() => setModalOpen(true)}
          >
            ★ Write a Review
          </button>
        </div>
      </div>

      {reviews.length > 0 ? (
        <div className="fnp-carousel-wrap">
          <button
            type="button"
            className="fnp-nav-arrow left"
            onClick={() => scroll('left')}
            aria-label="Scroll reviews left"
          >
            ‹
          </button>

          <div className="fnp-reviews-track" ref={scrollRef}>
            {reviews.map((r, index) => {
              const attachments = reviewSummary?.mediaByReview?.[r.id] || []
              const stars = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)))
              const initials = getInitials(r.userName)
              const color = getAvatarColor(r.userName)
              return (
                <div className="fnp-review-card" key={r.id || `review-${index}`}>
                  <div className="fnp-card-user-row">
                    <div className="fnp-avatar-circle" style={{ backgroundColor: color }}>
                      {initials}
                    </div>
                    <div className="fnp-user-meta">
                      <div className="fnp-user-name">{r.userName}</div>
                      <div className="fnp-review-date">{formatReviewTime(r)}</div>
                    </div>
                  </div>

                  <div className="fnp-stars-row" aria-label={`${stars} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <span
                        key={`s-${s}`}
                        className={`fnp-star ${s <= stars ? 'filled' : 'empty'}`}
                      >
                        ★
                      </span>
                    ))}
                  </div>

                  {r.title && <div className="fnp-review-headline">{r.title}</div>}

                  <p className="fnp-review-comment">{r.comment}</p>

                  {attachments.length > 0 && (
                    <div className="review-media-strip" role="group" aria-label="Review attachments">
                      {attachments.map((media, i) => (
                        <button type="button" key={media.url} aria-label={`Open review ${media.type.startsWith('video/') ? 'video' : 'photo'} ${i + 1}`}
                          onClick={() => setMediaPreview({ attachments, initialImage: media.url, productName: `Review by ${r.userName}` })}>
                          {media.type.startsWith('video/') ? <VideoThumbnail src={getBackendAssetUrl(media.url)} />
                            : <img src={getBackendAssetUrl(media.url)} alt="" loading="lazy" />}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="fnp-card-tags">
                    {r.verifiedPurchase !== false && (
                      <span className="fnp-tag-pill verified">
                        <span className="fnp-check">✓</span> Verified Buyer
                      </span>
                    )}
                    {r.city && (
                      <span className="fnp-tag-pill city">
                        City: {r.city}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <button
            type="button"
            className="fnp-nav-arrow right"
            onClick={() => scroll('right')}
            aria-label="Scroll reviews right"
          >
            ›
          </button>
        </div>
      ) : (
        <div className="fnp-reviews-empty-state">
          <div className="fnp-empty-star">⭐</div>
          <p>Have you used this product? We would love to hear your thoughts!</p>
          <button
            type="button"
            className="btn btn-success"
            style={{ marginTop: 12 }}
            onClick={() => setModalOpen(true)}
          >
            Write the First Review
          </button>
        </div>
      )}

      {mediaPreview && <ImageLightboxModal {...mediaPreview} onClose={() => setMediaPreview(null)} />}

      {modalOpen && (
        <ReviewModal
          product={product}
          onClose={() => setModalOpen(false)}
          onReviewSubmitted={(newSummary) => {
            if (onReviewAdded) onReviewAdded(newSummary)
          }}
        />
      )}
    </section>
  )
}
