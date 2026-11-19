import api from './api'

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
