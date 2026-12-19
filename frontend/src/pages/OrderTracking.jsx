import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductImage from '../components/ProductImage'
import ReviewModal from '../components/ReviewModal'
import { getOrderTracking } from '../services/orderService'
import { getProductImageMap } from '../services/productService'

const STAGES = [
  'Order Confirmed',
  'Ready to Ship',
  'Shipped & In Transit',
  'Out for Delivery',
  'Delivered',
]

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

function formatDateTime(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function formatStatusLabel(status) {
  if (!status) return 'CONFIRMED'
  return String(status).replace(/_/g, ' ')
}

export default function OrderTracking() {
  const { orderNumber } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryMobile = searchParams.get('mobile') || ''

  const [data, setData] = useState(null)
  const [productMap, setProductMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [needsMobile, setNeedsMobile] = useState(false)
  const [mobileInput, setMobileInput] = useState(queryMobile)
  const [selectedItemForReview, setSelectedItemForReview] = useState(null)

  useEffect(() => {
    let cancelled = false
    getProductImageMap()
      .then((map) => {
        if (!cancelled && map) setProductMap(map)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const loadData = useCallback((isRefresh = false, mobileOverride = queryMobile) => {
    if (!orderNumber) return
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setError('')
    setNeedsMobile(false)

    getOrderTracking(orderNumber, mobileOverride)
      .then((res) => {
        setData(res)
      })
      .catch((err) => {
        const status = err?.response?.status
        if (status === 401 || status === 403) {
          setNeedsMobile(true)
        }
        setError(err?.response?.data?.message || 'Could not load order tracking information.')
      })
      .finally(() => {
        setLoading(false)
        setRefreshing(false)
      })
  }, [orderNumber, queryMobile])

  useEffect(() => {
    loadData(false)
  }, [loadData])

  function handleMobileSubmit(e) {
    e.preventDefault()
    const clean = mobileInput.replace(/\D/g, '').slice(-10)
    if (clean.length !== 10) {
      setError('Enter a valid 10-digit mobile number.')
      return
    }
    setSearchParams({ mobile: clean })
    loadData(false, clean)
  }

  return (
    <Layout>
      <div className="track-topbar">
        <h1 className="page-title" style={{ margin: 0 }}>Order Tracking</h1>
        <button
          className="btn btn-ghost"
          onClick={() => loadData(true)}
          disabled={refreshing || loading}
        >
          {refreshing ? 'Refreshing…' : '↻ Refresh Status'}
        </button>
      </div>

      {loading ? (
        <p className="shop-empty">Loading tracking details…</p>
      ) : needsMobile ? (
        <div className="shop-empty">
          <p style={{ marginBottom: 12 }}>{error || 'Verify your registered mobile number to track this order.'}</p>
          <form onSubmit={handleMobileSubmit} style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              placeholder="10-digit mobile number"
              value={mobileInput}
              onChange={(e) => setMobileInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
              style={{ padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 8 }}
            />
            <button type="submit" className="btn btn-primary">Verify &amp; Track</button>
          </form>
          <Link to="/login" state={{ returnTo: `/orders/${encodeURIComponent(orderNumber)}` }} className="btn btn-ghost">
            Or Log In
          </Link>
        </div>
      ) : error ? (
        <div className="shop-empty">
          <p style={{ color: 'var(--red)', marginBottom: 12 }}>{error}</p>
          <Link to="/orders" className="btn btn-primary">Back to Orders</Link>
        </div>
      ) : !data ? (
        <div className="shop-empty">
          <p style={{ marginBottom: 12 }}>No tracking details found for order #{orderNumber}.</p>
          <Link to="/orders" className="btn btn-primary">Back to Orders</Link>
        </div>
      ) : (
        <div className="track-layout">
          <div className="track-summary-grid">
            <div className="track-info-card">
              <h3>Order Information</h3>
              <div className="track-kv"><span>Order Number:</span> <strong>#{data.orderNumber}</strong></div>
              <div className="track-kv"><span>Order Date:</span> <strong>{formatDateTime(data.createdAt)}</strong></div>
              <div className="track-kv"><span>Subtotal:</span> <strong>{money(data.subtotal)}</strong></div>
              <div className="track-kv"><span>Shipping Charged:</span> <strong>{money(data.deliveryCharge)}</strong></div>
              <div className="track-kv"><span>Total Amount:</span> <strong>{money(data.totalAmount)}</strong></div>
              <div className="track-kv"><span>Payment:</span> <strong>{data.paymentMethod} ({data.paymentStatus})</strong></div>
            </div>

            <div className="track-info-card">
              <h3>Delivery Address</h3>
              {(() => {
                const addr = data.address || data.shippingAddress
                const hasAddr = addr && (addr.line1 || addr.city || addr.name)
                return hasAddr ? (
                  <div className="track-address">
                    <strong>{addr.name || 'Customer'}</strong> {addr.mobile ? `(${addr.mobile})` : ''}<br />
                    {addr.line1}
                    {addr.line2 ? `, ${addr.line2}` : ''}<br />
                    {[addr.city, addr.state].filter(Boolean).join(', ')}{addr.pincode ? ` - ${addr.pincode}` : ''}
                  </div>
                ) : (
                  <span style={{ color: 'var(--muted)' }}>Address not available</span>
                )
              })()}
            </div>
          </div>

          {data.shipments?.map((s, index) => {
            const isDelivered = s.deliveryStatus === 'DELIVERED' || s.stageIndex === 4
            const stageIdx = isDelivered ? 4 : (s.stageIndex ?? 0)
            const courierTitle = s.courierName || 'Awaiting courier assignment'
            const trackingCode = s.awbCode || 'Pending'
            const deliveryEta = s.estimatedDeliveryDate || null
            const trackingLink = s.trackingUrl || null
            const activitiesList = Array.isArray(s.activities) ? s.activities : []
            const lastSeenLocation = s.lastLocation || activitiesList.find((a) => a?.location)?.location || null
            const lastSeenAt = s.lastEventAt || activitiesList.find((a) => a?.timestamp)?.timestamp || null
            const itemsToDisplay = (s.items && s.items.length > 0) ? s.items : []

            return (
              <section className="shipment-card" key={s.packageNumber}>
                <div className="shipment-head">
                  <div>
                    <div className="shipment-title">
                      {data.shipments.length > 1
                        ? `Package ${index + 1} of ${data.shipments.length} • #${s.packageNumber}`
                        : `Shipment #${s.packageNumber}`}
                    </div>
                    <div className="shipment-sub">
                      Fulfilled by <strong>{s.sellerName || 'GrowKisan Store'}</strong>
                      {s.pickupPincode ? ` (Warehouse ${s.pickupPincode})` : ''}
                      {s.weightKg ? ` • ${s.weightKg} kg` : ''}
                    </div>
                  </div>
                  <span className={'order-status-pill ' + (stageIdx === 4 ? 'delivered' : stageIdx < 0 ? 'cancelled' : 'shipped')}>
                    {formatStatusLabel(s.deliveryStatus)}
                  </span>
                </div>

                <div className="shipment-meta-row">
                  <div><span>Courier:</span> <strong>{courierTitle}</strong></div>
                  <div><span>AWB / Tracking ID:</span> <strong>{trackingCode}</strong></div>
                  {deliveryEta && (
                    <div><span>{isDelivered ? 'Delivered:' : 'Est. Delivery:'}</span> <strong>{deliveryEta}</strong></div>
                  )}
                  {s.pickupScheduledAt && (
                    <div><span>Pickup Scheduled:</span> <strong>{s.pickupScheduledAt}</strong></div>
                  )}
                  {lastSeenLocation && (
                    <div>
                      <span>Last Seen Location:</span>{' '}
                      <strong>📍 {lastSeenLocation}</strong>
                      {lastSeenAt && (
                        <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 6 }}>
                          ({lastSeenAt})
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {stageIdx >= 0 ? (
                  <div className="tracking-stepper" role="list" aria-label="Delivery progress">
                    {STAGES.map((label, idx) => {
                      const done = idx <= stageIdx
                      const current = idx === stageIdx
                      return (
                        <div
                          className={`step-node ${done ? 'done' : ''} ${current ? 'current' : ''}`}
                          key={label}
                          role="listitem"
                        >
                          <div className="step-dot">{done ? '✓' : idx + 1}</div>
                          <div className="step-label">{label}</div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="shipment-alert">
                    Shipment status: <strong>{formatStatusLabel(s.deliveryStatus)}</strong>
                    {s.lastActivity ? ` — ${s.lastActivity}` : ''}
                  </div>
                )}

                {!isDelivered && !s.awbCode && s.dispatchError && (
                  <div className="shipment-retry-box">
                    <span>Courier assignment pending: {s.dispatchError}</span>
                  </div>
                )}

                {itemsToDisplay.length > 0 && (
                  <div className="shipment-items">
                    <h4>Items in this package</h4>
                    {itemsToDisplay.map((it) => {
                      const itemImg = it.imageUrl || productMap[it.productId]
                      return (
                        <div className="track-item-card" key={`${s.packageNumber}-${it.productId}`}>
                          <div className="track-item-main">
                            {it.productId ? (
                              <Link to={`/products/${it.productId}`} className="track-item-thumb" title={`View ${it.productName}`}>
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
                            {it.productId && (
                              <button
                                type="button"
                                className="btn-order-rate"
                                onClick={() => setSelectedItemForReview({
                                  id: it.productId,
                                  name: it.productName,
                                  imageUrl: itemImg,
                                })}
                              >
                                ★ Rate
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {activitiesList.length > 0 && (
                  <div className="tracking-timeline">
                    <h4>Transit Timeline</h4>
                    <ul>
                      {activitiesList.map((act, aIdx) => (
                        <li key={`${s.packageNumber}-act-${aIdx}`} className={aIdx === 0 ? 'latest' : ''}>
                          <div className="tl-dot" />
                          <div className="tl-body">
                            <div className="tl-activity">{act.activity || formatStatusLabel(act.status)}</div>
                            <div className="tl-meta">
                              {act.location && <span>{act.location}</span>}
                              {act.location && act.timestamp && <span> • </span>}
                              {act.timestamp && <span>{act.timestamp}</span>}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(trackingLink || s.invoiceUrl) && (
                  <div className="shipment-actions" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {trackingLink && (
                      <a href={trackingLink} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                        Open Carrier Tracking Page ↗
                      </a>
                    )}
                    {s.invoiceUrl && (
                      <a href={s.invoiceUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
                        Download Invoice PDF ↗
                      </a>
                    )}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      {selectedItemForReview && (
        <ReviewModal
          product={selectedItemForReview}
          orderNumber={orderNumber}
          onClose={() => setSelectedItemForReview(null)}
          onReviewSubmitted={() => setSelectedItemForReview(null)}
        />
      )}
    </Layout>
  )
}
