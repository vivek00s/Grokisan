const backendBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')

export function getBackendAssetUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return url
  return `${backendBaseUrl}${url}`
}

export default backendBaseUrl
