import api from './api'

// Create an order + payment intent (or immediate COD confirmation).
// items = [{productId, quantity}], address = {...}, paymentMethod = 'ONLINE' | 'COD'
export async function checkout(items, address, paymentMethod = 'ONLINE') {
  const res = await api.post('/checkout', { items, address, paymentMethod })
  return res.data
}

export async function confirmPayment(orderNumber, providerPaymentId, signature) {
  const res = await api.post('/checkout/confirm', { orderNumber, providerPaymentId, signature })
  return res.data
}

export async function getOrder(orderNumber) {
  const res = await api.get(`/orders/${encodeURIComponent(orderNumber)}`)
  return res.data
}

export async function myOrders(mobile) {
  const res = await api.get('/orders', { params: { mobile } })
  return res.data
}

export async function getOrderTracking(orderNumber, mobile = '') {
  const params = mobile ? { mobile: String(mobile).trim() } : undefined
  const res = await api.get(`/orders/${encodeURIComponent(orderNumber)}/tracking`, { params })
  return res.data
}

export async function retryOrderDispatch(orderNumber) {
  const res = await api.post(`/delivery/orders/${encodeURIComponent(orderNumber)}/retry-dispatch`)
  return res.data
}
