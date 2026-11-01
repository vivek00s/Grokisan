// Seller registration API (feature-scoped, reusing the shared axios client).
import api from '../../../services/api'

export async function registerSeller(payload) {
  const res = await api.post('/seller/register', payload)
  return res.data // { id, status, message }
}

// Upload one verification document (PDF/JPG/PNG, max 500 KB). Returns { status, url, message }.
export async function uploadSellerDocument(file) {
  const fd = new FormData()
  fd.append('document', file)
  const res = await api.post('/seller/upload-document', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return res.data
}
