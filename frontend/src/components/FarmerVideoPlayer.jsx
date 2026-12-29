import { useState, useMemo } from 'react'
import { getBackendAssetUrl } from '../utils/backendUrl'

/**
 * Parses any video URL (YouTube standard, shorts, youtu.be, Vimeo, or direct MP4/WebM)
 * and extracts the embed details so it plays directly on our website.
 */
export function parseVideoUrl(url) {
  if (!url || typeof url !== 'string') return null
  const trimmed = url.trim()
  if (!trimmed) return null

  // 1. YouTube (standard watch, shorts, youtu.be, embed)
  const ytRegex = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/i
  const ytMatch = trimmed.match(ytRegex)
  if (ytMatch && ytMatch[1]) {
    return {
      type: 'youtube',
      id: ytMatch[1],
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0&modestbranding=1&playsinline=1&autoplay=0`,
      thumbnailUrl: `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`,
      originalUrl: trimmed,
    }
  }

  // 2. Vimeo
  const vimeoRegex = /(?:vimeo\.com\/(?:video\/)?|player\.vimeo\.com\/video\/)(\d+)/i
  const vimeoMatch = trimmed.match(vimeoRegex)
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      type: 'vimeo',
      id: vimeoMatch[1],
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?title=0&byline=0&portrait=0`,
      originalUrl: trimmed,
    }
  }

  // 3. Direct MP4 / WebM / OGG video file
  if (/\.(mp4|webm|ogg)($|\?)/i.test(trimmed) || trimmed.startsWith('/uploads/')) {
    return {
      type: 'direct',
      embedUrl: trimmed,
      originalUrl: trimmed,
    }
  }

  // 4. Fallback link
  return {
    type: 'external',
    embedUrl: trimmed,
    originalUrl: trimmed,
  }
}

export default function FarmerVideoPlayer({
  videoUrl,
  title = 'Product Demonstration & Application Guide',
  poster = '',
  className = '',
  autoPlay = false,
  compact = false,
}) {
  const [isPlaying, setIsPlaying] = useState(autoPlay)
  const parsed = useMemo(() => parseVideoUrl(videoUrl), [videoUrl])

  if (!parsed) {
    return null
  }

  return (
    <div className={`farmer-video-wrapper ${compact ? 'compact' : ''} ${className}`}>
      {compact ? (
        <div className="farmer-video-header compact">
          <div className="farmer-video-tag">
            <span className="live-pulse"></span>
            🎥 Video Demonstration
          </div>
        </div>
      ) : (
        <div className="farmer-video-header">
          <div className="farmer-video-tag">
            <span className="live-pulse"></span>
            🎥 Video Guide / किसान डेमो वीडियो
          </div>
          <span className="farmer-video-title">{title}</span>
        </div>
      )}

      <div className="farmer-video-container">
        {parsed.type === 'youtube' && (
          <iframe
            src={parsed.embedUrl + (isPlaying ? '&autoplay=1' : '')}
            title={title}
            className="farmer-video-frame"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        )}

        {parsed.type === 'vimeo' && (
          <iframe
            src={parsed.embedUrl + (isPlaying ? '&autoplay=1' : '')}
            title={title}
            className="farmer-video-frame"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        )}

        {parsed.type === 'direct' && (
          <video
            src={getBackendAssetUrl(parsed.embedUrl)}
            controls
            playsInline
            poster={poster || parsed.thumbnailUrl}
            className="farmer-video-direct"
          >
            Your browser does not support HTML5 video.
          </video>
        )}

        {parsed.type === 'external' && (
          <div className="farmer-video-external-card">
            <p>Direct preview is not available for this link format.</p>
            <a
              href={parsed.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', fontSize: 14 }}
            >
              ▶️ Watch Video Demo ↗
            </a>
          </div>
        )}
      </div>

      {!compact && (
        <div className="farmer-video-footer">
          <span className="farmer-video-hint">
            💡 <strong>Tip for farmers:</strong> Watch full screen to see exact dilution and nozzle spraying technique.
          </span>
        </div>
      )}
    </div>
  )
}
