import api from './api'

// Product API calls. Falls back gracefully; pages handle empty data.
export async function getProducts() {
  const res = await api.get('/products')
  return res.data
}

export async function getProduct(id) {
  const res = await api.get(`/products/${id}`)
  return res.data
}

let productMapCache = null
let productMapPromise = null

/**
 * Returns a cached mapping of { [productId]: imageUrl }.
 * Used to ensure item thumbnails render reliably on orders & tracking pages
 * even for historical orders or legacy responses.
 */
export async function getProductImageMap() {
  if (productMapCache) return productMapCache
  if (!productMapPromise) {
    productMapPromise = getProducts()
      .then((products) => {
        const map = {}
        if (Array.isArray(products)) {
          products.forEach((p) => {
            if (p?.id) map[p.id] = p.imageUrl || ''
          })
        }
        productMapCache = map
        return map
      })
      .catch(() => ({}))
      .finally(() => {
        productMapPromise = null
      })
  }
  return productMapPromise
}
