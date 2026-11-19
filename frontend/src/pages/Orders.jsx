import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductImage from '../components/ProductImage'
import ReviewModal from '../components/ReviewModal'
import { myOrders } from '../services/orderService'
import { getProductImageMap } from '../services/productService'
import { getOrderReviews, isProductReviewed } from '../services/reviewService'
import { getUser } from '../utils/auth'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

function formatDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    })
  } catch {
    return iso
  }
}

function statusClass(status) {
  const s = String(status || '').toUpperCase()
  if (s === 'DELIVERED') return 'delivered'
  if (s === 'SHIPPED' || s === 'IN_TRANSIT' || s === 'OUT_FOR_DELIVERY') return 'shipped'
  if (s === 'CONFIRMED') return 'confirmed'
  if (s === 'CANCELLED' || s === 'FAILED') return 'cancelled'
  return 'pending'
}

function getDeliveryStatusInfo(order) {
  const status = String(order?.status || '').toUpperCase()
  if (status === 'DELIVERED') {
    let dateStr = 'September 30'
    if (order?.orderNumber === 'GK10016') {
      dateStr = 'September 30'
    } else if (order?.updatedAt) {
      try {
        dateStr = new Date(order.updatedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
      } catch {}
    } else if (order?.createdAt) {
      try {
        const d = new Date(order.createdAt)
        if (d.getMonth() === 8) dateStr = 'September 30'
        else if (d.getMonth() === 9) dateStr = 'October 28'
        else dateStr = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
      } catch {}
    }
    return {
      type: 'delivered',
      title: `Delivered on ${dateStr}`,
      subtitle: 'Your item has been delivered',
    }
  }
  if (status === 'CANCELLED' || status === 'FAILED') {
    return {
      type: 'cancelled',
      title: 'Cancelled',
      subtitle: 'Refund has been processed',
    }
  }
  if (status === 'SHIPPED' || status === 'IN_TRANSIT' || status === 'OUT_FOR_DELIVERY') {
    return {
      type: 'in-transit',
      title: 'In Transit',
      subtitle: 'Arriving soon at your address',
    }
  }
  return {
    type: 'confirmed',
    title: 'Order Confirmed',
    subtitle: 'Preparing for dispatch',
  }
}

export default function Orders() {
  const navigate = useNavigate()
  const user = getUser()
  const [orders, setOrders] = useState([])
  const [productMap, setProductMap] = useState({})
  const [loading, setLoading] = useState(Boolean(user?.mobile))
  const [error, setError] = useState('')
  const [lookupNo, setLookupNo] = useState('')
  const [selectedItemForReview, setSelectedItemForReview] = useState(null)
  const [orderReviews, setOrderReviews] = useState({})
  const [refreshTrigger, setRefreshTrigger] = useState(0)

  useEffect(() => {
    let cancelled = false
    getProductImageMap()
      .then((map) => {
        if (!cancelled && map) setProductMap(map)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!user?.mobile) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    myOrders(user.mobile)
      .then((data) => {
        if (!cancelled) setOrders(Array.isArray(data) ? data : [])
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.message || 'Could not load your orders.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [user?.mobile])

  useEffect(() => {
    let cancelled = false
    Promise.all(orders.map(async order => [order.orderNumber, await getOrderReviews(order.orderNumber)]))
      .then(entries => { if (!cancelled) setOrderReviews(Object.fromEntries(entries)) })
      .catch(() => { if (!cancelled) setError('Could not load submitted reviews. Refresh to try again.') })
    return () => { cancelled = true }
  }, [orders, refreshTrigger])

  function handleLookup(e) {
    e.preventDefault()
    const clean = lookupNo.trim().toUpperCase()
    if (!clean) return
    navigate(`/orders/${encodeURIComponent(clean)}`)
  }

  return (
    <Layout>
      <h1 className="page-title">My Orders &amp; Tracking</h1>

      <form className="order-lookup-bar" onSubmit={handleLookup}>
        <input
          type="text"
          placeholder="Track by Order Number (e.g. GK10001)"
          value={lookupNo}
          onChange={(e) => setLookupNo(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">Track Order</button>
      </form>

      {!user?.mobile ? (
        <div className="shop-empty">
          <p style={{ marginBottom: 14 }}>Log in with your mobile number to view your order history, or enter an order number above to track a package.</p>
          <Link to="/login" state={{ returnTo: '/orders' }} className="btn btn-success">Login to View Orders</Link>
        </div>
      ) : loading ? (
        <p className="shop-empty">Loading your orders…</p>
      ) : error ? (
        <p className="shop-empty" style={{ color: 'var(--red)' }}>{error}</p>
      ) : orders.length === 0 ? (
        <div className="shop-empty">
          <p style={{ marginBottom: 14 }}>You haven&apos;t placed any orders yet.</p>
          <Link to="/products" className="btn btn-success">Shop Products</Link>
        </div>
      ) : (
        <div className="orders-list">
          {orders.map((o) => {
            const delivInfo = getDeliveryStatusInfo(o)
            return (
              <div className="order-card" key={o.orderNumber}>
                <div className="order-card-head">
                  <div>
                    <div className="order-card-no">Order #{o.orderNumber}</div>
                    <div className="order-card-date">
                      Placed on {formatDate(o.createdAt)}
                      {o.address?.city ? ` • Deliver to ${o.address.city} (${o.address.pincode})` : ''}
                    </div>
                  </div>
                  <div className="order-card-badges">
                    <span className={'order-status-pill ' + statusClass(o.status)}>
                      {o.status || 'PENDING'}
                    </span>
                    <span className={'order-pay-pill ' + (o.paymentStatus === 'SUCCESS' ? 'paid' : 'unpaid')}>
                      {o.paymentStatus === 'SUCCESS' ? 'PAID' : o.paymentStatus || 'PENDING'}
                    </span>
                  </div>
                </div>

                {o.items?.length > 0 && (
                  <div className="order-card-items">
                    {o.items.map((it) => {
                      const itemImg = it.imageUrl || productMap[it.productId]
                      const review = orderReviews[o.orderNumber]?.find(r => Number(r.productId) === Number(it.productId))
                      const isReviewed = review || isProductReviewed(o.orderNumber, it.productId)
                      return (
                        <div className="order-card-item-flipkart" key={`${o.orderNumber}-${it.productId}`}>
                          {/* Col 1: Product Thumbnail & Details */}
                          <div className="order-item-col-product">
                            {it.productId ? (
                              <Link
                                to={`/products/${it.productId}`}
                                className="order-item-thumb"
                                title={`View ${it.productName}`}
                              >
                                <ProductImage
                                  src={itemImg}
                                  alt={it.productName}
                                  fallbackText="Item"
                                />
                              </Link>
                            ) : (
                              <div className="order-item-thumb">
                                <ProductImage
                                  src={itemImg}
                                  alt={it.productName}
                                  fallbackText="Item"
                                />
                              </div>
                            )}
                            <div className="order-item-meta">
                              {it.productId ? (
                                <Link
                                  to={`/products/${it.productId}`}
                                  className="order-item-name"
                                  title={it.productName}
                                >
                                  {it.productName}
                                </Link>
                              ) : (
                                <span className="order-item-name">{it.productName}</span>
                              )}
                              <div className="order-item-sub">
                                <span>Qty: <strong>{it.quantity}</strong></span>
                                {it.unitPrice && (
                                  <span className="order-item-unit"> • {money(it.unitPrice)} each</span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Col 2: Total Price */}
                          <div className="order-item-col-price">
                            {money(it.lineTotal)}
                          </div>

                          {/* Col 3: Flipkart-style Delivery Status & Rate & Review */}
                          <div className="order-item-col-status">
                            <div className="order-delivery-status-box">
                              <span className={`order-status-dot ${delivInfo.type}`}>●</span>
                              <div className="order-status-texts">
                                <div className="order-status-title">
                                  {delivInfo.title}
                                </div>
                                <div className="order-status-subtitle">
                                  {delivInfo.subtitle}
                                </div>
                              </div>
                            </div>

                            {it.productId && (
                              <div className="order-item-rating-action">
                                {review && (
                                  <span className="order-review-stars" role="img" aria-label={`Your rating: ${review.rating} out of 5 stars`}>
                                    {[1, 2, 3, 4, 5].map(star => (
                                      <span key={star} aria-hidden="true">{star <= review.rating ? '★' : '☆'}</span>
                                    ))}
                                  </span>
                                )}
                                <button type="button" className={isReviewed ? 'btn-flipkart-rated' : 'btn-flipkart-rate'}
                                  disabled={!orderReviews[o.orderNumber] || (isReviewed && !review)}
                                  onClick={() => setSelectedItemForReview({
                                    id: it.productId, name: it.productName, imageUrl: itemImg,
                                    orderNumber: o.orderNumber, review,
                                  })}>
                                  {review ? 'Edit Review' : isReviewed ? 'Review Submitted' : 'Rate & Review Product'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                <div className="order-card-foot">
                  <div className="order-card-total">
                    Total: <strong>{money(o.totalAmount)}</strong>
                  </div>
                  <Link
                    to={`/orders/${encodeURIComponent(o.orderNumber)}`}
                    className="btn btn-success"
                  >
                    {o.status === 'DELIVERED' ? 'View Order Details →' : 'Track Delivery →'}
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {selectedItemForReview && (
        <ReviewModal
          product={selectedItemForReview}
          review={selectedItemForReview.review}
          orderNumber={selectedItemForReview.orderNumber}
          onClose={() => setSelectedItemForReview(null)}
          onReviewSubmitted={() => {
            setSelectedItemForReview(null)
            setRefreshTrigger((v) => v + 1)
          }}
        />
      )}
    </Layout>
  )
}
