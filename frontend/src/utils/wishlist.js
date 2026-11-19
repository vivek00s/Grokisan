// Centralized Wishlist & Share utilities

export function getWishlist() {
  try {
    const raw = localStorage.getItem('gk_wishlist')
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function isWishlisted(productId) {
  if (!productId) return false
  const list = getWishlist()
  return list.some((item) => {
    if (typeof item === 'object' && item !== null) {
      return item.id === productId
    }
    return item === productId
  })
}

export function toggleWishlist(product) {
  if (!product || !product.id) return { wishlisted: false, list: [] }
  const list = getWishlist()
  const exists = list.some((item) => (typeof item === 'object' && item !== null ? item.id === product.id : item === product.id))
  
  let updated
  if (exists) {
    updated = list.filter((item) => (typeof item === 'object' && item !== null ? item.id !== product.id : item !== product.id))
  } else {
    const snapshot = {
      id: product.id,
      name: product.name,
      price: product.price,
      offerPrice: product.offerPrice,
      offerActive: product.offerActive,
      discountPercent: product.discountPercent,
      imageUrl: product.imageUrl,
      category: product.category,
      brand: product.brand,
      stockQuantity: product.stockQuantity,
      rating: product.rating,
      reviewCount: product.reviewCount,
    }
    updated = [...list, snapshot]
  }

  try {
    localStorage.setItem('gk_wishlist', JSON.stringify(updated))
  } catch {}

  window.dispatchEvent(new CustomEvent('wishlist-updated', { detail: { list: updated } }))
  return { wishlisted: !exists, list: updated }
}

export function removeFromWishlist(productId) {
  if (!productId) return []
  const list = getWishlist()
  const updated = list.filter((item) => (typeof item === 'object' && item !== null ? item.id !== productId : item !== productId))
  try {
    localStorage.setItem('gk_wishlist', JSON.stringify(updated))
  } catch {}
  window.dispatchEvent(new CustomEvent('wishlist-updated', { detail: { list: updated } }))
  return updated
}

export async function shareProduct(product) {
  if (!product || !product.id) return { shared: false, method: 'none' }
  const url = `${window.location.origin}/products/${product.id}`
  const title = product.name || 'GrowKisan Product'
  const text = `Check out ${title} on GrowKisan - Smart Agriculture Marketplace`

  if (navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return { shared: true, method: 'native' }
    } catch (e) {
      if (e.name === 'AbortError') return { shared: false, method: 'cancelled' }
    }
  }

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const input = document.createElement('input')
      input.value = url
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
    }
    return { shared: true, method: 'clipboard' }
  } catch {
    return { shared: false, method: 'error' }
  }
}
