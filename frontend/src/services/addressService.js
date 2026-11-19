import api from './api'
import { getUser } from '../utils/auth'
import { myOrders } from './orderService'

const STORAGE_PREFIX = 'kisanfarm_addresses_'

function storageKey(mobile) {
  return STORAGE_PREFIX + (mobile || 'guest')
}

/**
 * Normalizes an address object so that `isDefault` is always an explicit boolean,
 * regardless of whether the source has `isDefault`, `default`, or `is_default`.
 */
export function normalizeAddress(addr) {
  if (!addr || typeof addr !== 'object') return addr
  const isDefault = Boolean(
    addr.isDefault === true ||
    addr.isDefault === 1 ||
    addr.isDefault === 'true' ||
    addr.default === true ||
    addr.default === 1 ||
    addr.default === 'true' ||
    addr.is_default === true ||
    addr.is_default === 1 ||
    addr.is_default === 'true'
  )
  return {
    ...addr,
    isDefault,
    default: isDefault,
  }
}

export function getLocalAddresses(mobile) {
  try {
    const raw = localStorage.getItem(storageKey(mobile))
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.map(normalizeAddress) : []
  } catch {
    return []
  }
}

export function saveLocalAddresses(mobile, list) {
  try {
    const normalized = (Array.isArray(list) ? list : []).map(normalizeAddress)
    localStorage.setItem(storageKey(mobile), JSON.stringify(normalized))
    window.dispatchEvent(new Event('addresses-updated'))
  } catch (err) {
    console.error('Failed to save addresses locally', err)
  }
}

/**
 * Automatically seeds addresses from past orders if user has no saved addresses yet.
 * That way, existing customers immediately see their past delivery addresses!
 */
export async function seedAddressesFromOrdersIfEmpty(mobile) {
  if (!mobile) return []
  const existing = getLocalAddresses(mobile)
  if (existing.length > 0) return existing

  try {
    const orders = await myOrders(mobile)
    if (Array.isArray(orders) && orders.length > 0) {
      const seeded = []
      const seen = new Set()

      for (let i = 0; i < orders.length; i++) {
        const o = orders[i]
        const addr = o.address
        if (addr && addr.line1 && addr.city && addr.pincode) {
          const key = `${addr.line1}_${addr.city}_${addr.pincode}`.toLowerCase()
          if (!seen.has(key)) {
            seen.add(key)
            seeded.push({
              id: Date.now() + i,
              userMobile: mobile,
              name: addr.name || o.shipContactName || 'Customer',
              mobile: addr.mobile || o.shipContactMobile || mobile,
              line1: addr.line1,
              line2: addr.line2 || '',
              city: addr.city,
              state: addr.state || 'India',
              pincode: addr.pincode,
              addressType: seeded.length === 0 ? 'HOME' : 'FARM',
              isDefault: seeded.length === 0,
            })
          }
        }
      }

      if (seeded.length > 0) {
        saveLocalAddresses(mobile, seeded)
        return seeded
      }
    }
  } catch (e) {
    console.warn('Could not seed addresses from orders', e)
  }
  return []
}

/**
 * Fetch all addresses for a user.
 * Tries backend API first; falls back to localStorage.
 */
export async function getAddresses(mobile) {
  const m = mobile || getUser()?.mobile
  if (!m) return []

  try {
    const res = await api.get('/user/addresses', { params: { mobile: m } })
    if (Array.isArray(res.data) && res.data.length > 0) {
      let normalized = res.data.map(normalizeAddress)
      if (!normalized.some((a) => a.isDefault) && normalized.length > 0) {
        normalized[0].isDefault = true
        normalized[0].default = true
      }
      saveLocalAddresses(m, normalized)
      return normalized
    }
  } catch {
    // API endpoint not available or network error - use local fallback
  }

  // Check local storage or seed from orders
  let local = getLocalAddresses(m)
  if (local.length === 0) {
    local = await seedAddressesFromOrdersIfEmpty(m)
  }
  let normalized = (Array.isArray(local) ? local : []).map(normalizeAddress)
  if (!normalized.some((a) => a.isDefault) && normalized.length > 0) {
    normalized[0].isDefault = true
    normalized[0].default = true
  }
  return normalized
}

/**
 * Save (create or update) an address.
 */
export async function saveAddress(addr) {
  const user = getUser()
  const mobile = addr.userMobile || user?.mobile || addr.mobile
  const current = getLocalAddresses(mobile)
  const isDefault = Boolean(addr.isDefault || addr.default) || current.length === 0

  const payload = {
    ...addr,
    userMobile: mobile,
    mobile: addr.mobile || mobile,
    isDefault,
    default: isDefault,
  }

  // Try backend first
  let savedServer = null
  try {
    if (addr.id && typeof addr.id === 'number' && addr.id < 100000000000) {
      const res = await api.put(`/user/addresses/${addr.id}`, payload)
      savedServer = res.data ? normalizeAddress(res.data) : null
    } else {
      const res = await api.post('/user/addresses', payload)
      savedServer = res.data ? normalizeAddress(res.data) : null
    }
  } catch {
    // Fallback to local
  }

  // Update local storage
  let updatedList
  if (payload.id) {
    updatedList = current.map((item) => {
      if (item.id === payload.id) {
        return normalizeAddress({
          ...item,
          ...payload,
          id: item.id,
          isDefault: isDefault ? true : item.isDefault,
          default: isDefault ? true : item.isDefault,
        })
      }
      return normalizeAddress(isDefault ? { ...item, isDefault: false, default: false } : item)
    })
  } else {
    const newEntry = savedServer || normalizeAddress({
      ...payload,
      id: Date.now(),
      isDefault,
      default: isDefault,
    })
    updatedList = isDefault
      ? current.map((item) => normalizeAddress({ ...item, isDefault: false, default: false })).concat(newEntry)
      : [...current, newEntry]
  }

  // If none is default, make the first one default
  if (!updatedList.some((a) => a.isDefault) && updatedList.length > 0) {
    updatedList[0].isDefault = true
    updatedList[0].default = true
  }

  saveLocalAddresses(mobile, updatedList)
  return savedServer || updatedList.find((a) => a.id === (payload.id || updatedList[updatedList.length - 1].id))
}

/**
 * Delete an address.
 */
export async function deleteAddress(id, mobile) {
  const m = mobile || getUser()?.mobile

  try {
    await api.delete(`/user/addresses/${id}`, { params: { mobile: m } })
  } catch {
    // Backend fallback
  }

  const current = getLocalAddresses(m)
  const target = current.find((a) => a.id === id)
  let updatedList = current.filter((a) => a.id !== id)

  if (target?.isDefault && updatedList.length > 0) {
    updatedList[0].isDefault = true
    updatedList[0].default = true
  }

  saveLocalAddresses(m, updatedList)
  return true
}

/**
 * Set an address as default.
 */
export async function setDefaultAddress(id, mobile) {
  const m = mobile || getUser()?.mobile

  try {
    await api.put(`/user/addresses/${id}/default`, null, { params: { mobile: m } })
  } catch {
    // Backend fallback
  }

  const current = getLocalAddresses(m)
  const updatedList = current.map((a) =>
    normalizeAddress({
      ...a,
      isDefault: a.id === id,
      default: a.id === id,
    })
  )

  saveLocalAddresses(m, updatedList)
  return updatedList
}

/**
 * Helper to get the default address directly.
 */
export function getDefaultAddress(addresses) {
  if (!Array.isArray(addresses) || addresses.length === 0) return null
  return addresses.find((a) => a.isDefault || a.default) || addresses[0]
}
