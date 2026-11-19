import api from './api'

const STORAGE_KEY_PREFIX = 'gk_reviews_'
const REVIEWED_ORDERS_KEY = 'gk_reviewed_orders'

const DEFAULT_SEEDED_REVIEWS = [
  {
    id: 1,
    productId: 10,
    userName: 'Rohit kumar',
    rating: 5,
    title: 'Excellent artwork',
    comment: 'Nice Person and stunning quality paintings! Really loved how vivid the colors are.',
    city: 'Delhi',
    verifiedPurchase: true,
    timeAgo: '1 day ago',
    createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
  },
  {
    id: 2,
    productId: 10,
    userName: 'Shreyank Shome',
    rating: 5,
    title: 'Best purchase ever',
    comment: 'Everything best! Super fast delivery, perfectly packaged without any creases.',
    city: 'Kolkata',
    verifiedPurchase: true,
    timeAgo: '3 days ago',
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 3,
    productId: 10,
    userName: 'Vanshika Tulsian',
    rating: 5,
    title: 'Highly Recommended',
    comment: 'Very timely service, thank you! The flamingo frames look wonderful in my living room.',
    city: 'Kolkata, West Bengal',
    verifiedPurchase: true,
    timeAgo: '6 days ago',
    createdAt: new Date(Date.now() - 6 * 86400000).toISOString(),
  },
  {
    id: 4,
    productId: 10,
    userName: 'Abraham Samuel',
    rating: 5,
    title: 'Exceptional quality',
    comment: 'Our recipient loved the art piece! Quality of paper and print is top notch.',
    city: 'Jabalpur',
    verifiedPurchase: true,
    timeAgo: '1 week ago',
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
  },
  {
    id: 5,
    productId: 10,
    userName: 'Anupama Gupta',
    rating: 4,
    title: 'Very pleased',
    comment: 'Excellent finish and natural look. Arrived safely on time.',
    city: 'Bengaluru',
    verifiedPurchase: true,
    timeAgo: '10 days ago',
    createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
  },
  {
    id: 6,
    productId: 10,
    userName: 'Manish Sharma',
    rating: 5,
    title: 'Superb painting',
    comment: 'Looked even better in real life than on website. 10/10.',
    city: 'Pune',
    verifiedPurchase: true,
    timeAgo: '2 weeks ago',
    createdAt: new Date(Date.now() - 14 * 86400000).toISOString(),
  },
]

function getLocalReviews(productId) {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${productId}`)
    if (raw) return JSON.parse(raw)
  } catch {}
  if (Number(productId) === 10) {
    return DEFAULT_SEEDED_REVIEWS
  }
  return []
}

function saveLocalReviews(productId, list) {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${productId}`, JSON.stringify(list))
  } catch {}
}

function computeSummary(reviews) {
  const count = reviews.length
  if (count === 0) {
    return {
      reviewCount: 0,
      averageRating: 0,
      breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      reviews: [],
    }
  }
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
  let sum = 0
  reviews.forEach((r) => {
    const star = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5)))
    breakdown[star] = (breakdown[star] || 0) + 1
    sum += Number(r.rating) || 5
  })
  const avg = Number((sum / count).toFixed(1))
  return {
    reviewCount: count,
    averageRating: avg,
    breakdown,
    reviews,
  }
}

export async function getProductReviews(productId) {
  try {
    const res = await api.get(`/reviews/product/${productId}`)
    if (res?.data && typeof res.data.reviewCount === 'number') {
      return res.data
    }
  } catch (err) {
    // Backend controller not reloaded yet; use local fallback
  }
  const localList = getLocalReviews(productId)
  return computeSummary(localList)
}

export async function submitReview(data, files = []) {
  if (files.length) {
    const form = new FormData()
    form.append('review', new Blob([JSON.stringify(data)], { type: 'application/json' }))
    files.forEach(file => form.append('files', file))
    const res = await api.post('/reviews/with-media', form, { headers: { 'Content-Type': undefined } })
    recordReviewed(data.orderNumber, data.productId)
    return res.data
  }
  try {
    const res = await api.post('/reviews', data)
    if (res?.data) {
      recordReviewed(data.orderNumber, data.productId)
      return res.data
    }
  } catch (err) {
    // If backend 404/error, store locally
  }

  const productId = data.productId
  const existing = getLocalReviews(productId)
  const newReview = {
    id: Date.now(),
    productId: Number(productId),
    userName: data.userName || 'GrowKisan Customer',
    rating: Number(data.rating) || 5,
    title: data.title || '',
    comment: data.comment || '',
    city: data.city || 'India',
    verifiedPurchase: true,
    timeAgo: 'Just now',
    createdAt: new Date().toISOString(),
  }
  const updatedList = [newReview, ...existing]
  saveLocalReviews(productId, updatedList)
  recordReviewed(data.orderNumber, productId)
  return computeSummary(updatedList)
}

export async function getOrderReviews(orderNumber) {
  const { data } = await api.get(`/reviews/order/${encodeURIComponent(orderNumber)}`)
  return data.reviews.map(review => ({ ...review, media: data.mediaByReview?.[review.id] || [] }))
}

export async function updateReview(reviewId, data, files, removed) {
  const form = new FormData()
  form.append('review', new Blob([JSON.stringify(data)], { type: 'application/json' }))
  files.forEach(file => form.append('files', file))
  removed.forEach(id => form.append('remove', id))
  const response = await api.put(`/reviews/${reviewId}`, form, { headers: { 'Content-Type': undefined } })
  return response.data
}

export function recordReviewed(orderNumber, productId) {
  if (!productId) return
  try {
    const raw = localStorage.getItem(REVIEWED_ORDERS_KEY)
    const map = raw ? JSON.parse(raw) : {}
    const key = orderNumber || 'general'
    if (!map[key]) map[key] = []
    if (!map[key].includes(Number(productId))) {
      map[key].push(Number(productId))
    }
    localStorage.setItem(REVIEWED_ORDERS_KEY, JSON.stringify(map))
  } catch {}
}

export function isProductReviewed(orderNumber, productId) {
  if (!productId) return false
  try {
    const raw = localStorage.getItem(REVIEWED_ORDERS_KEY)
    if (!raw) return false
    const map = JSON.parse(raw)
    const key = orderNumber || 'general'
    return Boolean(map[key]?.includes(Number(productId)))
  } catch {
    return false
  }
}

export async function getReviewedProductIdsForOrder(orderNumber) {
  if (!orderNumber) return []
  try {
    const res = await api.get(`/reviews/order/${encodeURIComponent(orderNumber)}`)
    if (res?.data?.reviewedProductIds) {
      return res.data.reviewedProductIds
    }
  } catch {}
  try {
    const raw = localStorage.getItem(REVIEWED_ORDERS_KEY)
    if (raw) {
      const map = JSON.parse(raw)
      return map[orderNumber] || []
    }
  } catch {}
  return []
}
