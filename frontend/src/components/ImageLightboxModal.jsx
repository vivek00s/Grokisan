import { useEffect, useState } from 'react'
import ProductImage from './ProductImage'
import { getBackendAssetUrl } from '../utils/backendUrl'

export function VideoThumbnail({ src }) {
  return (
    <span className="gallery-video-thumb" aria-hidden="true">
      <video src={getBackendAssetUrl(src)} muted playsInline preload="metadata" tabIndex={-1} />
      <span className="gallery-play-icon">&#9654;</span>
    </span>
  )
}

export default function ImageLightboxModal({
  images = [],
  attachments,
  initialImage = '',
  productName = '',
  onClose,
  onSelectImage,
}) {
  const urls = attachments ? attachments.map(item => item.url) : images
  const isVideo = index => attachments?.[index]?.type.startsWith('video/')
  const [activeImage, setActiveImage] = useState(initialImage || urls[0] || '')

  useEffect(() => {
    if (initialImage) setActiveImage(initialImage)
  }, [initialImage])

  // Lock body scroll when modal is open
  useEffect(() => {
    const origOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = origOverflow
    }
  }, [])

  // Keyboard navigation: Escape to close, Left/Right arrow keys to switch
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onClose()
      } else if (e.target.tagName === 'VIDEO') {
        return
      } else if (e.key === 'ArrowLeft') {
        navigateImage(-1)
      } else if (e.key === 'ArrowRight') {
        navigateImage(1)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeImage, images, attachments])

  function selectImage(url) {
    setActiveImage(url)
    if (onSelectImage) onSelectImage(url)
  }

  function navigateImage(direction) {
    if (urls.length <= 1) return
    const currentIndex = urls.indexOf(activeImage)
    const nextIndex = (currentIndex + direction + urls.length) % urls.length
    selectImage(urls[nextIndex])
  }

  const currentIndex = urls.indexOf(activeImage)

  return (
    <div
      className="fnp-lightbox-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={attachments ? "Review media gallery" : "Image preview gallery"}
    >
      <div className="fnp-lightbox-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="fnp-lightbox-close"
          onClick={onClose}
          aria-label="Close preview"
          title="Close (Esc)"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <div className="fnp-lightbox-body">
          {/* Main Large Image View with Prev / Next Navigation */}
          <div className="fnp-lightbox-main-view">
            {urls.length > 1 && (
              <button
                type="button"
                className="fnp-lightbox-arrow prev"
                onClick={() => navigateImage(-1)}
                aria-label="Previous item"
                title="Previous (Left Arrow)"
              >
                ‹
              </button>
            )}

            <div className="fnp-lightbox-img-holder">
              {isVideo(currentIndex) ? (
                <video key={activeImage} className="gallery-video-player" src={getBackendAssetUrl(activeImage)} controls playsInline autoPlay
                  aria-label={`${productName} video ${currentIndex + 1}`} />
              ) : (
                <ProductImage src={activeImage} alt={`${productName} view ${currentIndex + 1}`} fallbackText={productName} />
              )}
            </div>

            {urls.length > 1 && (
              <button
                type="button"
                className="fnp-lightbox-arrow next"
                onClick={() => navigateImage(1)}
                aria-label="Next item"
                title="Next (Right Arrow)"
              >
                ›
              </button>
            )}
          </div>

          {/* Right-side Thumbnails Grid (matching FNP) */}
          {urls.length > 1 && (
            <div className="fnp-lightbox-sidebar">
              <div className="fnp-lightbox-thumb-grid">
                {urls.map((imgUrl, idx) => {
                  const isActive = imgUrl === activeImage
                  return (
                    <button
                      type="button"
                      key={`lightbox-thumb-${idx}`}
                      className={`fnp-lightbox-thumb-btn ${isActive ? 'active' : ''}`}
                      onClick={() => selectImage(imgUrl)}
                      onMouseEnter={attachments ? undefined : () => selectImage(imgUrl)}
                      aria-label={`View ${isVideo(idx) ? 'video' : 'photo'} ${idx + 1}`}
                    >
                      {isVideo(idx) ? <VideoThumbnail src={imgUrl} /> : <ProductImage
                        src={imgUrl}
                        alt={`${productName} thumbnail ${idx + 1}`}
                        fallbackText={`${idx + 1}`}
                      />}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
