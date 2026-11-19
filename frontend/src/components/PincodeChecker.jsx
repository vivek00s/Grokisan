import { useEffect, useState } from 'react'
import { LocationPinIcon, IndiaFlagIcon } from './Icons'
import {
  checkPincodeServiceability,
  getSavedPincode,
  isValidPincode,
  savePincode,
} from '../services/deliveryService'

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

export default function PincodeChecker({ productId = null, subtotal = null, compact = false }) {
  const [pincode, setPincode] = useState(getSavedPincode())
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const saved = getSavedPincode()
    if (!saved) return
    let cancelled = false
    setLoading(true)
    setError('')
    checkPincodeServiceability({ pincode: saved, productId, subtotal })
      .then((res) => {
        if (!cancelled) setResult(res)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [productId, subtotal])

  async function handleCheck(e) {
    e.preventDefault()
    setError('')
    setResult(null)
    const clean = pincode.replace(/\D/g, '')
    setPincode(clean)
    if (!isValidPincode(clean)) {
      setError('Please enter a valid 6-digit Indian pincode.')
      return
    }
    setLoading(true)
    try {
      const res = await checkPincodeServiceability({ pincode: clean, productId, subtotal })
      setResult(res)
      savePincode(clean)
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not check delivery availability.')
    } finally {
      setLoading(false)
    }
  }

    return (
    <div className={compact ? 'pd-delivery-box compact' : 'pd-delivery-box'}>
      <h4 className="pd-delivery-heading">
        <LocationPinIcon size={19} />
        <span>Delivery Location</span>
      </h4>
      <form className="pd-delivery-form" onSubmit={handleCheck}>
        <div className="pd-delivery-input-group">
          <div className="pd-delivery-country-prefix" title="Delivery in India only">
            <IndiaFlagIcon />
            <span className="pd-country-code">IND</span>
          </div>
          <div className="pd-delivery-divider" aria-hidden="true" />
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="Enter pincode, locality, etc"
            value={pincode}
            onChange={(e) => {
              setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))
              setError('')
            }}
          />
          <button type="submit" className="btn btn-primary pd-delivery-check-btn" disabled={loading}>
            {loading ? 'Checking…' : 'Check'}
          </button>
        </div>
      </form>

      {error && <p className="pd-delivery-err">{error}</p>}

      {result && (
        result.serviceable ? (
          <div className="pd-delivery-result pd-delivery-ok">
            <div className="pd-delivery-title">
              ✓ Delivery available{result.city ? ` to ${result.city}` : ''} ({result.pincode})
            </div>
            <div className="pd-delivery-meta">
              <span>
                🚚 {result.estimatedDeliveryDate
                  ? `Estimated delivery by ${result.estimatedDeliveryDate}`
                  : `Delivery in ${result.estimatedDays} days`}
                {result.estimatedDays ? ` (${result.estimatedDays} day${result.estimatedDays > 1 ? 's' : ''})` : ''}
              </span>
              <span>
                💵 Shipping:{' '}
                {result.freeDelivery || Number(result.shippingCharge || 0) === 0
                  ? <strong>FREE</strong>
                  : <strong>{money(result.shippingCharge)}</strong>}
              </span>
              <span>
                💳 {result.codAvailable ? 'Cash on Delivery available' : 'Prepaid delivery only'}
              </span>
            </div>
          </div>
        ) : (
          <p className="pd-delivery-err">
            {result.message || `Delivery is not available to pincode ${result.pincode}.`}
          </p>
        )
      )}
    </div>
  )
}
