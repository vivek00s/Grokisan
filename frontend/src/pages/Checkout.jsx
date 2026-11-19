import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductImage from '../components/ProductImage'
import { getCart, clearCart } from '../utils/cart'
import { getUser } from '../utils/auth'
import { checkout, confirmPayment } from '../services/orderService'
import {
  checkCartServiceability,
  getSavedPincode,
  isValidPincode,
  savePincode,
} from '../services/deliveryService'
import {
  getAddresses,
  saveAddress,
  getDefaultAddress,
} from '../services/addressService'

const DELIVERY_CHARGE = 49
const FREE_DELIVERY_THRESHOLD = 499

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

const EMPTY_ADDRESS = {
  name: '', mobile: '', line1: '', line2: '', city: '', state: 'Karnataka', pincode: '',
}

export default function Checkout() {
  const navigate = useNavigate()
  const user = getUser()
  const [items, setItems] = useState(getCart())
  const [savedAddresses, setSavedAddresses] = useState([])
  const [selectedAddressId, setSelectedAddressId] = useState(null)
  const [useNewAddress, setUseNewAddress] = useState(false)
  const [saveToProfile, setSaveToProfile] = useState(true)
  const [makeDefault, setMakeDefault] = useState(false)

  const [address, setAddress] = useState(() => ({
    ...EMPTY_ADDRESS,
    pincode: getSavedPincode(),
    mobile: user?.mobile || '',
    name: user?.name || '',
  }))
  const [step, setStep] = useState(1) // 1=address, 2=review+pay
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pinCheck, setPinCheck] = useState({ loading: false, result: null, error: '' })

  // Fetch saved addresses if user is logged in
  useEffect(() => {
    if (!user?.mobile) return
    getAddresses(user.mobile).then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        setSavedAddresses(list)
        const def = getDefaultAddress(list)
        if (def) {
          setSelectedAddressId(def.id)
          setAddress({
            name: def.name || '',
            mobile: def.mobile || user.mobile,
            line1: def.line1 || '',
            line2: def.line2 || '',
            city: def.city || '',
            state: def.state || 'Karnataka',
            pincode: def.pincode || '',
          })
          setUseNewAddress(false)
        }
      } else {
        setUseNewAddress(true)
      }
    })
  }, [user?.mobile])

  useEffect(() => {
    if (getCart().length === 0) navigate('/cart', { replace: true })
  }, [navigate])

  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0)
  const isFree = subtotal >= FREE_DELIVERY_THRESHOLD || Boolean(pinCheck.result?.freeDelivery)
  const delivery = isFree
    ? 0
    : (pinCheck.result?.serviceableCount > 0 && pinCheck.result?.totalShippingCharge != null
        ? Number(pinCheck.result.totalShippingCharge)
        : DELIVERY_CHARGE)
  const total = subtotal + delivery

  useEffect(() => {
    const pin = String(address.pincode || '').trim()
    if (!isValidPincode(pin) || items.length === 0) {
      setPinCheck({ loading: false, result: null, error: '' })
      return
    }
    let cancelled = false
    setPinCheck({ loading: true, result: null, error: '' })
    checkCartServiceability({ pincode: pin, items, subtotal })
      .then((res) => {
        if (cancelled) return
        setPinCheck({ loading: false, result: res, error: '' })
        if (res.allServiceable) {
          savePincode(pin)
        }
        if (res.city) {
          setAddress((prev) => (prev.city ? prev : { ...prev, city: res.city }))
        }
      })
      .catch((err) => {
        if (cancelled) return
        setPinCheck({
          loading: false,
          result: null,
          error: err?.response?.data?.message || 'Unable to verify pincode right now.',
        })
      })
    return () => { cancelled = true }
  }, [address.pincode, items, subtotal])

  const unserviceableNames = (pinCheck.result?.items || [])
    .filter((i) => !i.serviceable)
    .map((i) => i.productName || `Item #${i.productId}`)

  function handleSelectSavedAddress(addr) {
    setSelectedAddressId(addr.id)
    setAddress({
      name: addr.name || '',
      mobile: addr.mobile || user?.mobile || '',
      line1: addr.line1 || '',
      line2: addr.line2 || '',
      city: addr.city || '',
      state: addr.state || 'Karnataka',
      pincode: addr.pincode || '',
    })
    setUseNewAddress(false)
    setError('')
  }

  function handleSwitchToNewAddress() {
    setSelectedAddressId(null)
    setUseNewAddress(true)
    setAddress({
      ...EMPTY_ADDRESS,
      name: user?.name || '',
      mobile: user?.mobile || '',
      pincode: getSavedPincode() || '',
    })
    setError('')
  }

  function change(e) {
    const { name, value } = e.target
    const next = name === 'pincode' ? value.replace(/\D/g, '').slice(0, 6) : value
    setAddress((a) => ({ ...a, [name]: next }))
  }

  async function continueToReview(e) {
    e.preventDefault()
    setError('')
    if (!address.name || !address.mobile || !address.line1 || !address.city || !address.state || !address.pincode) {
      setError('Please fill all required address fields.')
      return
    }
    if (!isValidPincode(address.pincode)) {
      setError('Please enter a valid 6-digit Indian pincode.')
      return
    }
    if (pinCheck.loading) {
      setError('Checking delivery availability for your pincode, please wait.')
      return
    }
    if (pinCheck.result && !pinCheck.result.allServiceable) {
      setError(
        unserviceableNames.length > 0
          ? `Cannot deliver ${unserviceableNames.join(', ')} to ${address.pincode}. Remove them in Cart or use another pincode.`
          : (pinCheck.result.message || 'Delivery is not available to this pincode.')
      )
      return
    }

    // If adding a new address and user wanted it saved, persist to their addresses
    if (useNewAddress && saveToProfile && user?.mobile) {
      try {
        await saveAddress({
          ...address,
          userMobile: user.mobile,
          isDefault: makeDefault || savedAddresses.length === 0,
        })
      } catch (err) {
        console.warn('Could not auto-save address to profile', err)
      }
    }

    setStep(2)
  }

  // Open Razorpay Checkout and resolve with { paymentId, signature } on success.
  function openRazorpay(res) {
    return new Promise((resolve, reject) => {
      if (!window.Razorpay) {
        reject(new Error('Razorpay could not load. Check your connection and try again.'))
        return
      }
      const rzp = new window.Razorpay({
        key: res.clientSecret, // public Key ID (never the secret)
        order_id: res.providerPaymentId, // Razorpay order id from the backend
        amount: Math.round(Number(res.amount) * 100), // paise, for display only
        currency: 'INR',
        name: 'GrowKisan',
        description: `Order ${res.orderNumber}`,
        prefill: {
          name: address.name,
          contact: address.mobile,
          email: user?.email || 'customer@kisanfarm.test',
        },
        notes: { order_number: res.orderNumber },
        theme: { color: '#2e7d32' },
        config: {
          display: {
            blocks: {
              upiBlock: {
                name: 'Pay using UPI',
                instruments: [{ method: 'upi' }],
              },
            },
            sequence: ['block.upiBlock'],
            preferences: { show_default_blocks: true },
          },
        },
        method: {
          upi: true,
          card: true,
          netbanking: true,
          wallet: true,
        },
        handler: (r) =>
          resolve({ paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
        modal: {
          ondismiss: () => reject(new Error('Payment was cancelled.')),
        },
      })
      rzp.on('payment.failed', (resp) =>
        reject(new Error(resp?.error?.description || 'Payment failed. Please try again.')))
      rzp.open()
    })
  }

  async function pay() {
    setBusy(true)
    setError('')
    try {
      const cartLines = items.map((i) => ({ productId: i.productId, quantity: i.quantity }))
      const res = await checkout(cartLines, address)

      if (res.provider === 'razorpay') {
        const { paymentId, signature } = await openRazorpay(res)
        const order = await confirmPayment(res.orderNumber, paymentId, signature)
        clearCart()
        navigate('/order-success', { state: { order }, replace: true })
        return
      }

      if (res.provider === 'stripe' && window.Stripe) {
        setError('Stripe is enabled on the server but the card form is not configured in this build.')
        setBusy(false)
        return
      }

      // Mock provider: confirm immediately.
      const order = await confirmPayment(res.orderNumber, res.providerPaymentId)
      clearCart()
      navigate('/order-success', { state: { order }, replace: true })
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Checkout failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Layout>
      <h1 className="page-title">Checkout</h1>

      <div className="checkout-steps">
        <span className={step >= 1 ? 'active' : ''}>1 Delivery Address</span>
        <span className={step >= 2 ? 'active' : ''}>2 Review &amp; Pay</span>
      </div>

      <div className="checkout-grid">
        <section className="checkout-main">
          {step === 1 ? (
            <div className="checkout-address-section">
              {/* If user has saved addresses, show Amazon/Flipkart selectable address cards */}
              {savedAddresses.length > 0 && (
                <div className="checkout-saved-addresses-block">
                  <div className="checkout-block-header">
                    <h3>Select Delivery Address</h3>
                    <button
                      type="button"
                      className="link-btn-highlight"
                      onClick={handleSwitchToNewAddress}
                    >
                      + Deliver to a Different Address
                    </button>
                  </div>

                  <div className="checkout-address-cards-grid">
                    {savedAddresses.map((addr) => {
                      const isSelected = !useNewAddress && selectedAddressId === addr.id
                      return (
                        <div
                          key={addr.id}
                          className={`checkout-addr-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => handleSelectSavedAddress(addr)}
                        >
                          <div className="checkout-addr-radio">
                            <input
                              type="radio"
                              name="checkoutAddressRadio"
                              checked={isSelected}
                              onChange={() => handleSelectSavedAddress(addr)}
                            />
                          </div>
                          <div className="checkout-addr-details">
                            <div className="checkout-addr-head">
                              <strong>{addr.name}</strong>
                              <span className="checkout-addr-type">{addr.addressType || 'HOME'}</span>
                              {addr.isDefault && (
                                <span className="checkout-addr-default-pill">DEFAULT</span>
                              )}
                            </div>
                            <div className="checkout-addr-phone">{addr.mobile}</div>
                            <div className="checkout-addr-text">
                              {addr.line1}{addr.line2 ? `, ${addr.line2}` : ''}<br />
                              {addr.city}, {addr.state} - <strong>{addr.pincode}</strong>
                            </div>
                            {isSelected && (
                              <button
                                type="button"
                                className="btn btn-success btn-deliver-here"
                                onClick={continueToReview}
                              >
                                DELIVER TO THIS ADDRESS
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Form for new address or if user clicked "Deliver to different address" */}
              {(useNewAddress || savedAddresses.length === 0) && (
                <form className="address-form" onSubmit={continueToReview}>
                  <div className="checkout-form-header">
                    <h3>{savedAddresses.length > 0 ? 'Add New Delivery Address' : 'Enter Delivery Details'}</h3>
                    {savedAddresses.length > 0 && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          const def = getDefaultAddress(savedAddresses)
                          if (def) handleSelectSavedAddress(def)
                        }}
                      >
                        &larr; Back to Saved Addresses
                      </button>
                    )}
                  </div>

                  <div className="address-grid">
                    <label>Full Name*<input name="name" value={address.name} onChange={change} required /></label>
                    <label>Mobile Number*<input name="mobile" value={address.mobile} onChange={change} maxLength={10} required /></label>
                    <label className="full">Address Line 1*<input name="line1" value={address.line1} onChange={change} placeholder="Flat, house no, building, farm" required /></label>
                    <label className="full">Address Line 2<input name="line2" value={address.line2} onChange={change} placeholder="Area, colony, landmark (optional)" /></label>
                    <label>City / District*<input name="city" value={address.city} onChange={change} required /></label>
                    <label>State*<input name="state" value={address.state} onChange={change} required /></label>
                    <label className="full">
                      Pincode*
                      <input name="pincode" value={address.pincode} onChange={change} maxLength={6} inputMode="numeric" placeholder="6-digit pincode" required />
                      {pinCheck.loading && (
                        <span className="checkout-pin-status checking">Checking delivery availability…</span>
                      )}
                      {pinCheck.result && pinCheck.result.allServiceable && (
                        <span className="checkout-pin-status ok">
                          ✓ {pinCheck.result.message}
                        </span>
                      )}
                      {pinCheck.result && !pinCheck.result.allServiceable && (
                        <span className="checkout-pin-status err">
                          ✕ {unserviceableNames.length > 0
                            ? `Not deliverable to ${address.pincode}: ${unserviceableNames.join(', ')}`
                            : pinCheck.result.message}
                        </span>
                      )}
                      {pinCheck.error && (
                        <span className="checkout-pin-status err">{pinCheck.error}</span>
                      )}
                    </label>
                  </div>

                  {user?.mobile && (
                    <div className="checkout-save-addr-row">
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={saveToProfile}
                          onChange={(e) => setSaveToProfile(e.target.checked)}
                        />
                        <span>Save this address to my profile</span>
                      </label>
                      {saveToProfile && (
                        <label className="checkbox-label" style={{ marginLeft: 20 }}>
                          <input
                            type="checkbox"
                            checked={makeDefault}
                            onChange={(e) => setMakeDefault(e.target.checked)}
                          />
                          <span>Set as default address</span>
                        </label>
                      )}
                    </div>
                  )}

                  {error && <p className="form-error">{error}</p>}
                  <button type="submit" className="btn btn-success">Continue to Review</button>
                </form>
              )}
            </div>
          ) : (
            <div className="review-box">
              <h3>Review Your Order</h3>
              <div className="review-address">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <strong>{address.name}</strong> • {address.mobile}<br />
                    {address.line1}{address.line2 ? ', ' + address.line2 : ''}<br />
                    {address.city}, {address.state} {address.pincode}
                  </div>
                  <button className="link-btn" onClick={() => setStep(1)} style={{ fontWeight: 700 }}>
                    Change Address
                  </button>
                </div>
              </div>

              <div className="review-items">
                {items.map((i) => (
                  <div className="review-item" key={i.productId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                      <div style={{ width: 44, height: 44, minWidth: 44, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)', background: '#f8faf8', flexShrink: 0 }}>
                        <ProductImage src={i.imageUrl} alt={i.name} fallbackText="Item" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--navy)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.name}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Qty: {i.quantity} • {money(i.price)} each</div>
                      </div>
                    </div>
                    <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{money(i.price * i.quantity)}</span>
                  </div>
                ))}
              </div>

              {error && <p className="form-error">{error}</p>}
              <button className="btn btn-success btn-block" onClick={pay} disabled={busy}>
                {busy ? 'PROCESSING...' : `PAY ${money(total)}`}
              </button>
              <p className="summary-note">🔒 100% Secure payment. Encrypted transaction.</p>
            </div>
          )}
        </section>

        <aside className="cart-summary">
          <h3>Order Summary</h3>
          <div className="summary-row"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          {pinCheck.result?.allServiceable && pinCheck.result.estimatedDeliveryDate && (
            <div className="summary-row cart-eta-row">
              <span>Est. Delivery</span>
              <span>{pinCheck.result.estimatedDeliveryDate}</span>
            </div>
          )}
          <div className="summary-row"><span>Delivery</span><span>{delivery === 0 ? 'FREE' : money(delivery)}</span></div>
          <div className="summary-divider" />
          <div className="summary-row total"><span>Payable</span><span>{money(total)}</span></div>
        </aside>
      </div>
    </Layout>
  )
}
