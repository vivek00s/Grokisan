// Seller auth storage (separate from buyer and admin auth).
const KEY = 'kisanfarm_seller'

export function saveSeller(auth) {
  localStorage.setItem(KEY, JSON.stringify(auth))
  window.dispatchEvent(new Event('seller-auth-changed'))
}

export function getSellerAuth() {
  try {
    return JSON.parse(localStorage.getItem(KEY))
  } catch {
    return null
  }
}

export function getSellerToken() {
  return getSellerAuth()?.token || null
}

export function getSeller() {
  return getSellerAuth()?.seller || null
}

export function isSellerLoggedIn() {
  return !!getSellerToken()
}

export function clearSeller() {
  localStorage.removeItem(KEY)
  window.dispatchEvent(new Event('seller-auth-changed'))
}
