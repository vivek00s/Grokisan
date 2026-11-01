import api from './api'
import { getAdminToken } from '../utils/adminAuth'

// Admin login with username + password.
export async function adminLogin(username, password) {
  const res = await api.post('/admin/login', { username, password })
  return res.data // { token, admin }
}

function adminHeaders() {
  return { headers: { 'X-Admin-Token': getAdminToken() || '' } }
}

// Product management (admin-only; backend checks X-Admin-Token).
export async function listProducts() {
  const res = await api.get('/products')
  return res.data
}

// Admin product list: ALL products (admin + every seller) with seller name.
export async function listAllProductsAdmin() {
  const res = await api.get('/products/admin-list', adminHeaders())
  return res.data
}

export async function reviewSellerProduct(id, approvalStatus, rejectionReason) {
  const res = await api.patch(`/products/${id}/approval`, { approvalStatus, rejectionReason }, adminHeaders())
  return res.data
}

export async function createProduct(product) {
  const res = await api.post('/products', product, adminHeaders())
  return res.data
}

export async function updateProduct(id, product) {
  const res = await api.put(`/products/${id}`, product, adminHeaders())
  return res.data
}

export async function deleteProduct(id) {
  const res = await api.delete(`/products/${id}`, adminHeaders())
  return res.data
}

export async function setStock(id, stockQuantity) {
  const res = await api.patch(`/products/${id}/stock`, { stockQuantity }, adminHeaders())
  return res.data
}

export async function setOffer(id, offer) {
  // offer = { offerActive, offerLabel, offerPrice }
  const res = await api.patch(`/products/${id}/offer`, offer, adminHeaders())
  return res.data
}

// ---- Seller management (admin-only; backend checks X-Admin-Token) ----
export async function listSellers(status) {
  const res = await api.get('/admin/sellers', { ...adminHeaders(), params: { status } })
  return res.data
}

export async function sellerCounts() {
  const res = await api.get('/admin/sellers/counts', adminHeaders())
  return res.data // { PENDING, ACTIVE, DEACTIVATED, REJECTED }
}

export async function getSellerDetail(id) {
  const res = await api.get(`/admin/sellers/${id}`, adminHeaders())
  return res.data
}

export async function approveSeller(id) {
  const res = await api.post(`/admin/sellers/${id}/approve`, null, adminHeaders())
  return res.data
}

export async function rejectSeller(id, reason) {
  const res = await api.post(`/admin/sellers/${id}/reject`, { reason }, adminHeaders())
  return res.data
}

export async function deactivateSeller(id, reason) {
  const res = await api.post(`/admin/sellers/${id}/deactivate`, { reason }, adminHeaders())
  return res.data
}

export async function reactivateSeller(id) {
  const res = await api.post(`/admin/sellers/${id}/reactivate`, null, adminHeaders())
  return res.data
}

export async function updateSellerDetails(id, details) {
  const res = await api.put(`/admin/sellers/${id}`, details, adminHeaders())
  return res.data
}
