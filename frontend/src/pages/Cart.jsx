import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import {
  checkCartServiceability,
  getSavedPincode,
  isValidPincode,
  savePincode,
} from '../services/deliveryService'
import { getCart, setQuantity, removeFromCart } from '../utils/cart'
import { toggleWishlist, shareProduct } from '../utils/wishlist'
import { getBackendAssetUrl } from '../utils/backendUrl'
import { showToast } from '../components/Toast'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

export default function Cart() {
  const navigate = useNavigate()
  const [items, setItems] = useState(getCart())
  const [pincode, setPincode] = useState(getSavedPincode())
  const [pinLoading, setPinLoading] = useState(false)
  const [pinError, setPinError] = useState('')
  const [cartDelivery, setCartDelivery] = useState(null)

  useEffect(() => {
    const update = () => setItems(getCart())
    window.addEventListener('cart-updated', update)
    return () => window.removeEventListener('cart-updated', update)
  }, [])

  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0)
  const itemSignature = items.map((i) => `${i.productId}:${i.quantity}`).join(',')

  useEffect(() => {
    const saved = getSavedPincode()
    if (!saved || items.length === 0) {
      setCartDelivery(null)
      return
    }
    let cancelled = false
    setPinLoading(true)
    setPinError('')
    checkCartServiceability({ pincode: saved, items, subtotal })
      .then((res) => {
        if (!cancelled) setCartDelivery(res)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPinLoading(false)
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemSignature])

  const itemStatusMap = useMemo(() => {
    const map = new Map()
    if (cartDelivery?.items) {
      for (const st of cartDelivery.items) {
        map.set(st.productId, st)
      }
    }
    return map
  }, [cartDelivery])

  const hasQuote = Boolean(cartDelivery && cartDelivery.serviceableCount > 0 && cartDelivery.totalShippingCharge != null)
  const isFreeDelivery = Boolean(cartDelivery?.freeDelivery)
  const delivery = hasQuote
    ? (isFreeDelivery ? 0 : Number(cartDelivery.totalShippingCharge))
    : null
  const total = subtotal + (delivery ?? 0)
  const hasUndeliverable = Boolean(cartDelivery && !cartDelivery.allServiceable)

  function dec(i) { setQuantity(i.productId, i.quantity - 1) }
  function inc(i) { setQuantity(i.productId, i.quantity + 1) }

  function handleSaveToWishlist(item) {
    const res = toggleWishlist({ ...item, id: item.productId })
    showToast(res?.wishlisted ? 'Saved to wishlist' : 'Removed from wishlist')
  }

  async function handleShareCartItem(item) {
    const res = await shareProduct({ ...item, id: item.productId })
    if (res?.method === 'clipboard') showToast('Product link copied!')
  }

  async function handleCheckPincode(e) {
    e.preventDefault()
    setPinError('')
    const clean = pincode.replace(/\D/g, '')
    setPincode(clean)
    if (!isValidPincode(clean)) {
      setPinError('Please enter a valid 6-digit Indian pincode.')
      return
    }
    setPinLoading(true)
    try {
      const res = await checkCartServiceability({ pincode: clean, items, subtotal })
      setCartDelivery(res)
      savePincode(clean)
    } catch (err) {
      setPinError(err?.response?.data?.message || 'Could not check delivery availability.')
    } finally {
      setPinLoading(false)
    }
  }

  return (
    <Layout>
      <h1 className="page-title">Your Cart</h1>

      {items.length === 0 ? (
        <div className="cart-empty">
          <p>Your cart is empty.</p>
          <Link to="/" className="btn btn-success">Continue Shopping</Link>
        </div>
      ) : (
        <div className="cart-grid">
          <div className="cart-items">
            {items.map((i) => {
              const itemStatus = itemStatusMap.get(i.productId)
              return (
                <div className="cart-item" key={i.productId}>
                  <Link to={`/products/${i.productId}`} className="cart-item-img" title={`View ${i.name}`}>
                    {i.imageUrl ? <img src={getBackendAssetUrl(i.imageUrl)} alt={i.name} /> : <span>PRODUCT</span>}
                  </Link>
                  <div className="cart-item-info">
                    <Link to={`/products/${i.productId}`} className="cart-item-name" style={{ textDecoration: 'none', color: 'inherit' }}>
                      {i.name}
                    </Link>
                    <div className="cart-item-stock">In Stock • Seller verified</div>
                    {itemStatus && (
                      <div className={'cart-item-delivery ' + (itemStatus.serviceable ? 'ok' : 'err')}>
                        {itemStatus.serviceable
                          ? `✓ Deliverable${itemStatus.estimatedDeliveryDate ? ` by ${itemStatus.estimatedDeliveryDate}` : ''}${itemStatus.estimatedDays ? ` (${itemStatus.estimatedDays} day${itemStatus.estimatedDays > 1 ? 's' : ''})` : ''}${itemStatus.shippingRate != null ? ` • Shipping ${money(itemStatus.shippingRate)}` : ''}`
                          : `✕ Not deliverable to ${cartDelivery.pincode}${itemStatus.pickupPincode ? ` (seller warehouse ${itemStatus.pickupPincode})` : ''}`}
                      </div>
                    )}
                    <div className="cart-item-actions-row">
                      <button
                        type="button"
                        className="cart-action-link"
                        onClick={() => handleSaveToWishlist(i)}
                        title="Save to Wishlist"
                      >
                        <span>Save to Wishlist</span>
                      </button>
                      <span className="cart-action-dot">•</span>
                      <button
                        type="button"
                        className="cart-action-link"
                        onClick={() => handleShareCartItem(i)}
                        title="Share this product"
                      >
                        <span>Share</span>
                      </button>
                      <span className="cart-action-dot">•</span>
                      <button type="button" className="cart-remove" onClick={() => removeFromCart(i.productId)}>
                        Remove
                      </button>
                    </div>
                  </div>
                  <div className="cart-item-price">{money(i.price)}</div>
                  <div className="qty-control">
                    <button onClick={() => dec(i)} aria-label="Decrease">−</button>
                    <span>{i.quantity}</span>
                    <button onClick={() => inc(i)} aria-label="Increase">+</button>
                  </div>
                </div>
              )
            })}
          </div>

          <aside className="cart-summary">
            <h3>Price Summary</h3>
            <div className="summary-row"><span>Subtotal</span><span>{money(subtotal)}</span></div>

            <div className="cart-pin-section">
              <label className="cart-pin-label" htmlFor="cart-pincode-input">Delivery Pincode</label>
              <form className="cart-pin-row" onSubmit={handleCheckPincode}>
                <input
                  id="cart-pincode-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit pincode"
                  value={pincode}
                  onChange={(e) => {
                    setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    setPinError('')
                  }}
                />
                <button type="submit" className="btn btn-primary" disabled={pinLoading}>
                  {pinLoading ? '…' : 'Check'}
                </button>
              </form>
              {pinError && <p className="cart-pin-msg err">{pinError}</p>}
              {cartDelivery && !pinError && (
                <p className={'cart-pin-msg ' + (cartDelivery.allServiceable ? 'ok' : 'err')}>
                  {cartDelivery.allServiceable
                    ? `✓ ${cartDelivery.message}`
                    : `✕ ${cartDelivery.message}`}
                </p>
              )}
            </div>

            <div className="summary-row">
              <span>Shipping</span>
              <span>
                {pinLoading
                  ? 'Calculating…'
                  : delivery == null
                    ? 'Enter pincode'
                    : delivery === 0
                      ? 'FREE'
                      : money(delivery)}
              </span>
            </div>
            {cartDelivery?.allServiceable && cartDelivery.estimatedDeliveryDate && (
              <div className="summary-row cart-eta-row">
                <span>Est. Delivery</span>
                <span>{cartDelivery.estimatedDeliveryDate}</span>
              </div>
            )}

            <div className="summary-divider" />
            <div className="summary-row total">
              <span>{delivery == null ? 'Estimated Total' : 'Total'}</span>
              <span>{money(total)}</span>
            </div>

            {hasUndeliverable && (
              <p className="cart-summary-warn">
                Remove undeliverable item(s) or try another pincode to proceed.
              </p>
            )}
            <button
              className="btn btn-success btn-block"
              onClick={() => navigate('/checkout')}
              disabled={hasUndeliverable}
            >
              PROCEED TO CHECKOUT
            </button>
            <p className="summary-note">Final shipping &amp; total are verified by the server at checkout.</p>
          </aside>
        </div>
      )}
    </Layout>
  )
}
