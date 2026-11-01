import api from '../../../services/api'

export async function sellerLogin(username, password) {
  const res = await api.post('/seller/login', { username, password })
  return res.data // { token, seller }
}
