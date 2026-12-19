import api from './api'
import { getSellerToken } from '../utils/sellerAuth'
import { getAdminToken } from '../utils/adminAuth'

const PINCODE_KEY = 'kisanfarm_delivery_pincode'
const PIN_REGEX = /^[1-9][0-9]{5}$/

export function isValidPincode(pin) {
  return PIN_REGEX.test(String(pin || '').trim())
}

export function getSavedPincode() {
  try {
    const val = localStorage.getItem(PINCODE_KEY) || ''
    return isValidPincode(val) ? val : ''
  } catch {
    return ''
  }
}

export function savePincode(pin) {
  const cleaned = String(pin || '').trim()
  if (!isValidPincode(cleaned)) return
  try {
    localStorage.setItem(PINCODE_KEY, cleaned)
  } catch {
    // ignore storage errors in private browsing
  }
}

export async function checkPincodeServiceability({ pincode, productId, subtotal, weightKg, cod = true }) {
  const params = { pincode: String(pincode || '').trim(), cod }
  if (productId != null) params.productId = productId
  if (subtotal != null) params.subtotal = subtotal
  if (weightKg != null) params.weightKg = weightKg
  const { data } = await api.get('/delivery/serviceability', { params })
  return data
}

export async function checkCartServiceability({ pincode, items, subtotal, cod = true }) {
  const payload = {
    pincode: String(pincode || '').trim(),
    items: (items || []).map((i) => ({ productId: i.productId, quantity: i.quantity || 1 })),
    subtotal,
    cod,
  }
  const { data } = await api.post('/delivery/check-cart', payload)
  return data
}

// ---- Seller fulfillment APIs ----
function sellerHeaders() {
  return { headers: { 'X-Seller-Token': getSellerToken() || '' } }
}

export async function listSellerShipments() {
  const { data } = await api.get('/seller/shipments', sellerHeaders())
  return data
}

export async function sellerShipmentAction(packageNumber, action, body = null) {
  const { data } = await api.post(
    `/seller/shipments/${encodeURIComponent(packageNumber)}/${action}`,
    body,
    sellerHeaders()
  )
  return data
}

// ---- Admin fulfillment APIs ----
function adminHeaders() {
  return { headers: { 'X-Admin-Token': getAdminToken() || '' } }
}

export async function listAdminShipments() {
  const { data } = await api.get('/admin/shipments', adminHeaders())
  return data
}

export async function adminShipmentAction(packageNumber, action, body = null) {
  const { data } = await api.post(
    `/admin/shipments/${encodeURIComponent(packageNumber)}/${action}`,
    body,
    adminHeaders()
  )
  return data
}

export async function adminRegisterSellerPickup(sellerId) {
  const { data } = await api.post(`/admin/sellers/${sellerId}/register-pickup`, null, adminHeaders())
  return data
}
