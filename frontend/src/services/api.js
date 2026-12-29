import axios from 'axios'
import { getToken } from '../utils/auth'
import backendBaseUrl from '../utils/backendUrl'

const api = axios.create({
  baseURL: backendBaseUrl ? `${backendBaseUrl}/api` : '/api',
  headers: { 'Content-Type': 'application/json' },
})

// Attach the auth token (if logged in) to every request.
api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export default api
