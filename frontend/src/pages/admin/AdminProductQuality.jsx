import FarmerVideoPlayer from '../../components/FarmerVideoPlayer'
import { useCallback, useEffect, useMemo, useState } from 'react'
import AdminLayout from '../../components/AdminLayout'
import ProductImage from '../../components/ProductImage'
import {
  EyeIcon,
  CheckIcon,
  XIcon,
  RefreshIcon,
  AlertCircleIcon,
  ImageIcon,
} from '../../components/Icons'
import { listAllProductsAdmin, reviewSellerProduct } from '../../services/adminService'
import './AdminProductQuality.css'

const STATUS_TABS = [
  { key: 'PENDING', label: 'Pending review' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'ALL', label: 'All Products' },
]

const QUICK_REASONS = [
  'Missing or low-resolution product image',
  'Incomplete product specifications or description',
  'Incorrect or unrealistic MRP / price',
  'Unverified brand or duplicate product listing',
  'Agricultural compliance / licensing details required',
]

function money(value) {
  return '₹' + Number(value || 0).toLocaleString('en-IN')
}

function fmtDate(d) {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return String(d)
  }
}

export default function AdminProductQuality() {
  const [products, setProducts] = useState([])
  const [tab, setTab] = useState('PENDING')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [imageLoadStatus, setImageLoadStatus] = useState({})

  // Modals state
  const [reviewModalProduct, setReviewModalProduct] = useState(null)
  const [modalPreviewImg, setModalPreviewImg] = useState('')

  useEffect(() => {
    if (reviewModalProduct?.imageUrl) {
      setModalPreviewImg(reviewModalProduct.imageUrl)
    } else {
      setModalPreviewImg('')
    }
  }, [reviewModalProduct])

  const modalGalleryImages = useMemo(() => {
    if (!reviewModalProduct) return []
    const list = []
    if (reviewModalProduct.images) {
      try {
        const p = JSON.parse(reviewModalProduct.images)
        if (Array.isArray(p)) list.push(...p)
      } catch {
        list.push(...String(reviewModalProduct.images).split(',').map((s) => s.trim()).filter(Boolean))
      }
    }
    if (reviewModalProduct.imageUrl && !list.includes(reviewModalProduct.imageUrl)) {
      list.unshift(reviewModalProduct.imageUrl)
    }
    return [...new Set(list.filter(Boolean))]
  }, [reviewModalProduct])
  const [rejectModalProduct, setRejectModalProduct] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [rejectError, setRejectError] = useState('')

  // Draft filters
  const [filterStatus, setFilterStatus] = useState('ALL')
  const [filterCategory, setFilterCategory] = useState('ALL')
  const [filterSeller, setFilterSeller] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  // Applied filters
  const [appliedFilters, setAppliedFilters] = useState({
    status: 'ALL',
    category: 'ALL',
    seller: 'ALL',
    search: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await listAllProductsAdmin()
      setProducts(data || [])
      setImageLoadStatus({})
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load products for quality review.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Seller-submitted products are the primary focus of quality assurance
  const sellerProducts = useMemo(() => {
    return products.filter((p) => p.sellerId != null)
  }, [products])

  // Extract distinct categories & sellers for filter dropdowns
  const availableCategories = useMemo(() => {
    const set = new Set()
    sellerProducts.forEach((p) => {
      if (p.category) set.add(p.category)
    })
    return ['ALL', ...Array.from(set).sort()]
  }, [sellerProducts])

  const availableSellers = useMemo(() => {
    const set = new Set()
    sellerProducts.forEach((p) => {
      if (p.sellerName) set.add(p.sellerName)
    })
    return ['ALL', ...Array.from(set).sort()]
  }, [sellerProducts])

  // Counts for summary cards
  const stats = useMemo(() => {
    let pending = 0
    let approved = 0
    let rejected = 0
    let missingImg = 0

    sellerProducts.forEach((p) => {
      const st = p.approvalStatus || 'PENDING'
      if (st === 'PENDING') pending++
      else if (st === 'APPROVED') approved++
      else if (st === 'REJECTED') rejected++

      const hasImg = Boolean(p.imageUrl && String(p.imageUrl).trim().length > 0 && String(p.imageUrl) !== 'null')
      if (!hasImg) missingImg++
    })

    return { pending, approved, rejected, missingImg }
  }, [sellerProducts])

  // Filtered rows
  const visibleProducts = useMemo(() => {
    return sellerProducts.filter((p) => {
      const appStatus = p.approvalStatus || 'PENDING'

      // 1. Tab filter
      if (tab !== 'ALL' && appStatus !== tab) return false

      // 2. Extra Status filter
      if (appliedFilters.status !== 'ALL' && appStatus !== appliedFilters.status) return false

      // 3. Category filter
      if (appliedFilters.category !== 'ALL' && p.category !== appliedFilters.category) return false

      // 4. Seller filter
      if (appliedFilters.seller !== 'ALL' && p.sellerName !== appliedFilters.seller) return false

      // 5. Search query
      if (appliedFilters.search) {
        const q = appliedFilters.search.toLowerCase()
        const match =
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          (p.sellerName && p.sellerName.toLowerCase().includes(q))
        if (!match) return false
      }

      return true
    })
  }, [sellerProducts, tab, appliedFilters])

  function handleApplyFilter(e) {
    if (e) e.preventDefault()
    setAppliedFilters({
      status: filterStatus,
      category: filterCategory,
      seller: filterSeller,
      search: searchQuery.trim(),
    })
  }

  function handleResetFilter() {
    setFilterStatus('ALL')
    setFilterCategory('ALL')
    setFilterSeller('ALL')
    setSearchQuery('')
    setAppliedFilters({
      status: 'ALL',
      category: 'ALL',
      seller: 'ALL',
      search: '',
    })
  }

  // Approve product workflow with image validation
  async function handleApprove(product) {
    const hasImg = Boolean(
      product.imageUrl && String(product.imageUrl).trim().length > 0 && String(product.imageUrl) !== 'null'
    )

    if (!hasImg || imageLoadStatus[product.id] !== 'loaded') {
      alert(!hasImg
        ? 'Cannot approve product: A valid product image is required before approval. Please request the seller to upload an image.'
        : imageLoadStatus[product.id] === 'failed'
          ? 'Cannot approve product: the image link does not load an image. Ask the seller to upload a valid image.'
          : 'Please wait for the product image to load before approving.')
      return
    }

    if (!window.confirm(`Approve "${product.name}"? It will become visible on the buyer marketplace.`)) {
      return
    }

    setBusyId(product.id)
    setError('')
    try {
      await reviewSellerProduct(product.id, 'APPROVED')
      setProducts((current) =>
        current.map((item) =>
          item.id === product.id
            ? { ...item, approvalStatus: 'APPROVED', rejectionReason: null }
            : item
        )
      )
      setSuccessMsg(`"${product.name}" approved successfully! It is now live in the buyer store.`)
      setTimeout(() => setSuccessMsg(''), 4500)
      if (reviewModalProduct?.id === product.id) {
        setReviewModalProduct((prev) => (prev ? { ...prev, approvalStatus: 'APPROVED' } : null))
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to approve product.')
    } finally {
      setBusyId(null)
    }
  }

  // Open Reject Modal
  function handleOpenReject(product) {
    setRejectModalProduct(product)
    setRejectionReason(product.rejectionReason || '')
    setRejectError('')
  }

  // Submit Rejection
  async function handleConfirmReject() {
    if (!rejectModalProduct) return
    const reason = rejectionReason.trim()
    if (!reason) {
      setRejectError('Please provide a reason for rejecting this product.')
      return
    }

    setBusyId(rejectModalProduct.id)
    setRejectError('')
    setError('')
    try {
      await reviewSellerProduct(rejectModalProduct.id, 'REJECTED', reason)
      setProducts((current) =>
        current.map((item) =>
          item.id === rejectModalProduct.id
            ? { ...item, approvalStatus: 'REJECTED', rejectionReason: reason }
            : item
        )
      )
      await load()
      setSuccessMsg(`"${rejectModalProduct.name}" was marked as REJECTED and hidden from store.`)
      setTimeout(() => setSuccessMsg(''), 4500)
      if (reviewModalProduct?.id === rejectModalProduct.id) {
        setReviewModalProduct((prev) =>
          prev ? { ...prev, approvalStatus: 'REJECTED', rejectionReason: reason } : null
        )
      }
      setRejectModalProduct(null)
      setRejectionReason('')
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to reject product.'
      setRejectError(msg)
      setError(msg)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AdminLayout>
      {/* Page Heading */}
      <div className="qa-page-heading">
        <div>
          <p className="qa-eyebrow">Marketplace Operations</p>
          <h1 className="admin-h1">Quality Product Assurance</h1>
          <p className="qa-page-intro">
            Review seller-submitted products, verify information &amp; imagery, and ensure only approved items appear in the marketplace.
          </p>
        </div>
        <button className="qa-refresh-btn" onClick={load} disabled={loading}>
          <RefreshIcon size={15} />
          {loading ? 'Refreshing…' : 'Refresh products'}
        </button>
      </div>

      {/* Summary Cards */}
      <div className="qa-overview">
        <div className="qa-stat-card pending">
          <span className="qa-stat-indicator" />
          <span className="qa-stat-label">Total Pending Products</span>
          <span className="qa-stat-value">{stats.pending}</span>
        </div>
        <div className="qa-stat-card approved">
          <span className="qa-stat-indicator" />
          <span className="qa-stat-label">Approved Products</span>
          <span className="qa-stat-value">{stats.approved}</span>
        </div>
        <div className="qa-stat-card rejected">
          <span className="qa-stat-indicator" />
          <span className="qa-stat-label">Rejected Products</span>
          <span className="qa-stat-value">{stats.rejected}</span>
        </div>
        <div className="qa-stat-card missing-img">
          <span className="qa-stat-indicator" />
          <span className="qa-stat-label">Products with Missing Images</span>
          <span className="qa-stat-value">{stats.missingImg}</span>
        </div>
      </div>

      {/* Filter Bar */}
      <form className="qa-filterbar" onSubmit={handleApplyFilter}>
        <div className="qa-filter-group">
          <label>Product Status</label>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="PENDING">Pending review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        <div className="qa-filter-group">
          <label>Category</label>
          <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            {availableCategories.map((c) => (
              <option key={c} value={c}>{c === 'ALL' ? 'All categories' : c}</option>
            ))}
          </select>
        </div>

        <div className="qa-filter-group">
          <label>Seller Name</label>
          <select value={filterSeller} onChange={(e) => setFilterSeller(e.target.value)}>
            {availableSellers.map((s) => (
              <option key={s} value={s}>{s === 'ALL' ? 'All sellers' : s}</option>
            ))}
          </select>
        </div>

        <div className="qa-filter-group search-input">
          <label>Search Product</label>
          <input
            type="text"
            placeholder="Search by name, SKU or brand…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="qa-filter-actions">
          <button type="submit" className="qa-btn-apply">Apply Filter</button>
          <button type="button" className="qa-btn-reset" onClick={handleResetFilter}>Reset</button>
        </div>
      </form>

      {/* Status Tabs */}
      <div className="qa-tabs" role="tablist" aria-label="Review status tabs">
        {STATUS_TABS.map((t) => {
          let count = 0
          if (t.key === 'ALL') count = sellerProducts.length
          else if (t.key === 'PENDING') count = stats.pending
          else if (t.key === 'APPROVED') count = stats.approved
          else if (t.key === 'REJECTED') count = stats.rejected

          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`qa-tab-btn ${tab === t.key ? 'active' : ''}`}
              onClick={() => setTab(t.key)}
            >
              <span>{t.label}</span>
              <span className="qa-tab-count">{count}</span>
            </button>
          )
        })}
      </div>

      {/* Notifications */}
      {error && <div className="form-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {successMsg && (
        <div className="form-success" style={{ marginBottom: 16, padding: '10px 14px', background: '#eaf5ee', color: '#1e7e34', borderRadius: 8, fontWeight: 600 }}>
          {successMsg}
        </div>
      )}

      {/* Product Approval Table */}
      <div className="qa-table-wrap">
        <table className="qa-table">
          <thead>
            <tr>
              <th>Product Image</th>
              <th>Product Name</th>
              <th>Category</th>
              <th>Seller Name</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Image Status</th>
              <th>Submitted Date</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10} className="admin-empty">Loading products for quality assurance…</td></tr>
            ) : visibleProducts.length === 0 ? (
              <tr>
                <td colSpan={10} className="admin-empty">
                  {tab === 'PENDING'
                    ? 'No seller products are currently waiting for review.'
                    : `No products found matching the criteria.`}
                </td>
              </tr>
            ) : (
              visibleProducts.map((p) => {
                const hasImg = Boolean(
                  p.imageUrl && String(p.imageUrl).trim().length > 0 && String(p.imageUrl) !== 'null'
                )
                const appStatus = p.approvalStatus || 'PENDING'

                return (
                  <tr key={p.id}>
                    {/* 1. Product Image Thumbnail */}
                    <td>
                      <div className="qa-thumb-box">
                        {hasImg ? (
                          <ProductImage
                            src={p.imageUrl}
                            alt={p.name}
                            fallbackText="Missing"
                            onImageLoad={() => setImageLoadStatus((current) => ({ ...current, [p.id]: 'loaded' }))}
                            onImageError={() => setImageLoadStatus((current) => ({ ...current, [p.id]: 'failed' }))}
                          />
                        ) : (
                          <div className="qa-thumb-empty" title="Missing product image">
                            <ImageIcon size={16} />
                            <span>Missing</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* 2. Product Name */}
                    <td className="qa-prod-name-cell">
                      <div className="qa-prod-name">{p.name}</div>
                      <div className="qa-prod-sku">SKU: {p.sku || '—'}</div>
                      {p.brand && <div style={{ fontSize: 11, color: '#688270' }}>Brand: {p.brand}</div>}
                    </td>

                    {/* 3. Category */}
                    <td>{p.category || 'Agricultural Supplies'}</td>

                    {/* 4. Seller Name */}
                    <td>
                      <strong>{p.sellerName || 'Seller'}</strong>
                      {p.sellerBusiness && p.sellerBusiness !== p.sellerName && (
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.sellerBusiness}</div>
                      )}
                    </td>

                    {/* 5. Price */}
                    <td>
                      <div>{money(p.price)}</div>
                      {p.discountPercent > 0 && (
                        <span style={{ fontSize: 11, color: 'var(--green-dark)', fontWeight: 700 }}>
                          {p.discountPercent}% OFF
                        </span>
                      )}
                    </td>

                    {/* 6. Stock */}
                    <td>
                      {p.stockQuantity > 0 ? (
                        <span className={`stock-pill ${p.stockQuantity <= 10 ? 'low' : ''}`}>
                          {p.stockQuantity}
                        </span>
                      ) : (
                        <span className="stock-pill out">0 Out</span>
                      )}
                    </td>

                    {/* 7. Image Status */}
                    <td>
                      {hasImg && imageLoadStatus[p.id] === 'loaded' ? (
                        <span className="badge-img-status available">
                          <CheckIcon size={12} /> Image Available
                        </span>
                      ) : imageLoadStatus[p.id] === 'failed' || !hasImg ? (
                        <span className="badge-img-status missing" title="Image required before approval">
                          <AlertCircleIcon size={12} /> Missing Image
                        </span>
                      ) : (
                        <span className="badge-img-status missing" title="Checking image">
                          Checking image…
                        </span>
                      )}
                    </td>

                    {/* 8. Submitted Date */}
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)', fontSize: 12 }}>
                      {fmtDate(p.createdAt)}
                    </td>

                    {/* 9. Approval Status */}
                    <td>
                      <span className={`badge-app-status ${appStatus.toLowerCase()}`}>
                        {appStatus}
                      </span>
                    </td>

                    {/* 10. Actions */}
                    <td>
                      <div className="qa-actions">
                        <button
                          className="qa-ibtn view"
                          title="View complete product details"
                          onClick={() => setReviewModalProduct(p)}
                        >
                          <EyeIcon size={15} />
                        </button>

                        <button
                          className="qa-ibtn approve"
                          title={hasImg ? 'Approve product for marketplace' : 'Cannot approve: Image missing'}
                          disabled={busyId === p.id || !hasImg || appStatus === 'APPROVED'}
                          onClick={() => handleApprove(p)}
                        >
                          <CheckIcon size={15} />
                        </button>

                        <button
                          className="qa-ibtn reject"
                          title="Reject product with reason"
                          disabled={busyId === p.id || appStatus === 'REJECTED'}
                          onClick={() => handleOpenReject(p)}
                        >
                          <XIcon size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Review & Details Modal */}
      {reviewModalProduct && (
        <div className="qa-modal-backdrop" onClick={() => setReviewModalProduct(null)}>
          <div className="qa-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="qa-modal-header">
              <h3 className="qa-modal-title">Product Quality Review</h3>
              <button className="qa-modal-close" onClick={() => setReviewModalProduct(null)}>✕</button>
            </div>

            <div className="qa-modal-body">
              {/* Missing Image Alert */}
              {!reviewModalProduct.imageUrl && (
                <div className="qa-missing-alert">
                  <AlertCircleIcon size={18} />
                  <span>
                    <strong>Missing Product Image:</strong> A product cannot be approved until a valid product image is uploaded by the seller.
                  </span>
                </div>
              )}

              {/* Rejection Alert if already rejected */}
              {reviewModalProduct.approvalStatus === 'REJECTED' && (
                <div className="qa-rejected-alert">
                  <strong>Rejection Reason:</strong> {reviewModalProduct.rejectionReason || 'No specific reason provided.'}
                  {reviewModalProduct.reviewedBy && (
                    <div style={{ marginTop: 4, fontSize: 11, opacity: 0.85 }}>
                      Reviewed by: {reviewModalProduct.reviewedBy} on {fmtDate(reviewModalProduct.reviewedAt)}
                    </div>
                  )}
                </div>
              )}

              {/* Product Visual & Basic Info */}
              <div className="qa-modal-grid">
                <section aria-label="Submitted product photos">
                  <h4>Product photos ({modalGalleryImages.length})</h4>
                  {modalGalleryImages.length > 0 ? (
                    <>
                      <div className="qa-photo-preview">
                        <ProductImage src={modalPreviewImg || modalGalleryImages[0]} alt={reviewModalProduct.name} style={{ objectFit: 'contain' }} />
                      </div>
                      <div className="qa-photo-thumbs">
                        {modalGalleryImages.map((url, index) => (
                          <button type="button" key={url} onClick={() => setModalPreviewImg(url)}
                            aria-label={`View photo ${index + 1}`} aria-pressed={(modalPreviewImg || modalGalleryImages[0]) === url}>
                            <ProductImage src={url} alt="" style={{ objectFit: 'contain' }} />
                          </button>
                        ))}
                      </div>
                    </>
                  ) : <p>No photos submitted.</p>}
                </section>

                <div className="qa-info-grid">
                  <div className="qa-info-item">
                    <span className="qa-info-label">Product Name</span>
                    <span className="qa-info-val">{reviewModalProduct.name}</span>
                  </div>

                  <div className="qa-info-item">
                    <span className="qa-info-label">SKU</span>
                    <span className="qa-info-val">{reviewModalProduct.sku || '—'}</span>
                  </div>

                  <div className="qa-info-item">
                    <span className="qa-info-label">Category</span>
                    <span className="qa-info-val">{reviewModalProduct.category || 'Agricultural Supplies'}</span>
                  </div>

                  <div className="qa-info-item">
                    <span className="qa-info-label">Subcategory</span>
                    <span className="qa-info-val">{reviewModalProduct.subcategory || 'General'}</span>
                  </div>

                  <div className="qa-info-item">
                    <span className="qa-info-label">Brand</span>
                    <span className="qa-info-val">{reviewModalProduct.brand || 'Unbranded'}</span>
                  </div>

                  <div className="qa-info-item">
                    <span className="qa-info-label">Current Status</span>
                    <span className={`badge-app-status ${(reviewModalProduct.approvalStatus || 'PENDING').toLowerCase()}`}>
                      {reviewModalProduct.approvalStatus || 'PENDING'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Pricing, Inventory & Seller Grid */}
              <div className="qa-info-grid" style={{ marginBottom: 18, background: '#f8fafc', padding: 14, borderRadius: 8 }}>
                <div className="qa-info-item">
                  <span className="qa-info-label">Selling Price (MRP)</span>
                  <span className="qa-info-val">{money(reviewModalProduct.price)}</span>
                </div>
                <div className="qa-info-item">
                  <span className="qa-info-label">Discount &amp; Net Price</span>
                  <span className="qa-info-val">
                    {reviewModalProduct.discountPercent > 0
                      ? `${reviewModalProduct.discountPercent}% off`
                      : 'No discount'}
                  </span>
                </div>
                <div className="qa-info-item">
                  <span className="qa-info-label">Available Stock</span>
                  <span className="qa-info-val">{reviewModalProduct.stockQuantity ?? 0} units</span>
                </div>
                <div className="qa-info-item">
                  <span className="qa-info-label">Submission Date</span>
                  <span className="qa-info-val">{fmtDate(reviewModalProduct.createdAt)}</span>
                </div>
              </div>

              {/* Seller Contact Info */}
              <div style={{ marginBottom: 18, border: '1px solid var(--border)', borderRadius: 8, padding: 14 }}>
                <span className="qa-info-label" style={{ marginBottom: 8, display: 'block' }}>Seller Verification</span>
                <div className="qa-info-grid">
                  <div className="qa-info-item">
                    <span className="qa-info-label">Owner Name</span>
                    <span className="qa-info-val">{reviewModalProduct.sellerOwner || reviewModalProduct.sellerName}</span>
                  </div>
                  <div className="qa-info-item">
                    <span className="qa-info-label">Company / Business</span>
                    <span className="qa-info-val">{reviewModalProduct.sellerBusiness || '—'}</span>
                  </div>
                  <div className="qa-info-item">
                    <span className="qa-info-label">Email</span>
                    <span className="qa-info-val">{reviewModalProduct.sellerEmail || '—'}</span>
                  </div>
                  <div className="qa-info-item">
                    <span className="qa-info-label">Contact Phone</span>
                    <span className="qa-info-val">{reviewModalProduct.sellerPhone || '—'}</span>
                  </div>
                </div>
              </div>

              {/* Description & Specifications */}
              <div className={reviewModalProduct.videoUrl ? 'qa-video-guide' : undefined}>
                {reviewModalProduct.videoUrl && (
                  <FarmerVideoPlayer key={reviewModalProduct.videoUrl} videoUrl={reviewModalProduct.videoUrl} compact />
                )}
                <div className="qa-guide-details">
                  {[
                    ['How to use', reviewModalProduct.usageInstructions],
                    ['Safety precautions', reviewModalProduct.precautions],
                    ['Dosage', reviewModalProduct.dosage],
                    ['Application method', reviewModalProduct.applicationMethod],
                    ['Target crops', reviewModalProduct.targetCrops],
                  ].map(([label, value]) => value && (
                    <section key={label}><h4>{label}</h4><p className="qa-submitted-text">{value}</p></section>
                  ))}
                </div>
              </div>
              {reviewModalProduct.description && (
                <div style={{ marginBottom: 14 }}>
                  <span className="qa-info-label">Product Description</span>
                  <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.5, color: '#334155' }}>
                    {reviewModalProduct.description}
                  </p>
                </div>
              )}

              {reviewModalProduct.specifications && (
                <div>
                  <span className="qa-info-label">Specifications</span>
                  <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.5, color: '#334155', whiteSpace: 'pre-line' }}>
                    {reviewModalProduct.specifications}
                  </p>
                </div>
              )}
            </div>

            <div className="qa-modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setReviewModalProduct(null)}
              >
                Close
              </button>

              <button
                type="button"
                className="btn"
                style={{ background: '#c0392b', color: '#fff' }}
                disabled={busyId === reviewModalProduct.id || reviewModalProduct.approvalStatus === 'REJECTED'}
                onClick={() => {
                  handleOpenReject(reviewModalProduct)
                }}
              >
                Reject Product
              </button>

              <button
                type="button"
                className="btn btn-success"
                disabled={
                  busyId === reviewModalProduct.id ||
                  !reviewModalProduct.imageUrl ||
                  reviewModalProduct.approvalStatus === 'APPROVED'
                }
                title={!reviewModalProduct.imageUrl ? 'Product image is required' : 'Approve for store'}
                onClick={() => handleApprove(reviewModalProduct)}
              >
                Approve Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModalProduct && (
        <div className="qa-modal-backdrop" onClick={() => setRejectModalProduct(null)}>
          <div className="qa-modal-box" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="qa-modal-header">
              <h3 className="qa-modal-title">Reject Product</h3>
              <button className="qa-modal-close" onClick={() => setRejectModalProduct(null)}>✕</button>
            </div>

            <div className="qa-modal-body">
              <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--navy)' }}>
                Please provide a rejection reason for <strong>"{rejectModalProduct.name}"</strong>.
                This reason will be visible to the seller so they can rectify the issue and resubmit.
              </p>

              <label className="qa-info-label" style={{ display: 'block', marginBottom: 4 }}>
                Common Rejection Reasons:
              </label>
              <div className="qa-quick-reasons">
                {QUICK_REASONS.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    className="qa-quick-pill"
                    onClick={() => setRejectionReason(qr)}
                  >
                    + {qr}
                  </button>
                ))}
              </div>

              {rejectError && (
                <div className="form-error" style={{ marginBottom: 12 }}>
                  {rejectError}
                </div>
              )}

              <label className="qa-info-label" style={{ display: 'block', marginTop: 12, marginBottom: 4 }}>
                Rejection Reason (Required):
              </label>
              <textarea
                rows={3}
                className="admin-input"
                style={{ width: '100%', boxSizing: 'border-box' }}
                placeholder="Enter specific reasons or required corrections…"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
              />
            </div>

            <div className="qa-modal-footer">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setRejectModalProduct(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: '#c0392b', color: '#fff' }}
                disabled={busyId === rejectModalProduct.id || !rejectionReason.trim()}
                onClick={handleConfirmReject}
              >
                {busyId === rejectModalProduct.id ? 'Rejecting…' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
