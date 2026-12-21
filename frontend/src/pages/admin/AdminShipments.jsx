import { useEffect, useState } from 'react'
import AdminLayout from '../../components/AdminLayout'
import { listAdminShipments, adminShipmentAction } from '../../services/deliveryService'

export default function AdminShipments() {
  const [shipments, setShipments] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyPkg, setBusyPkg] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function load() {
    setLoading(true)
    setError('')
    listAdminShipments()
      .then((data) => setShipments(Array.isArray(data) ? data : []))
      .catch((err) => setError(err?.response?.data?.message || 'Could not load shipments.'))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  async function runAction(pkg, action, label) {
    setError('')
    setNotice('')
    let body = null
    if (action === 'cancel') {
      const reason = window.prompt(`Reason for cancelling shipment ${pkg}?`, 'Admin cancelled')
      if (reason === null) return
      body = { reason }
    }
    setBusyPkg(`${pkg}:${action}`)
    try {
      const updated = await adminShipmentAction(pkg, action, body)
      setShipments((prev) => prev.map((s) => (s.packageNumber === pkg ? updated : s)))
      setNotice(`${label} completed for ${pkg}.`)
    } catch (err) {
      setError(err?.response?.data?.message || `${label} failed.`)
    } finally {
      setBusyPkg('')
    }
  }

  return (
    <AdminLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div>
          <h1 className="admin-h1" style={{ marginBottom: 4 }}>Shipments &amp; Fulfillment</h1>
          <p style={{ color: '#64748b', fontSize: 13.5, margin: 0 }}>
            Monitor all platform and seller shipments, retry dispatch, schedule courier pickups, print labels/manifests, or cancel packages.
          </p>
        </div>
        <button className="btn btn-ghost" onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : '↻ Refresh'}
        </button>
      </div>

      {error && <p className="form-error">{error}</p>}
      {notice && <div style={{ padding: '10px 14px', background: '#eafaf1', color: '#166534', borderRadius: 8, marginBottom: 12, fontSize: 13.5 }}>{notice}</div>}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Package / Order</th>
              <th>Seller / Pickup</th>
              <th>Customer</th>
              <th>Payment</th>
              <th>Weight / Size</th>
              <th>Courier / AWB</th>
              <th>Status</th>
              <th>Docs</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {!loading && shipments.length === 0 && (
              <tr><td colSpan={9} className="admin-empty">No shipments yet.</td></tr>
            )}
            {shipments.map((s) => {
              const cancelled = s.deliveryStatus === 'CANCELLED'
              const delivered = s.deliveryStatus === 'DELIVERED'
              const dispatched = Boolean(s.shipmentId)
              return (
                <tr key={s.packageNumber}>
                  <td>
                    <strong>{s.packageNumber}</strong>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>Order #{s.orderNumber}</div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>
                    <div>{s.sellerName || 'GrowKisan Store'}</div>
                    <div style={{ color: '#64748b' }}>{s.pickupLocation} ({s.pickupPincode})</div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>
                    <div>{s.customerName || '—'}</div>
                    <div style={{ color: '#64748b' }}>{s.customerCity} {s.customerPincode}</div>
                  </td>
                  <td>
                    <span className="stock-pill" style={{ background: s.paymentMethod === 'COD' ? '#fef3c7' : '#dcfce7', color: s.paymentMethod === 'COD' ? '#92400e' : '#166534' }}>
                      {s.paymentMethod || 'ONLINE'}
                    </span>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {s.weightKg ? `${s.weightKg} kg` : '—'}
                    {s.lengthCm && s.breadthCm && s.heightCm && (
                      <div style={{ color: '#64748b' }}>{s.lengthCm}×{s.breadthCm}×{s.heightCm} cm</div>
                    )}
                  </td>
                  <td style={{ fontSize: 12.5 }}>
                    <div>{s.courierName || 'Pending'}</div>
                    <div style={{ color: '#64748b' }}>{s.awbCode || '—'}</div>
                    {s.dispatchError && !s.awbCode && (
                      <div style={{ color: '#b91c1c', fontSize: 11, maxWidth: 160 }}>{s.dispatchError}</div>
                    )}
                  </td>
                  <td>
                    <span className={'approval-pill ' + (delivered ? 'approved' : cancelled ? 'rejected' : 'pending')}>
                      {String(s.deliveryStatus || 'CONFIRMED').replace(/_/g, ' ')}
                    </span>
                    {s.pickupScheduledAt && (
                      <div style={{ fontSize: 11, color: '#166534', marginTop: 4 }}>Pickup: {s.pickupScheduledAt}</div>
                    )}
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {s.labelUrl && <div><a href={s.labelUrl} target="_blank" rel="noreferrer">Label ↗</a></div>}
                    {s.manifestUrl && <div><a href={s.manifestUrl} target="_blank" rel="noreferrer">Manifest ↗</a></div>}
                    {s.invoiceUrl && <div><a href={s.invoiceUrl} target="_blank" rel="noreferrer">Invoice ↗</a></div>}
                    {s.trackingUrl && <div><a href={s.trackingUrl} target="_blank" rel="noreferrer">Track ↗</a></div>}
                    {!s.labelUrl && !s.manifestUrl && !s.invoiceUrl && !s.trackingUrl && '—'}
                  </td>
                  <td className="admin-row-actions" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {!cancelled && !delivered && !s.awbCode && (
                      <button disabled={Boolean(busyPkg)} onClick={() => runAction(s.packageNumber, 'retry-dispatch', 'Dispatch')}>
                        Retry Dispatch
                      </button>
                    )}
                    {!cancelled && !delivered && dispatched && (
                      <>
                        <button disabled={Boolean(busyPkg)} onClick={() => runAction(s.packageNumber, 'pickup', 'Pickup scheduled')}>
                          Pickup
                        </button>
                        <button disabled={Boolean(busyPkg)} onClick={() => runAction(s.packageNumber, 'label', 'Label generated')}>
                          Label
                        </button>
                        <button disabled={Boolean(busyPkg)} onClick={() => runAction(s.packageNumber, 'manifest', 'Manifest generated')}>
                          Manifest
                        </button>
                        <button disabled={Boolean(busyPkg)} onClick={() => runAction(s.packageNumber, 'invoice', 'Invoice generated')}>
                          Invoice
                        </button>
                        <button className="danger" disabled={Boolean(busyPkg)} onClick={() => runAction(s.packageNumber, 'cancel', 'Cancellation')}>
                          Cancel
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </AdminLayout>
  )
}
