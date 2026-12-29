import { useEffect, useState } from 'react'
import ProductImage from './ProductImage'
import { getBackendAssetUrl } from '../utils/backendUrl'
import { submitReview, updateReview } from '../services/reviewService'
import { sendOtp, verifyOtp } from '../services/authService'
import { clearAuth, getToken, getUser, saveAuth } from '../utils/auth'

const STAR_LABELS = {
  1: 'Very Bad',
  2: 'Bad',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
}

function isVideoFile(file) {
  return file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name)
}

function ReviewAttachment({ file, url, isVideo, label, disabled, onRemove }) {
  const [previewUrl, setPreviewUrl] = useState('')
  useEffect(() => {
    if (!file) return
    const localUrl = URL.createObjectURL(file)
    setPreviewUrl(localUrl)
    return () => URL.revokeObjectURL(localUrl)
  }, [file])

  const src = url || previewUrl
  return (
    <div className="review-attachment-row">
      {src && (isVideo
        ? <video src={getBackendAssetUrl(src)} controls playsInline width="150" preload="metadata" aria-label={label} />
        : <img src={getBackendAssetUrl(src)} width="72" alt={label} />)}
      <button type="button" className="review-remove" aria-label={`Remove ${label}`}
        disabled={disabled} onClick={onRemove}>
        Remove
      </button>
    </div>
  )
}

