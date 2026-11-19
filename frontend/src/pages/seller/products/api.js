import api from '../../../services/api'
import { getSellerToken } from '../../../utils/sellerAuth'

function h() { return { headers: { 'X-Seller-Token': getSellerToken() || '' } } }

export async function listSellerProducts() {
  const res = await api.get('/seller/products', h())
  return res.data
}

export async function addSellerProduct(product) {
  const res = await api.post('/seller/products', product, h())
  return res.data
}

export async function updateSellerProduct(id, product) {
  const res = await api.put(`/seller/products/${id}`, product, h())
  return res.data
}

export async function deleteSellerProduct(id) {
  const res = await api.delete(`/seller/products/${id}`, h())
  return res.data
}

export async function uploadProductImage(file) {
  const fd = new FormData()
  fd.append('image', file)
  const res = await api.post('/seller/products/upload-image', fd, {
    headers: {
      ...h().headers,
      'Content-Type': undefined,
    },
  })
  return res.data
}

export async function uploadProductVideo(file) {
  const fd = new FormData()
  fd.append('video', file)
  const res = await api.post('/seller/products/upload-video', fd, {
    headers: {
      ...h().headers,
      'Content-Type': undefined,
    },
  })
  return res.data
}
