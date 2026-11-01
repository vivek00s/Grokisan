import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SellerLayout from '../../../components/SellerLayout'
import { BarChartIcon } from '../../../components/Icons'
import { getSellerDashboard } from './api'
import { clearSeller } from '../../../utils/sellerAuth'
import './style.css'

function money(v) { return '₹' + Number(v || 0).toLocaleString('en-IN') }

export default function SellerDashboard() {
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    getSellerDashboard()
      .then(setStats)
      .catch((err) => {
        const msg = err?.response?.data?.message || 'Could not load dashboard.'
        // If the backend says the account is no longer active, force re-login.
        if (err?.response?.status === 403 || /not active|authorization/i.test(msg)) {
          clearSeller()
          navigate('/seller/login', { replace: true })
          return
        }
        setError(msg)
      })
  }, [navigate])

  const totalProducts = stats?.totalProducts ?? 0
  const totalLive = stats?.liveProducts ?? stats?.activeProducts ?? 0
  const totalPending = stats?.pendingProducts ?? stats?.pendingApprovals ?? 0
  const totalRejected = stats?.rejectedProducts ?? 0

  return (
    <SellerLayout>
      <h1 className="seller-h1">Dashboard</h1>
      {error && <p className="form-error">{error}</p>}

      {/* 1. Four Summary Cards at the top of the Seller Dashboard */}
      <div className="seller-cards">
        <div className="seller-card">
          <span className="seller-card-label">Total Products</span>
          <span className="seller-card-value dark">{totalProducts}</span>
          <span className="seller-card-subtext">Catalog items submitted</span>
        </div>
        <div className="seller-card">
          <span className="seller-card-label">Total Live</span>
          <span className="seller-card-value green">{totalLive}</span>
          <span className="seller-card-subtext">Approved & visible to buyers</span>
        </div>
        <div className="seller-card">
          <span className="seller-card-label">Total Pending</span>
          <span className="seller-card-value orange">{totalPending}</span>
          <span className="seller-card-subtext">Awaiting admin quality review</span>
        </div>
        <div className="seller-card">
          <span className="seller-card-label">Total Rejected</span>
          <span className="seller-card-value red">{totalRejected}</span>
          <span className="seller-card-subtext">Need corrections & resubmission</span>
        </div>
      </div>

      <div className="seller-actions">
        <button className="btn btn-success" onClick={() => navigate('/seller/products')}>
          Manage Products →
        </button>
      </div>

      {/* 2. Recent Products Table */}
      <h3 className="seller-subhead">Recent Products</h3>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(!stats || stats.recentProducts?.length === 0) && (
              <tr><td colSpan={4} className="admin-empty">No products yet. Add your first product.</td></tr>
            )}
            {stats?.recentProducts?.map((p) => {
              const approval = p.approvalStatus || 'PENDING'
              return (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong></td>
                  <td>{money(p.effectivePrice ?? p.price)}</td>
                  <td>{p.stockQuantity > 0 ? p.stockQuantity : <span className="stock-pill out">Out</span>}</td>
                  <td>
                    {approval === 'APPROVED' ? (
                      p.stockQuantity > 0 ? (
                        <span className="approval-pill approved" style={{ background: '#eafaf1', color: '#27ae60', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 12 }}>
                          ● Live
                        </span>
                      ) : (
                        <span className="stock-pill out">Out of stock</span>
                      )
                    ) : approval === 'REJECTED' ? (
                      <span className="approval-pill rejected" style={{ background: '#fdecea', color: '#c0392b', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 12 }}>
                        ● Rejected
                      </span>
                    ) : (
                      <span className="approval-pill pending" style={{ background: '#fef9e7', color: '#d35400', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 12 }}>
                        ● Pending Review
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* 3. Product Status Analytics Graph (After Table) */}
      <SellerProductGraph
        total={totalProducts}
        live={totalLive}
        pending={totalPending}
        rejected={totalRejected}
      />
    </SellerLayout>
  )
}

// ---- Seller Product Status Graph Component ----
function SellerProductGraph({ total, live, pending, rejected }) {
  const evaluatedTotal = Math.max(total, live + pending + rejected, 1)
  const maxVal = Math.max(live, pending, rejected, 1)

  const items = [
    {
      id: 'live',
      label: 'Total Live',
      desc: 'Approved & live on buyer store',
      count: live,
      pct: total > 0 ? ((live / total) * 100).toFixed(1) : '0.0',
      color: '#16a34a',
      grad: 'linear-gradient(180deg, #34d399 0%, #15803d 100%)',
      badgeBg: '#dcfce7',
      badgeColor: '#166534',
      icon: '✓',
    },
    {
      id: 'pending',
      label: 'Total Pending',
      desc: 'Awaiting admin quality approval',
      count: pending,
      pct: total > 0 ? ((pending / total) * 100).toFixed(1) : '0.0',
      color: '#d97706',
      grad: 'linear-gradient(180deg, #fbbf24 0%, #b45309 100%)',
      badgeBg: '#fef3c7',
      badgeColor: '#92400e',
      icon: '⏳',
    },
    {
      id: 'rejected',
      label: 'Total Rejected',
      desc: 'Rejected – requires corrections',
      count: rejected,
      pct: total > 0 ? ((rejected / total) * 100).toFixed(1) : '0.0',
      color: '#dc2626',
      grad: 'linear-gradient(180deg, #f87171 0%, #b91c1c 100%)',
      badgeBg: '#fee2e2',
      badgeColor: '#991b1b',
      icon: '✕',
    },
  ]

  return (
    <section className="seller-graph-card" aria-label="Seller Product Analytics">
      <div className="seller-graph-head">
        <div className="seller-graph-title-box">
          <div className="seller-graph-icon">
            <BarChartIcon size={20} />
          </div>
          <div>
            <h3 className="seller-graph-title">Product Quality & Approval Distribution</h3>
            <p className="seller-graph-sub">Visual breakdown of your submitted products across review stages</p>
          </div>
        </div>
        <div className="seller-graph-badge">
          Catalog Total: <strong>{total} Product{total !== 1 ? 's' : ''}</strong>
        </div>
      </div>

      {/* Proportional Strip Bar */}
      <div className="seller-ratio-strip">
        <div className="seller-strip-track">
          {items.map((it) => (
            <div
              key={it.id}
              className="seller-strip-part"
              style={{
                width: `${it.pct}%`,
                background: it.color,
                display: it.count > 0 ? 'block' : 'none',
              }}
              title={`${it.label}: ${it.count} (${it.pct}%)`}
            />
          ))}
        </div>
        <div className="seller-strip-legend-box">
          {items.map((it) => (
            <div key={it.id} className="seller-legend-chip">
              <span className="seller-legend-dot" style={{ background: it.color }} />
              <span>{it.label}:</span>
              <strong>{it.count}</strong>
              <span style={{ color: '#637365' }}>({it.pct}%)</span>
            </div>
          ))}
        </div>
      </div>

      {/* Modern Vertical Column Bar Chart */}
      <div className="seller-graph-bars">
        <div className="seller-graph-cols">
          {items.map((it) => {
            const barHeight = maxVal > 0 ? Math.round((it.count / maxVal) * 140) : 0
            const displayHeight = Math.max(barHeight, it.count > 0 ? 32 : 12)

            return (
              <div key={it.id} className="seller-graph-col">
                <div className="seller-col-track">
                  {/* Floating Pill on top of bar */}
                  <div
                    className="seller-col-pill"
                    style={{
                      background: it.badgeBg,
                      color: it.badgeColor,
                      border: `1px solid ${it.color}40`,
                    }}
                  >
                    <span>{it.icon}</span>
                    <strong>{it.count}</strong>
                    <span>({it.pct}%)</span>
                  </div>

                  {/* Filled Bar */}
                  <div
                    className="seller-col-bar"
                    style={{
                      height: `${displayHeight}px`,
                      background: it.grad,
                      boxShadow: `0 4px 14px ${it.color}35`,
                    }}
                  />
                </div>

                {/* Column Labels */}
                <div className="seller-col-label-wrap">
                  <div className="seller-col-name" style={{ color: it.badgeColor }}>
                    {it.label}
                  </div>
                  <div className="seller-col-sub">{it.desc}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="seller-graph-chips">
        <div className="seller-insight-chip">
          <span className="seller-insight-title">Live Marketplace Share</span>
          <strong className="seller-insight-val green">
            {total > 0 ? ((live / total) * 100).toFixed(0) : 0}%
          </strong>
        </div>
        <div className="seller-insight-chip">
          <span className="seller-insight-title">Under Review (Pending)</span>
          <strong className="seller-insight-val amber">
            {total > 0 ? ((pending / total) * 100).toFixed(0) : 0}%
          </strong>
        </div>
        <div className="seller-insight-chip">
          <span className="seller-insight-title">Rejection / Fix Needed</span>
          <strong className="seller-insight-val red">
            {total > 0 ? ((rejected / total) * 100).toFixed(0) : 0}%
          </strong>
        </div>
      </div>
    </section>
  )
}
