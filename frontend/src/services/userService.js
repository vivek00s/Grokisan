import api from './api'
import { getUser, getAuth, saveAuth } from '../utils/auth'

/**
 * Fetch profile data for a user.
 */
export async function getUserProfile(mobile) {
  const m = mobile || getUser()?.mobile
  if (!m) return null

  try {
    const res = await api.get('/user/profile', { params: { mobile: m } })
    if (res.data) {
      // Sync into auth storage
      const auth = getAuth()
      if (auth?.token && auth.user?.mobile === m) {
        auth.user = { ...auth.user, ...res.data }
        saveAuth(auth)
      }
      return res.data
    }
  } catch {
    // API not yet loaded or network error
  }

  return getUser()
}

/**
 * Update user profile (name, email).
 */
export async function updateUserProfile({ name, email }) {
  const current = getUser()
  if (!current?.mobile) {
    throw new Error('You must be logged in to update your profile.')
  }

  const payload = {
    mobile: current.mobile,
    name: name != null ? name.trim() : current.name,
    email: email != null ? email.trim() : current.email,
  }

  let updated = null
  try {
    const res = await api.put('/user/profile', payload)
    if (res.data) updated = res.data
  } catch {
    // API fallback
  }

  const auth = getAuth()
  if (!auth?.token || auth.user?.mobile !== current.mobile) return getUser()
  auth.user = {
    ...auth.user,
    ...(updated || payload),
    name: payload.name,
    email: payload.email,
    mobile: current.mobile,
  }
  saveAuth(auth)

  return auth.user
}
