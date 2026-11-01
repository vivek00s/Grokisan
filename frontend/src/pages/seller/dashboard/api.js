import api from '../../../services/api'
import { getSellerToken } from '../../../utils/sellerAuth'

function h() { return { headers: { 'X-Seller-Token': getSellerToken() || '' } } }

export async function getSellerDashboard() {
  const res = await api.get('/seller/dashboard', h())
  return res.data
}
