import { useEffect, useState } from 'react'
import { getBackendAssetUrl } from '../utils/backendUrl'

/**
 * Robust product image renderer.
 * If the image URL is missing, invalid, or fails to load over HTTP,
 * renders an elegant agrarian SVG placeholder rather than a blank/broken box.
 */
export default function ProductImage({
  src,
  alt = 'Product',
  className = '',
  style = {},
  fallbackText = 'GrowKisan',
  onImageLoad,
  onImageError,
}) {
  const [failed, setFailed] = useState(false)

  const hasSrc = Boolean(src && String(src).trim().length > 0 && String(src) !== 'null')

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!hasSrc || failed) {
    return (
      <div
        className={`prod-img-placeholder ${className}`}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #eef7f0 0%, #e2efe6 100%)',
          color: '#2e8b57',
          borderRadius: 'inherit',
          width: '100%',
          height: '100%',
          minHeight: 46,
          userSelect: 'none',
          padding: 8,
          boxSizing: 'border-box',
          ...style,
        }}
        title="No image available"
      >
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ opacity: 0.85 }}
        >
          <path d="M12 2a10 10 0 0 1 10 10c0 5.523-4.477 10-10 10S2 17.523 2 12" />
          <path d="M7 16c.5-2 2-3.5 4-4 2.5-.5 5-2 5-5 0 0-2.5 0-5 2-1.5 1.5-2 3.5-4 7z" />
          <path d="M12 12c-1 2-2 3-4 4" />
        </svg>
        <span
          style={{
            fontSize: '10px',
            fontWeight: 700,
            letterSpacing: '0.04em',
            marginTop: 4,
            opacity: 0.75,
            textTransform: 'uppercase',
            textAlign: 'center',
            lineHeight: 1.1,
          }}
        >
          {fallbackText}
        </span>
      </div>
    )
  }

  return (
    <img
      src={getBackendAssetUrl(src)}
      alt={alt}
      className={className}
      style={{ objectFit: 'cover', width: '100%', height: '100%', ...style }}
      onLoad={onImageLoad}
      onError={() => {
        setFailed(true)
        onImageError?.()
      }}
      loading="lazy"
    />
  )
}
