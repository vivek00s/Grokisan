import { useEffect, useState, useCallback, useMemo } from 'react'
import AdminLayout from '../../components/AdminLayout'
import {
  EyeIcon, EditIcon, CheckIcon, XIcon, PowerIcon, RefreshIcon,
  BarChartIcon, ShieldCheckIcon, AlertCircleIcon,
} from '../../components/Icons'
import {
  listSellers, sellerCounts, getSellerDetail,
  approveSeller, rejectSeller, deactivateSeller, reactivateSeller, updateSellerDetails,
} from '../../services/adminService'
import { adminRegisterSellerPickup } from '../../services/deliveryService'
import './AdminSellers.css'

const STATUS_FILTER_OPTS = [
  { value: 'ALL', label: 'All Sellers' },
  { value: 'PENDING', label: 'Pending Sellers' },
  { value: 'REJECTED', label: 'Rejected Sellers' },
  { value: 'ACTIVE', label: 'Active Sellers (Live)' },
]

const PAGE_SIZES = [10, 20, 50, 100]

function fmtDate(s) { return s ? new Date(s).toLocaleDateString('en-IN') : '—' }

export default function AdminSellers() {
  const [rows, setRows] = useState([])
  const [counts, setCounts] = useState({ PENDING: 0, ACTIVE: 0, REJECTED: 0, DEACTIVATED: 0 })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState(null)
  const [editSeller, setEditSeller] = useState(null)

  // Single status filter & search
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [searchDraft, setSearchDraft] = useState('')

  // Pagination
  const [pageIndex, setPageIndex] = useState(0)
  const [pageSize, setPageSize] = useState(10)

  const load = useCallback(() => {
    setLoading(true)
    setError('')
    // Load ALL sellers and counts so single table can display and filter all statuses
    Promise.all([listSellers('ALL'), sellerCounts()])
      .then(([list, c]) => {
        setRows(Array.isArray(list) ? list : [])
        if (c) setCounts(c)
      })
      .catch((err) => setError(err?.response?.data?.message || 'Failed to load sellers.'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { setPageIndex(0) }, [statusFilter, searchDraft])

  // Filter sellers by single status filter & search query
  const filtered = useMemo(() => {
    const q = searchDraft.trim().toLowerCase()
    return rows.filter((s) => {
      if (statusFilter !== 'ALL' && (s.status || '').toUpperCase() !== statusFilter) return false
      if (!q) return true
      return [s.ownerName, s.businessName, s.email, s.phone, s.gstNumber, s.status]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(q))
    })
  }, [rows, statusFilter, searchDraft])

  const total = filtered.length
  const pageRows = filtered.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize)
  const showingFrom = total === 0 ? 0 : pageIndex * pageSize + 1
  const showingTo = Math.min(total, (pageIndex + 1) * pageSize)

  function resetFilter() {
    setStatusFilter('ALL')
    setSearchDraft('')
    setPageIndex(0)
  }

  async function act(fn, id, confirmMsg, needsReason) {
    let reason = null
    if (needsReason) {
      reason = window.prompt(confirmMsg)
      if (reason === null) return
    } else if (!window.confirm(confirmMsg)) {
      return
    }
    try {
      await (needsReason ? fn(id, reason) : fn(id))
      setDetail(null)
      load()
    } catch (err) {
      setError(err?.response?.data?.message || 'Action failed.')
    }
  }

  async function openDetail(id) {
    try {
      setDetail(await getSellerDetail(id))
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load seller details.')
    }
  }

  async function openEdit(id) {
    try {
      setEditSeller(await getSellerDetail(id))
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load seller.')
    }
  }

  function Actions({ s }) {
    return (
      <div className="mu-actions">
        <button className="mu-ibtn info" title="View details" onClick={() => openDetail(s.id)}>
          <EyeIcon size={15} />
        </button>
        <button className="mu-ibtn edit" title="Edit seller" onClick={() => openEdit(s.id)}>
          <EditIcon size={15} />
        </button>
        {s.status === 'PENDING' && (
          <>
            <button
              className="mu-ibtn ok"
              title="Approve seller"
              onClick={() => act(approveSeller, s.id, 'Approve this seller? They will be able to sign in.')}
            >
              <CheckIcon size={15} />
            </button>
            <button
              className="mu-ibtn no"
              title="Reject seller"
              onClick={() => act(rejectSeller, s.id, 'Reason for rejection:', true)}
            >
              <XIcon size={15} />
            </button>
          </>
        )}
        {s.status === 'ACTIVE' && (
          <button
            className="mu-ibtn no"
            title="Deactivate seller"
            onClick={() => act(deactivateSeller, s.id, 'Reason for deactivation:', true)}
          >
            <PowerIcon size={15} />
          </button>
        )}
        {(s.status === 'DEACTIVATED' || s.status === 'REJECTED') && (
          <button
            className="mu-ibtn ok"
            title="Reactivate seller"
            onClick={() => act(reactivateSeller, s.id, 'Reactivate this seller? They will regain access.')}
          >
            <RefreshIcon size={15} />
          </button>
        )}
      </div>
    )
  }

  return (
    <AdminLayout>
      <div className="mu-page-heading">
        <div>
          <p className="mu-eyebrow">Marketplace operations</p>
          <h1 className="admin-h1">Seller Management</h1>
          <p className="mu-page-intro">Review seller accounts, verify business credentials, and control marketplace access.</p>
        </div>
        <button className="mu-refresh" onClick={load} disabled={loading}>
          <RefreshIcon size={16} />
          {loading ? 'Refreshing…' : 'Refresh sellers'}
        </button>
      </div>

      {/* 1. Summary Cards: Exactly 3 cards (Pending, Rejected, Active) */}
      <section className="mu-overview" aria-label="Seller account summary">
        <div className="mu-stat-card pending">
          <span className="mu-stat-label">Pending Sellers</span>
          <strong className="mu-stat-value">{counts.PENDING ?? 0}</strong>
          <span className="mu-stat-subtext">Total sellers awaiting approval</span>
          <span className="mu-stat-indicator" aria-hidden="true" />
        </div>

        <div className="mu-stat-card rejected">
          <span className="mu-stat-label">Rejected Sellers</span>
          <strong className="mu-stat-value">{counts.REJECTED ?? 0}</strong>
          <span className="mu-stat-subtext">Total rejected sellers</span>
          <span className="mu-stat-indicator" aria-hidden="true" />
        </div>

        <div className="mu-stat-card active">
          <span className="mu-stat-label">Active Sellers (Live)</span>
          <strong className="mu-stat-value">{counts.ACTIVE ?? 0}</strong>
          <span className="mu-stat-subtext">Total approved and active sellers</span>
          <span className="mu-stat-indicator" aria-hidden="true" />
        </div>
      </section>

      {/* 2. Filter Bar: Single status filter dropdown + search */}
      <div className="mu-filterbar">
        <div className="mu-field">
          <label>Filter By Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {STATUS_FILTER_OPTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mu-field mu-search">
          <label>Search Sellers</label>
          <input
            placeholder="Search by owner name, company, email, phone or GST..."
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
          />
        </div>

        <div className="mu-btn-group">
          <button className="mu-btn ghost" onClick={resetFilter}>Reset</button>
        </div>
      </div>

      {error && <p className="form-error" style={{ marginTop: 14 }}>{error}</p>}

      {/* 3. Combined Seller Table displaying all seller statuses */}
      <div className="admin-table-wrap mu-table-wrap" style={{ marginTop: 18 }}>
        <table className="admin-table mu-table">
          <thead>
            <tr>
              <th>Owner Name</th>
              <th>Company Name</th>
              <th>Email</th>
              <th>Contact No.</th>
              <th>GST Number</th>
              <th>Status</th>
              <th>Verification</th>
              <th>Registered</th>
              <th className="mu-actions-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="mu-empty">Loading sellers…</td></tr>
            ) : pageRows.length === 0 ? (
              <tr><td colSpan={9} className="mu-empty">No sellers match the selected filter.</td></tr>
            ) : pageRows.map((s) => {
              const st = (s.status || '').toUpperCase()
              return (
                <tr key={s.id}>
                  <td><strong>{s.ownerName}</strong></td>
                  <td>{s.businessName || '—'}</td>
                  <td><span className="mu-email">{s.email}</span></td>
                  <td>{s.phone}</td>
                  <td><code>{s.gstNumber || '—'}</code></td>
                  <td>
                    <span className={'mu-pill ' + (st.toLowerCase())}>
                      {st === 'ACTIVE'
                        ? '● Active'
                        : st === 'PENDING'
                        ? '● Pending'
                        : st === 'REJECTED'
                        ? '● Rejected'
                        : st}
                    </span>
                  </td>
                  <td>
                    <span className={'mu-pill ' + (s.verificationStatus === 'VERIFIED' ? 'verified' : 'unverified')}>
                      {s.verificationStatus}
                    </span>
                  </td>
                  <td>{fmtDate(s.createdAt)}</td>
                  <td><Actions s={s} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="mu-pager">
        <div className="mu-pager-info">
          Showing {showingFrom} to {showingTo} of {total} entries
        </div>
        <div className="mu-pager-controls">
          <label>Rows per page:
            <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPageIndex(0) }}>
              {PAGE_SIZES.map((sz) => <option key={sz} value={sz}>{sz}</option>)}
            </select>
          </label>
          <button
            className="mu-page-btn"
            disabled={pageIndex === 0}
            onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
          >
            Previous
          </button>
          <span className="mu-page-curr">Page {pageIndex + 1} of {Math.max(1, Math.ceil(total / pageSize))}</span>
          <button
            className="mu-page-btn"
            disabled={(pageIndex + 1) * pageSize >= total}
            onClick={() => setPageIndex((i) => i + 1)}
          >
            Next
          </button>
        </div>
      </div>

      {/* 4. Seller Analytics – Attractive & Responsive Bar Chart below the seller table */}
      <SellerAnalyticsChart counts={counts} />

      {/* Modals */}
      {detail && <DetailModal detail={detail} onClose={() => setDetail(null)} onAction={act} />}
      {editSeller && (
        <EditModal
          seller={editSeller}
          onClose={() => setEditSeller(null)}
          onSaved={() => { setEditSeller(null); load() }}
          onError={setError}
        />
      )}
    </AdminLayout>
  )
}

// ---- Seller Analytics Bar Chart Component ----
function SellerAnalyticsChart({ counts }) {
  const pending = counts.PENDING || 0
  const rejected = counts.REJECTED || 0
  const active = counts.ACTIVE || 0
  const total = pending + rejected + active

  const maxVal = Math.max(pending, rejected, active, 1)

  const items = [
    {
      id: 'pending',
      label: 'Pending Sellers',
      desc: 'Awaiting admin review',
      count: pending,
      pct: total > 0 ? ((pending / total) * 100).toFixed(1) : '0.0',
      color: '#f59e0b',
      grad: 'linear-gradient(180deg, #fbbf24 0%, #d97706 100%)',
      badgeBg: '#fef3c7',
      badgeColor: '#b45309',
      icon: '⏳',
    },
    {
      id: 'rejected',
      label: 'Rejected Sellers',
      desc: 'Application rejected',
      count: rejected,
      pct: total > 0 ? ((rejected / total) * 100).toFixed(1) : '0.0',
      color: '#ef4444',
      grad: 'linear-gradient(180deg, #f87171 0%, #dc2626 100%)',
      badgeBg: '#fee2e2',
      badgeColor: '#b91c1c',
      icon: '✕',
    },
    {
      id: 'active',
      label: 'Active Sellers (Live)',
      desc: 'Approved & active on store',
      count: active,
      pct: total > 0 ? ((active / total) * 100).toFixed(1) : '0.0',
      color: '#10b981',
      grad: 'linear-gradient(180deg, #34d399 0%, #059669 100%)',
      badgeBg: '#d1fae5',
      badgeColor: '#047857',
      icon: '✓',
    },
  ]

  return (
    <section className="seller-chart-card" aria-label="Seller Analytics">
      <div className="seller-chart-head">
        <div className="seller-chart-title-wrap">
          <div className="seller-chart-icon-box">
            <BarChartIcon size={20} />
          </div>
          <div>
            <h3 className="seller-chart-title">Seller Status Analytics</h3>
            <p className="seller-chart-sub">Visual breakdown of registered seller accounts by review status</p>
          </div>
        </div>
        <div className="seller-chart-badge">
          <span>Total Evaluated:</span> <strong>{total} Sellers</strong>
        </div>
      </div>

      {/* Proportional Strip Bar */}
      <div className="seller-strip-wrap">
        <div className="seller-strip-bar">
          {items.map((it) => (
            <div
              key={it.id}
              className="seller-strip-seg"
              style={{
                width: `${it.pct}%`,
                background: it.color,
                display: it.count > 0 ? 'block' : 'none',
              }}
              title={`${it.label}: ${it.count} (${it.pct}%)`}
            />
          ))}
        </div>
        <div className="seller-strip-legend">
          {items.map((it) => (
            <div key={it.id} className="seller-legend-item">
              <span className="seller-legend-dot" style={{ background: it.color }} />
              <span className="seller-legend-name">{it.label}</span>
              <strong className="seller-legend-pct">{it.pct}%</strong>
              <span className="seller-legend-count">({it.count})</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Responsive Vertical Bar Chart */}
      <div className="seller-bars-container">
        <div className="seller-bars-grid">
          {items.map((it) => {
            // Bar height relative to maximum category value (min 20px, max 180px)
            const barHeight = maxVal > 0 ? Math.round((it.count / maxVal) * 160) : 0
            const displayHeight = Math.max(barHeight, it.count > 0 ? 32 : 12)

            return (
              <div key={it.id} className="seller-bar-col">
                <div className="seller-bar-track">
                  {/* Floating count pill */}
                  <div
                    className="seller-bar-val-pill"
                    style={{
                      background: it.badgeBg,
                      color: it.badgeColor,
                      border: `1px solid ${it.color}40`,
                    }}
                  >
                    <span>{it.icon}</span>
                    <strong>{it.count}</strong>
                    <span className="seller-bar-val-pct">({it.pct}%)</span>
                  </div>

                  {/* Dynamic Filled Bar */}
                  <div
                    className="seller-bar-fill"
                    style={{
                      height: `${displayHeight}px`,
                      background: it.grad,
                      boxShadow: `0 4px 14px ${it.color}35`,
                    }}
                  />
                </div>

                {/* Bar Labels below */}
                <div className="seller-bar-label-box">
                  <div className="seller-bar-title" style={{ color: it.badgeColor }}>
                    {it.label}
                  </div>
                  <div className="seller-bar-desc">{it.desc}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Key Metric Summary Cards */}
      <div className="seller-chart-kpis">
        <div className="seller-kpi-chip">
          <span className="seller-kpi-label">Active Approval Rate</span>
          <strong className="seller-kpi-val green">
            {total > 0 ? ((active / total) * 100).toFixed(0) : 0}%
          </strong>
        </div>
        <div className="seller-kpi-chip">
          <span className="seller-kpi-label">Pending Review Queue</span>
          <strong className="seller-kpi-val amber">
            {total > 0 ? ((pending / total) * 100).toFixed(0) : 0}%
          </strong>
        </div>
        <div className="seller-kpi-chip">
          <span className="seller-kpi-label">Rejection Ratio</span>
          <strong className="seller-kpi-val red">
            {total > 0 ? ((rejected / total) * 100).toFixed(0) : 0}%
          </strong>
        </div>
      </div>
    </section>
  )
}

// ---- View popup: everything the seller submitted + documents ----
function DetailModal({ detail, onClose, onAction }) {
  return (
    <div className="mu-modal-overlay" onClick={onClose}>
      <div className="mu-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mu-modal-head">
          <h3>{detail.businessName || detail.ownerName}</h3>
          <button className="mu-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="mu-modal-body">
          <dl className="mu-dl">
            <dt>Company Name</dt><dd><strong>{detail.businessName || '—'}</strong></dd>
            <dt>Contact Person</dt><dd>{detail.ownerName}</dd>
            <dt>Username</dt><dd>{detail.username || '—'}</dd>
            <dt>Email</dt><dd>{detail.email}</dd>
            <dt>Contact No.</dt><dd>{detail.phone}</dd>
            <dt>Company Address</dt><dd>{detail.businessAddress || '—'}</dd>
            <dt>Pickup Location</dt><dd>{detail.pickupLocation || `seller_${detail.id}`} ({detail.pickupPincode || 'pincode missing'})</dd>
            <dt>Courier Pickup Status</dt><dd>
              <span className={'mu-pill ' + (detail.shiprocketPickupRegistered ? 'verified' : 'unverified')}>
                {detail.shiprocketPickupRegistered ? 'REGISTERED' : 'NOT REGISTERED'}
              </span>
              {detail.shiprocketPickupError && <div style={{ fontSize: 11.5, color: '#b91c1c', marginTop: 4 }}>{detail.shiprocketPickupError}</div>}
            </dd>
            <dt>GST Number</dt><dd>{detail.gstNumber || '—'}</dd>
            <dt>License Number</dt><dd>{detail.licenseNumber || '—'}</dd>
            <dt>Aadhaar</dt><dd>{detail.aadhaarLast4 ? `•••• •••• ${detail.aadhaarLast4}` : '—'}</dd>
            <dt>Verification</dt><dd><span className={'mu-pill ' + (detail.verificationStatus === 'VERIFIED' ? 'verified' : 'unverified')}>{detail.verificationStatus}</span></dd>
            <dt>Status</dt><dd><span className={'mu-pill ' + (detail.status || '').toLowerCase()}>{detail.status}</span></dd>
            {detail.rejectReason && <><dt>Reject Reason</dt><dd>{detail.rejectReason}</dd></>}
          </dl>
          <div className="mu-docs">
            <h4>Submitted Documents (AgriBegri Verification)</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
              {detail.catalogueDocUrl ? (
                <a href={detail.catalogueDocUrl} target="_blank" rel="noreferrer" style={{ color: '#2e7d32', fontWeight: 600 }}>
                  📄 Product Catalogue / Brochure ↗
                </a>
              ) : <span style={{ color: '#94a3b8' }}>• No Product Catalogue submitted</span>}

              {detail.priceListDocUrl ? (
                <a href={detail.priceListDocUrl} target="_blank" rel="noreferrer" style={{ color: '#2e7d32', fontWeight: 600 }}>
                  📊 Price List Document ↗
                </a>
              ) : <span style={{ color: '#94a3b8' }}>• No Price List submitted</span>}

              {detail.licenseDocUrl ? (
                <a href={detail.licenseDocUrl} target="_blank" rel="noreferrer" style={{ color: '#2e7d32', fontWeight: 600 }}>
                  📜 Manufacturing / Sale Permission / Distribution License ↗
                </a>
              ) : <span style={{ color: '#94a3b8' }}>• No License document submitted</span>}

              {detail.gstDocUrl ? (
                <a href={detail.gstDocUrl} target="_blank" rel="noreferrer" style={{ color: '#2e7d32', fontWeight: 600 }}>
                  📑 GST Certificate ↗
                </a>
              ) : null}

              {detail.aadhaarDocUrl ? (
                <a href={detail.aadhaarDocUrl} target="_blank" rel="noreferrer" style={{ color: '#2e7d32', fontWeight: 600 }}>
                  🔒 Aadhaar Document ↗
                </a>
              ) : null}
            </div>
          </div>
        </div>
        <div className="mu-modal-foot">
          {detail.status === 'PENDING' && <>
            <button className="mu-btn primary" onClick={() => onAction(approveSeller, detail.id, 'Approve this seller?')}>Approve</button>
            <button className="mu-btn ghost" onClick={() => onAction(rejectSeller, detail.id, 'Reason for rejection:', true)}>Reject</button>
          </>}
          {detail.status === 'ACTIVE' && <button className="mu-btn primary" onClick={() => onAction(adminRegisterSellerPickup, detail.id, 'Register / retry this seller pickup warehouse with the delivery provider?')}>{detail.shiprocketPickupRegistered ? 'Re-sync Pickup' : 'Register Pickup'}</button>}
          {detail.status === 'ACTIVE' && <button className="mu-btn ghost" onClick={() => onAction(deactivateSeller, detail.id, 'Reason for deactivation:', true)}>Deactivate</button>}
          {(detail.status === 'DEACTIVATED' || detail.status === 'REJECTED') && <button className="mu-btn primary" onClick={() => onAction(reactivateSeller, detail.id, 'Reactivate this seller?')}>Reactivate</button>}
        </div>
      </div>
    </div>
  )
}

// ---- Edit modal: admin edits details + verification ----
function EditModal({ seller, onClose, onSaved, onError }) {
  const [f, setF] = useState({
    ownerName: seller.ownerName || '', phone: seller.phone || '', altEmail: seller.altEmail || '',
    businessName: seller.businessName || '', businessAddress: seller.businessAddress || '',
    pickupAddress: seller.pickupAddress || '', pickupCity: seller.pickupCity || '',
    pickupState: seller.pickupState || '', pickupPincode: seller.pickupPincode || '', pickupPhone: seller.pickupPhone || '',
    gstNumber: seller.gstNumber || '', licenseNumber: seller.licenseNumber || '',
    verificationStatus: seller.verificationStatus || 'UNVERIFIED',
  })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  async function save() {
    setBusy(true)
    try { await updateSellerDetails(seller.id, f); onSaved() }
    catch (err) { onError(err?.response?.data?.message || 'Save failed.'); setBusy(false) }
  }

  return (
    <div className="mu-modal-overlay" onClick={onClose}>
      <div className="mu-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mu-modal-head">
          <h3>Edit Seller — {seller.email}</h3>
          <button className="mu-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="mu-modal-body">
          <div className="mu-edit-grid">
            <label>Contact Person<input value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} /></label>
            <label>Contact No.<input value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={10} /></label>
            <label>Alternate Email<input value={f.altEmail} onChange={(e) => set('altEmail', e.target.value)} /></label>
            <label>Company Name<input value={f.businessName} onChange={(e) => set('businessName', e.target.value)} /></label>
            <label className="mu-full">Company Address<input value={f.businessAddress} onChange={(e) => set('businessAddress', e.target.value)} /></label>
            <label className="mu-full">Pickup Warehouse Address<input value={f.pickupAddress} onChange={(e) => set('pickupAddress', e.target.value)} placeholder="Leave blank to use Company Address" /></label>
            <label>Pickup City<input value={f.pickupCity} onChange={(e) => set('pickupCity', e.target.value)} /></label>
            <label>Pickup State<input value={f.pickupState} onChange={(e) => set('pickupState', e.target.value)} /></label>
            <label>Pickup Pincode<input value={f.pickupPincode} onChange={(e) => set('pickupPincode', e.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} /></label>
            <label>Pickup Phone<input value={f.pickupPhone} onChange={(e) => set('pickupPhone', e.target.value.replace(/\D/g, '').slice(0, 10))} maxLength={10} /></label>
            <label>GST Number<input value={f.gstNumber} onChange={(e) => set('gstNumber', e.target.value)} maxLength={15} /></label>
            <label>License Number<input value={f.licenseNumber} onChange={(e) => set('licenseNumber', e.target.value)} /></label>
            <label>Verification
              <select value={f.verificationStatus} onChange={(e) => set('verificationStatus', e.target.value)}>
                <option value="UNVERIFIED">Unverified</option>
                <option value="VERIFIED">Verified</option>
              </select>
            </label>
          </div>
          <p className="mu-note">🔒 Email and Aadhaar are not editable here (identity fields).</p>
        </div>
        <div className="mu-modal-foot">
          <button className="mu-btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</button>
          <button className="mu-btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