export default function ReviewModal({
  product,
  orderNumber = null,
  review = null,
  onClose,
  onReviewSubmitted,
}) {
  const [user] = useState(getUser)
  const [rating, setRating] = useState(review?.rating ?? 5)
  const [hoverRating, setHoverRating] = useState(0)
  const [userName, setUserName] = useState(review?.userName ?? user?.name ?? '')
  const [city, setCity] = useState(review?.city || '')
  const [title, setTitle] = useState(review?.title || '')
  const [comment, setComment] = useState(review?.comment || '')
  const [removed, setRemoved] = useState([])
  const retained = (review?.media || []).filter(item => !removed.includes(item.id))
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState('')
  const [success, setSuccess] = useState(false)

  if (!product) return null

  const activeStar = hoverRating || rating

  function addFiles(event) {
    const selected = Array.from(event.target.files)
    event.target.value = ''
    if (retained.length + files.length + selected.length > 4) {
      setError('A review can include up to four attachments.')
      return
    }
    for (const file of selected) {
      const limit = isVideoFile(file) ? 64 : 8
      if (!file.size || file.size > limit * 1024 * 1024) {
        setError(`${file.name} is ${file.size ? (file.size / 1024 / 1024).toFixed(1) + ' MB' : 'empty'}. Choose a non-empty file up to ${limit} MB.`)
        return
      }
    }
    setFiles(previous => [...previous, ...selected])
    setError('')
  }

  async function requestCode() {
    setLoading(true)
    setError('')
    try {
      await sendOtp(user.mobile)
      setOtp('')
      setOtpSent(true)
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not send the sign-in code. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!comment.trim()) {
      setError('Please write a few words about your experience.')
      return
    }

    if (needsLogin && !otpSent) return
    setLoading(true)
    let submittedToken = getToken()
    try {
      if (needsLogin) {
        try {
          const auth = await verifyOtp(user.mobile, otp)
          saveAuth(auth)
          submittedToken = auth.token
          setNeedsLogin(false)
          setOtpSent(false)
          setOtp('')
        } catch (err) {
          setError(err?.response?.data?.message || 'Could not verify the code. Try again.')
          return
        }
      }
      const payload = {
        productId: product.id,
        orderNumber,
        userMobile: user?.mobile || null,
        userName: userName.trim() || 'GrowKisan Customer',
        rating,
        title: title.trim(),
        comment: comment.trim(),
        city: city.trim() || 'India',
      }
      const summary = review ? await updateReview(review.id, payload, files, removed) : await submitReview(payload, files)
      setSuccess(true)
      if (onReviewSubmitted) {
        onReviewSubmitted(summary)
      }
      setTimeout(() => {
        onClose()
      }, 1400)
    } catch (err) {
      const expired = Boolean(review && err?.response?.status === 401)
      if (expired && getToken() === submittedToken) clearAuth()
      setNeedsLogin(expired)
      setError(err?.response?.data?.message || err?.message || 'Could not submit review. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="review-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="review-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="review-modal-head">
          <h3>{review ? 'Edit Review' : 'Rate & Review Product'}</h3>
          <button type="button" className="review-modal-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {success ? (
          <div className="review-modal-success">
            <div className="review-success-icon">✓</div>
            <h4>Thank You for Your Feedback!</h4>
            <p>Your review has been successfully submitted and helps other buyers.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="review-modal-form">
            <div className="review-modal-product-row">
              <div className="review-modal-product-thumb">
                <ProductImage src={product.imageUrl || product.image} alt={product.name} fallbackText="Item" />
              </div>
              <div className="review-modal-product-info">
                <div className="review-modal-product-name">{product.name}</div>
                {product.brand && <div className="review-modal-product-brand">Brand: {product.brand}</div>}
                {orderNumber && <div className="review-modal-order-tag">Order #{orderNumber}</div>}
              </div>
            </div>

            <div className="review-star-select-box">
              <label className="review-label">Your Overall Rating *</label>
              <div className="review-stars-interactive" onMouseLeave={() => setHoverRating(0)}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    type="button"
                    key={`star-${star}`}
                    className={`star-btn ${star <= activeStar ? 'active' : ''}`}
                    onMouseEnter={() => setHoverRating(star)}
                    onClick={() => setRating(star)}
                    aria-label={`${star} star`}
                  >
                    ★
                  </button>
                ))}
                <span className="star-rating-label">{STAR_LABELS[activeStar]}</span>
              </div>
            </div>

            <div className="review-form-row">
              <div className="review-form-group">
                <label className="review-label">Your Name</label>
                <input
                  type="text"
                  placeholder="e.g. Rohit Kumar"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  maxLength={60}
                />
              </div>
              <div className="review-form-group">
                <label className="review-label">Your City / Location</label>
                <input
                  type="text"
                  placeholder="e.g. Delhi, Pune"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  maxLength={50}
                />
              </div>
            </div>

            <div className="review-form-group">
              <label className="review-label">Headline / Title (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Excellent artwork, highly recommend!"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={100}
              />
            </div>

            <div className="review-form-group">
              <label className="review-label">Your Review *</label>
              <textarea
                rows={4}
                placeholder="What did you like or dislike? How was the product quality and packaging?"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                required
              />
            </div>

            {orderNumber && (
              <label className="review-form-group">
                <span className="review-label">Add photos and videos (optional)</span>
                <small>Choose up to four files. JPG, PNG or WebP photos up to 8 MB each. MP4 or WebM videos up to 64 MB each.</small>
                <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  disabled={loading} onChange={addFiles} />
              </label>
            )}
            {retained.map((item, i) => (
              <ReviewAttachment key={item.id} url={item.url} isVideo={item.type.startsWith('video/')}
                label={`Saved attachment ${i + 1}`} disabled={loading}
                onRemove={() => setRemoved(previous => [...previous, item.id])} />
            ))}
            {files.map((file, index) => (
              <ReviewAttachment key={`${file.name}-${index}`} file={file}
                isVideo={isVideoFile(file)}
                label={file.name} disabled={loading}
                onRemove={() => setFiles(previous => previous.filter((_, i) => i !== index))} />
            ))}
            {error && <p className="review-form-error" role="alert">{error}</p>}
            {needsLogin && (
              <div className="review-inline-login">
                {otpSent && (
                  <label className="review-form-group">
                    <span className="review-label">Enter the 6-digit code sent to the number ending in {user.mobile.slice(-4)}</span>
                    <input autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
                      maxLength={6} required value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, ''))} />
                  </label>
                )}
                <button className="review-signin-link" type="button" onClick={requestCode} disabled={loading}>
                  {otpSent ? 'Resend code' : 'Click here to sign in'}
                </button>
              </div>
            )}

            <div className="review-modal-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>
                Cancel
              </button>
              <button type="submit" className="btn btn-success" disabled={loading || (needsLogin && (!otpSent || otp.length !== 6))}>
                {loading ? 'Submitting…' : needsLogin ? 'Verify and save changes' : review ? 'Save Changes' : 'Submit Review'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
