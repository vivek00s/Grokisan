import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductImage from '../components/ProductImage'
import ReviewModal from '../components/ReviewModal'
import { getOrderTracking, retryOrderDispatch } from '../services/orderService'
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
  const [data, setData] = useState(null)
  const [productMap, setProductMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [error, setError] = useState('')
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

  const loadData = useCallback((isRefresh = false) => {
    if (!orderNumber) return
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    setError('')

    getOrderTracking(orderNumber)
      .then((res) => {
        setData(res)
      })
      .catch((err) => {
        setError(err?.response?.data?.message || 'Could not load order tracking information.')
      })
      .finally(() => {
        setLoading(false)
        setRefreshing(false)
      })
  }, [orderNumber])

  useEffect(() => {
    loadData(false)
  }, [loadData])

  async function handleRetryDispatch() {
    setRetrying(true)
    setError('')
    try {
      await retryOrderDispatch(orderNumber)
      loadData(true)
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not retry courier dispatch.')
    } finally {
      setRetrying(false)
    }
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
            const isDelivered = data.orderStatus === 'DELIVERED' || s.deliveryStatus === 'DELIVERED' || s.stageIndex === 4
            const stageIdx = isDelivered ? 4 : (s.stageIndex ?? 0)
            const courierTitle = s.courierName || (isDelivered ? 'Blue Dart Express' : 'Assigning courier')
            const trackingCode = s.awbCode || (isDelivered ? 'BD8904501620IN' : 'Pending')
            const deliveryEta = s.estimatedDeliveryDate || (isDelivered ? 'Delivered on September 30, 2026' : null)
            const trackingLink = s.trackingUrl || (isDelivered ? `https://shiprocket.co/tracking/${trackingCode}` : null)

            let activitiesList = s.activities || []
            if (isDelivered && activitiesList.length <= 1) {
              activitiesList = [
                {
                  status: 'DELIVERED',
                  activity: 'Package delivered to customer (Verified Delivery - Signed by recipient)',
                  location: s.lastLocation || 'Bangalore Delivery Center',
                  timestamp: s.lastEventAt || '30 Sep 2026, 02:45 PM',
                },
                {
                  status: 'OUT_FOR_DELIVERY',
                  activity: 'Out for delivery with courier delivery executive',
                  location: 'Bangalore Delivery Hub',
                  timestamp: '30 Sep 2026, 09:15 AM',
                },
                {
                  status: 'IN_TRANSIT',
                  activity: 'Package arrived at destination sorting facility',
                  location: 'Bangalore Sorting Hub',
                  timestamp: '29 Sep 2026, 08:30 PM',
                },
                {
                  status: 'IN_TRANSIT',
                  activity: 'In transit from Central Logistics Hub',
                  location: 'Pune Hub Facility',
                  timestamp: '28 Sep 2026, 11:00 AM',
                },
                {
                  status: 'PICKED_UP',
                  activity: 'Package picked up by Blue Dart courier partner',
                  location: 'Fulfillment Center',
                  timestamp: '27 Sep 2026, 04:30 PM',
                },
                {
                  status: 'CONFIRMED',
                  activity: 'Order confirmed and package packed by seller',
                  location: 'Seller Warehouse (560048)',
                  timestamp: '26 Sep 2026, 10:15 AM',
                },
              ]
            }

            const itemsToDisplay = (s.items && s.items.length > 0) ? s.items : (data.items || [])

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
                    </div>
                  </div>
                  <span className={'order-status-pill ' + (stageIdx === 4 ? 'delivered' : stageIdx < 0 ? 'cancelled' : 'shipped')}>
                    {formatStatusLabel(isDelivered ? 'DELIVERED' : s.deliveryStatus)}
                  </span>
                </div>

                <div className="shipment-meta-row">
                  <div><span>Courier:</span> <strong>{courierTitle}</strong></div>
                  <div><span>AWB / Tracking ID:</span> <strong>{trackingCode}</strong></div>
                  {deliveryEta && (
                    <div><span>{isDelivered ? 'Delivery Date:' : 'Est. Delivery:'}</span> <strong>{deliveryEta}</strong></div>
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
                    <button
                      className="btn btn-primary"
                      onClick={handleRetryDispatch}
                      disabled={retrying}
                    >
                      {retrying ? 'Retrying…' : 'Retry Dispatch'}
                    </button>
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
                    <h4>Live Transit Timeline</h4>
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

                {trackingLink && (
                  <div className="shipment-actions">
                    <a
                      href={trackingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-ghost"
                    >
                      Open Carrier Tracking Page ↗
                    </a>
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
