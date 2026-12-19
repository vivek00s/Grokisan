import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductImage from '../components/ProductImage'
import ReviewModal from '../components/ReviewModal'
import { getProductImageMap } from '../services/productService'
import { getReviewedProductIdsForOrder } from '../services/reviewService'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

export default function OrderSuccess() {
  const navigate = useNavigate()
  const order = useLocation().state?.order
  const [productMap, setProductMap] = useState({})
  const [selectedItemForReview, setSelectedItemForReview] = useState(null)
  const [reviewedProductIds, setReviewedProductIds] = useState([])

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
    if (order?.orderNumber) {
      getReviewedProductIdsForOrder(order.orderNumber)
        .then((ids) => {
          if (Array.isArray(ids)) setReviewedProductIds(ids)
        })
        .catch(() => {})
    }
  }, [order?.orderNumber])

  // Direct visits (no order in router state) go back home.
  useEffect(() => {
    if (!order) navigate('/', { replace: true })
  }, [order, navigate])

  if (!order) return null

  return (
    <Layout>
      <h1 className="page-title">Order Confirmed</h1>

      <div className="success-card">
        <div className="success-check">✓</div>
        <h2 className="success-title">Order placed successfully!</h2>
        <p className="success-sub">Thank you for shopping with GrowKisan</p>

        <div className="success-order">
          <div className="success-order-no">Order #{order.orderNumber}</div>
          <div className="success-paid">
            {order.paymentMethod === 'COD'
              ? `Cash on Delivery • Pay ${money(order.totalAmount)} on delivery`
              : `Payment confirmed • ${money(order.totalAmount)}`}
          </div>
          <div className="success-note">
            Shipping charged: {Number(order.deliveryCharge || 0) > 0 ? money(order.deliveryCharge) : '₹0'}. A confirmation will be sent to your mobile.
          </div>
        </div>

        {/* Rating option banner after order placed */}
        <div className="order-rate-banner">
          <div className="order-rate-banner-text">
            <h4>🌟 Rate &amp; Review Your Purchase</h4>
            <p>How was your experience? Give a quick rating to help other farmers and buyers make better choices.</p>
          </div>
        </div>

        {order.items?.length > 0 && (
          <div className="shipment-items" style={{ marginTop: 18, textAlign: 'left' }}>
            <h4 style={{ fontSize: 15, color: 'var(--navy)', marginBottom: 12 }}>Items in this order</h4>
            {order.items.map((it) => {
              const itemImg = it.imageUrl || productMap[it.productId]
              const isReviewed = reviewedProductIds.includes(Number(it.productId))
              return (
                <div className="track-item-card" key={it.productId}>
                  <div className="track-item-main">
                    {it.productId ? (
                      <Link
                        to={`/products/${it.productId}`}
                        className="track-item-thumb"
                        title={`View ${it.productName}`}
                      >
                        <ProductImage src={itemImg} alt={it.productName} fallbackText="Item" />
                      </Link>
                    ) : (
                      <div className="track-item-thumb">
                        <ProductImage src={itemImg} alt={it.productName} fallbackText="Item" />
                      </div>
                    )}
                    <div className="track-item-meta">
                      {it.productId ? (
                        <Link to={`/products/${it.productId}`} className="track-item-name" title={it.productName}>
                          {it.productName}
                        </Link>
                      ) : (
                        <span className="track-item-name">{it.productName}</span>
                      )}
                      <div className="track-item-sub">
                        <span>Qty: <strong>{it.quantity}</strong></span>
                        {it.unitPrice && (
                          <span className="track-item-unit"> • {money(it.unitPrice)} each</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div className="track-item-total">{money(it.lineTotal)}</div>
                    {isReviewed ? (
                      <span className="btn-order-rated">✓ Rated</span>
                    ) : (
                      <button
                        type="button"
                        className="btn-order-rate"
                        onClick={() => setSelectedItemForReview({
                          id: it.productId,
                          name: it.productName,
                          imageUrl: itemImg,
                        })}
                      >
                        ★ Rate Product
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="success-actions" style={{ marginTop: 28 }}>
          <Link to={`/orders/${encodeURIComponent(order.orderNumber)}`} className="btn btn-primary">
            Track Your Order
          </Link>
          <Link to="/orders" className="btn btn-ghost">My Orders</Link>
          <Link to="/" className="btn btn-success">Continue Shopping</Link>
        </div>
      </div>

      {selectedItemForReview && (
        <ReviewModal
          product={selectedItemForReview}
          orderNumber={order.orderNumber}
          onClose={() => setSelectedItemForReview(null)}
          onReviewSubmitted={() => {
            setReviewedProductIds((prev) => [...prev, Number(selectedItemForReview.id)])
          }}
        />
      )}
    </Layout>
  )
}
