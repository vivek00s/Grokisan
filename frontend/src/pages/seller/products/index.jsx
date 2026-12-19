import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import SellerLayout from '../../../components/SellerLayout'
import ProductImage from '../../../components/ProductImage'
import FarmerVideoPlayer from '../../../components/FarmerVideoPlayer'
import {
  listSellerProducts,
  addSellerProduct,
  updateSellerProduct,
  deleteSellerProduct,
  uploadProductImage,
  uploadProductVideo,
} from './api'
import { clearSeller } from '../../../utils/sellerAuth'
import '../dashboard/style.css'
import './style.css'

const EMPTY = {
  name: '',
  description: '',
  category: 'Seeds',
  subcategory: '',
  specifications: '',
  brand: '',
  imageUrl: '',
  images: [],
  price: '',
  discountPercent: 0,
  stockQuantity: 0,
  videoUrl: '',
  usageInstructions: '',
  precautions: '',
  weightKg: '',
  lengthCm: '',
  breadthCm: '',
  heightCm: '',
}

const CATEGORIES = [
  'Seeds',
  'Fertilizers',
  'Crop Protection',
  'Irrigation',
  'Farm Tools',
  'Organic Farming',
  'Equipment & Machinery',
  'Other',
]

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN')
}

function isSupportedImageUrl(value) {
  if (!value) return false
  if (value.startsWith('/uploads/')) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function extractImages(p) {
  if (!p) return []
  const list = []
  if (Array.isArray(p.imageList) && p.imageList.length > 0) {
    list.push(...p.imageList)
  } else if (Array.isArray(p.images) && p.images.length > 0) {
    list.push(...p.images)
  } else if (typeof p.images === 'string' && p.images.trim()) {
    try {
      const parsed = JSON.parse(p.images)
      if (Array.isArray(parsed)) list.push(...parsed)
    } catch {
      list.push(...p.images.split(',').map((s) => s.trim()).filter(Boolean))
    }
  }
  if (p.imageUrl && !list.includes(p.imageUrl)) {
    list.unshift(p.imageUrl)
  }
  return list.filter(Boolean)
}

export default function SellerProducts() {
  const navigate = useNavigate()
  const [products, setProducts] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [editingId, setEditingId] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploadingImg, setUploadingImg] = useState(false)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [inputUrl, setInputUrl] = useState('')
  const [search, setSearch] = useState('')
  const fileInputRef = useRef(null)
  const videoFileInputRef = useRef(null)

  function handleAuthError(err) {
    const msg = err?.response?.data?.message || 'Something went wrong.'
    if (err?.response?.status === 403 || /not active|authorization/i.test(msg)) {
      clearSeller()
      navigate('/seller/login', { replace: true })
      return true
    }
    setError(msg)
    return false
  }

  function refresh() {
    listSellerProducts()
      .then(setProducts)
      .catch((err) => {
        if (!handleAuthError(err)) setProducts([])
      })
  }

  useEffect(refresh, []) // eslint-disable-line react-hooks/exhaustive-deps

  function change(e) {
    const { name, value } = e.target
    setForm((f) => ({ ...f, [name]: value }))
  }

  async function handleFilesUpload(e) {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp']

    const validFiles = []
    for (const f of files) {
      const ext = f.name.split('.').pop()?.toLowerCase()
      if (!allowedExtensions.includes(ext) || (f.type && !allowedTypes.includes(f.type))) {
        setError(`"${f.name}" is not a supported format. Please use JPG, PNG, or WebP.`)
        continue
      }
      if (f.size > 10 * 1024 * 1024) {
        setError(`"${f.name}" exceeds 10 MB limit.`)
        continue
      }
      validFiles.push(f)
    }

    if (validFiles.length === 0) {
      e.target.value = ''
      return
    }

    setUploadingImg(true)
    setError('')
    try {
      for (const file of validFiles) {
        try {
          const { url } = await uploadProductImage(file)
          if (!isSupportedImageUrl(url)) {
            setError(`No image URL was returned for "${file.name}".`)
            continue
          }
          setForm((f) => {
            const currentList = extractImages(f)
            const images = currentList.includes(url) ? currentList : [...currentList, url]
            return { ...f, imageUrl: f.imageUrl || images[0], images }
          })
        } catch (err) {
          setError(err?.response?.data?.message || `Failed to upload "${file.name}".`)
        }
      }
    } finally {
      setUploadingImg(false)
      e.target.value = ''
    }
  }

  async function handleVideoFileUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return

    const allowedExtensions = ['mp4', 'webm', 'ogg', 'mov', 'm4v', 'avi', 'mkv']
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!allowedExtensions.includes(ext)) {
      setError(`"${file.name}" is not a supported video format. Please use MP4, WebM, MOV, or OGG.`)
      e.target.value = ''
      return
    }

    if (file.size > 200 * 1024 * 1024) {
      setError(`"${file.name}" exceeds the 200 MB limit.`)
      e.target.value = ''
      return
    }

    setUploadingVideo(true)
    setError('')
    try {
      const res = await uploadProductVideo(file)
      if (res.url) {
        setForm((f) => ({ ...f, videoUrl: res.url }))
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to upload video. Please try again.')
    } finally {
      setUploadingVideo(false)
      e.target.value = ''
    }
  }

  function handleAddUrl(e) {
    e?.preventDefault()
    const url = inputUrl.trim()
    if (!url) return
    if (!isSupportedImageUrl(url)) {
      setError('Enter a direct http(s) link to an image file.')
      return
    }
    setForm((f) => {
      const currentList = Array.isArray(f.images) ? [...f.images] : (f.imageUrl ? [f.imageUrl] : [])
      if (currentList.includes(url)) return f
      const combined = [...currentList, url]
      const cover = f.imageUrl && combined.includes(f.imageUrl) ? f.imageUrl : (combined[0] || '')
      return {
        ...f,
        imageUrl: cover,
        images: combined,
      }
    })
    setInputUrl('')
    setError('')
  }

  function handleSetCover(url) {
    setForm((f) => ({
      ...f,
      imageUrl: url,
    }))
  }

  function handleRemoveImage(url) {
    setForm((f) => {
      const currentList = Array.isArray(f.images) ? f.images.filter((img) => img !== url) : []
      let newCover = f.imageUrl
      if (newCover === url) {
        newCover = currentList[0] || ''
      }
      return {
        ...f,
        imageUrl: newCover,
        images: currentList,
      }
    })
  }

  function startEdit(p) {
    setEditingId(p.id)
    const imgList = extractImages(p)
    const cover = p.imageUrl || imgList[0] || ''
    setForm({
      name: p.name || '',
      description: p.description || '',
      category: p.category || 'Seeds',
      subcategory: p.subcategory || '',
      specifications: p.specifications || '',
      brand: p.brand || '',
      imageUrl: cover,
      images: imgList,
      price: p.price ?? '',
      discountPercent: p.discountPercent ?? 0,
      stockQuantity: p.stockQuantity ?? 0,
      videoUrl: p.videoUrl || '',
      usageInstructions: p.usageInstructions || '',
      precautions: p.precautions || '',
      weightKg: p.weightKg ?? '',
      lengthCm: p.lengthCm ?? '',
      breadthCm: p.breadthCm ?? '',
      heightCm: p.heightCm ?? '',
    })
    setInputUrl('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(EMPTY)
    setInputUrl('')
    setError('')
  }

  async function submit(e) {
    e.preventDefault()
    if (busy || uploadingImg || uploadingVideo) return
    setError('')

    if (!form.name.trim()) {
      setError('Product name is required.')
      return
    }
    if (form.price === '' || Number(form.price) < 0) {
      setError('A valid selling price (MRP) is required.')
      return
    }

    const imagesList = Array.isArray(form.images) && form.images.length > 0
      ? form.images
      : (form.imageUrl ? [form.imageUrl] : [])
    const cover = form.imageUrl || imagesList[0] || ''

    if (!cover && imagesList.length === 0) {
      setError('At least one product image is required before saving for admin approval.')
      return
    }

    setBusy(true)
    try {
      const payload = {
        ...form,
        imageUrl: cover,
        images: imagesList,
        price: Number(form.price),
        discountPercent: Number(form.discountPercent) || 0,
        stockQuantity: Number(form.stockQuantity) || 0,
        videoUrl: form.videoUrl?.trim() || '',
        usageInstructions: form.usageInstructions?.trim() || '',
        precautions: form.precautions?.trim() || '',
        weightKg: form.weightKg !== '' ? Number(form.weightKg) : null,
        lengthCm: form.lengthCm !== '' ? Number(form.lengthCm) : null,
        breadthCm: form.breadthCm !== '' ? Number(form.breadthCm) : null,
        heightCm: form.heightCm !== '' ? Number(form.heightCm) : null,
      }

      if (editingId) {
        await updateSellerProduct(editingId, payload)
      } else {
        await addSellerProduct(payload)
      }
      cancelEdit()
      refresh()
    } catch (err) {
      handleAuthError(err)
    } finally {
      setBusy(false)
    }
  }

  async function remove(id) {
    if (!window.confirm('Delete this product?')) return
    try {
      await deleteSellerProduct(id)
      refresh()
    } catch (err) {
      handleAuthError(err)
    }
  }

  const filtered = products.filter((p) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.sku && p.sku.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q))
    )
  })

  const formImages = Array.isArray(form.images) ? form.images : (form.imageUrl ? [form.imageUrl] : [])

  return (
    <SellerLayout title="Products">
      <div className="admin-card">
        <h3 className="admin-subtitle">
          {editingId ? 'Edit Product' : 'Add New Product'}
        </h3>
        <p className="seller-note" style={{ marginBottom: 16 }}>
          All new products and edits are reviewed by the GrowKisan Quality Review team before they go live on the marketplace.
        </p>

        <form onSubmit={submit}>
          <div className="admin-form-grid">
            <label className="admin-form-full">
              Product Title*
              <input
                name="name"
                value={form.name}
                onChange={change}
                placeholder="e.g. Hybrid Tomato Seeds 100g"
                required
              />
            </label>

            <label>
              Category*
              <select name="category" value={form.category} onChange={change}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Subcategory
              <input
                name="subcategory"
                value={form.subcategory}
                onChange={change}
                placeholder="e.g. Vegetable Seeds"
              />
            </label>

            <label>
              Brand Name
              <input
                name="brand"
                value={form.brand}
                onChange={change}
                placeholder="e.g. Syngenta, Mahyco"
              />
            </label>

            <label>
              Selling Price (MRP)*
              <input
                type="number"
                step="0.01"
                min="0"
                name="price"
                value={form.price}
                onChange={change}
                placeholder="100"
                required
              />
            </label>

            <label>
              Discount Percent (%)
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                name="discountPercent"
                value={form.discountPercent}
                onChange={change}
                placeholder="0"
              />
            </label>

            <label>
              Available Stock (Units)*
              <input
                type="number"
                min="0"
                name="stockQuantity"
                value={form.stockQuantity}
                onChange={change}
                placeholder="100"
                required
              />
            </label>

            <label>
              Weight (kg)* <span style={{ fontWeight: 400, fontSize: 12, color: '#64748b' }}>(for shipping)</span>
              <input type="number" step="0.01" min="0.01" name="weightKg" value={form.weightKg} onChange={change} placeholder="e.g. 1.5" required />
            </label>
            <label>
              Length (cm)*
              <input type="number" step="0.1" min="1" name="lengthCm" value={form.lengthCm} onChange={change} placeholder="e.g. 20" required />
            </label>
            <label>
              Breadth (cm)*
              <input type="number" step="0.1" min="1" name="breadthCm" value={form.breadthCm} onChange={change} placeholder="e.g. 15" required />
            </label>
            <label>
              Height (cm)*
              <input type="number" step="0.1" min="1" name="heightCm" value={form.heightCm} onChange={change} placeholder="e.g. 10" required />
            </label>
            <label className="admin-form-full">
              Description
              <textarea
                name="description"
                value={form.description}
                onChange={change}
                rows={2}
                placeholder="Describe product highlights, usage, crop suitability, etc."
              />
            </label>

            <label className="admin-form-full">
              Specifications / Details
              <textarea
                name="specifications"
                value={form.specifications}
                onChange={change}
                rows={2}
                placeholder="Dosage, active ingredients, packaging size, purity percentage, etc."
              />
            </label>
          </div>

          {/* Farmer Usage & Video Demonstration Guide Section */}
          <div className="seller-guide-section">
            <div className="seller-guide-head">
              <span className="seller-guide-badge">🌾</span>
              <div>
                <h4 className="seller-guide-title">Farmer Usage &amp; Video Demonstration Guide (किसान प्रयोग विधि)</h4>
                <p className="seller-guide-sub">Provide detailed application instructions and a video demo so farmers can watch and learn how to use this product directly on our website.</p>
              </div>
            </div>

            <div className="seller-guide-grid">
              <div style={{ gridColumn: '1 / -1' }} className="seller-video-control-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 8 }}>
                  <div>
                    <label style={{ margin: 0, fontWeight: 700, fontSize: 13.5, color: '#0f2d4a', display: 'flex', alignItems: 'center', gap: 6 }}>
                      🎥 Product Demonstration Video
                    </label>
                    <span style={{ display: 'block', fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      Upload an MP4 / WebM video file from your computer (up to 200 MB), or paste a YouTube / Vimeo link.
                    </span>
                  </div>

                  <div>
                    <input
                      type="file"
                      ref={videoFileInputRef}
                      style={{ display: 'none' }}
                      accept="video/mp4,video/webm,video/ogg,video/quicktime,video/*"
                      onChange={handleVideoFileUpload}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '8px 14px', fontSize: 13, borderRadius: 8, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={() => videoFileInputRef.current?.click()}
                      disabled={uploadingVideo}
                    >
                      {uploadingVideo ? '⏳ Uploading Video…' : '📁 Upload Video File'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    name="videoUrl"
                    value={form.videoUrl}
                    onChange={change}
                    placeholder="Or paste video link (e.g. https://www.youtube.com/watch?v=... or direct MP4 link)"
                    style={{ flex: 1, padding: '9px 12px', fontSize: 13.5, border: '1px solid #d1d5db', borderRadius: 8, background: '#fff' }}
                  />
                  {form.videoUrl && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setForm((f) => ({ ...f, videoUrl: '' }))}
                      title="Clear Video"
                      style={{ padding: '8px 12px', fontSize: 12.5, color: '#dc2626', borderColor: '#fca5a5' }}
                    >
                      ✕ Clear
                    </button>
                  )}
                </div>

                {uploadingVideo && (
                  <div style={{ marginTop: 8, padding: '8px 12px', background: '#eff6ff', borderRadius: 6, fontSize: 12.5, color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
                    ⏳ Uploading video file to server. Please wait, this may take a moment depending on file size...
                  </div>
                )}

                {/* Live Video Preview */}
                {form.videoUrl && form.videoUrl.trim() && (
                  <div className="seller-video-preview-wrap" style={{ marginTop: 12 }}>
                    <div className="seller-video-preview-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>🟢 Live Video Preview (Buyers will watch this directly on the product details page):</span>
                      <span style={{ fontSize: 11.5, color: '#16a34a', fontWeight: 600 }}>Active ✓</span>
                    </div>
                    <FarmerVideoPlayer
                      videoUrl={form.videoUrl}
                      title="Live Preview: Farmer Demonstration Video"
                      autoPlay={false}
                    />
                  </div>
                )}
              </div>

              <label style={{ gridColumn: '1 / -1' }}>
                📋 How to Use / Step-by-Step Instructions
                <textarea
                  name="usageInstructions"
                  value={form.usageInstructions}
                  onChange={change}
                  rows={2}
                  placeholder="Describe step-by-step how the farmer should prepare the dilution, optimal spray timing, and application frequency..."
                />
              </label>

              <label style={{ gridColumn: '1 / -1' }}>
                ⚠️ Safety Precautions &amp; Warnings
                <textarea
                  name="precautions"
                  value={form.precautions}
                  onChange={change}
                  rows={2}
                  placeholder="e.g. Wear protective gloves and face mask; do not spray during high winds or rain; keep away from children..."
                />
              </label>
            </div>
          </div>

          {/* Multiple Images Management Section */}
          <div className="seller-gallery-section">
            <div className="seller-gallery-header">
              <div>
                <div className="seller-gallery-title">
                  📸 Product Photos ({formImages.length})
                </div>
                <div className="seller-gallery-subtitle">
                  Upload multiple angles, packaging, or labels. Click &quot;Set as Cover&quot; to pick the main photo buyers see first.
                </div>
              </div>

              <div className="seller-gallery-actions">
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={handleFilesUpload}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '9px 16px', fontSize: 13.5, whiteSpace: 'nowrap', borderRadius: 8, fontWeight: 600 }}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy || uploadingImg}
                >
                  {uploadingImg ? 'Uploading Photos…' : '📁 Upload Photos'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 12, marginBottom: 14 }}>
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="Or paste an image link (https://...)"
                style={{ flex: 1, padding: '9px 13px', fontSize: 13.5, border: '1px solid #d1d5db', borderRadius: 8, fontFamily: 'inherit', background: '#fff' }}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleAddUrl}
                style={{ padding: '9px 16px', fontSize: 13, whiteSpace: 'nowrap', borderRadius: 8, fontWeight: 600 }}
              >
                + Add Link
              </button>
            </div>

            {formImages.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', background: '#fffbeb', borderRadius: 10, border: '1px dashed #fde68a', color: '#92400e', fontSize: 13.5, fontWeight: 500 }}>
                ⚠️ No photos uploaded yet. At least 1 clear photo is required for admin approval.
              </div>
            ) : (
              <div className="seller-gallery-grid">
                {formImages.map((imgUrl, idx) => {
                  const isCover = imgUrl === form.imageUrl
                  return (
                    <div className={`seller-img-card ${isCover ? 'is-cover' : ''}`} key={`${imgUrl}-${idx}`}>
                      <button
                        type="button"
                        className="seller-img-delete-btn"
                        onClick={() => handleRemoveImage(imgUrl)}
                        title="Remove photo"
                        aria-label="Remove photo"
                      >
                        ×
                      </button>
                      <div className="seller-img-card-preview">
                        <ProductImage src={imgUrl} alt={`Photo ${idx + 1}`} fallbackText={`#${idx + 1}`} />
                      </div>
                      {isCover ? (
                        <div className="seller-cover-badge">★ Main Cover</div>
                      ) : (
                        <button
                          type="button"
                          className="seller-set-cover-btn"
                          onClick={() => handleSetCover(imgUrl)}
                        >
                          Set as Cover
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {error && <p className="form-error" style={{ marginTop: 14 }}>{error}</p>}

          <div className="admin-form-actions">
            <button type="submit" className="btn btn-success" disabled={busy || uploadingImg || uploadingVideo}>
              {editingId ? 'Update & Resubmit' : 'Add Product'}
            </button>
            {editingId && (
              <button type="button" className="btn btn-ghost" onClick={cancelEdit} disabled={busy || uploadingImg || uploadingVideo}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="seller-list-toolbar">
          <input
            className="seller-search"
            placeholder="Search my products by name, SKU or category…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Quality Review Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="admin-empty">
                    No products found.
                  </td>
                </tr>
              )}
              {filtered.map((p) => {
                const status = p.approvalStatus || 'PENDING'
                const prodImgs = extractImages(p)
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="admin-prod-cell">
                        <div style={{ width: 44, height: 44, borderRadius: 8, overflow: 'hidden', flexShrink: 0 }}>
                          <ProductImage src={p.imageUrl} alt={p.name} fallbackText="Img" />
                        </div>
                        <div>
                          <div className="admin-prod-name">{p.name}</div>
                          <div className="admin-prod-sku">
                            {p.sku || '—'}
                            {prodImgs.length > 1 && (
                              <span style={{ marginLeft: 6, color: '#2e7d32', fontWeight: 600 }}>
                                • 📷 {prodImgs.length} photos
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td>{p.category || 'Agricultural Supplies'}</td>

                    <td>
                      <div>{money(p.price)}</div>
                      {p.discountPercent > 0 ? (
                        <div className="admin-disc">{p.discountPercent}% off</div>
                      ) : null}
                    </td>

                    <td>
                      {p.stockQuantity > 0 ? (
                        <span className={'stock-pill' + (p.stockQuantity <= 10 ? ' low' : '')}>
                          {p.stockQuantity}
                        </span>
                      ) : (
                        <span className="stock-pill out">Out</span>
                      )}
                    </td>

                    <td>
                      <span className={'approval-pill ' + status.toLowerCase()}>
                        {status === 'PENDING'
                          ? 'Pending Review'
                          : status === 'APPROVED'
                            ? 'Approved & Live'
                            : 'Rejected'}
                      </span>
                      {status === 'REJECTED' && (
                        <div
                          style={{
                            marginTop: 6,
                            fontSize: 11,
                            color: '#c0392b',
                            background: '#fdecea',
                            padding: '5px 9px',
                            borderRadius: 6,
                            maxWidth: 240,
                            lineHeight: 1.4,
                            border: '1px solid #fadbd8',
                          }}
                        >
                          <strong>Reason:</strong>{' '}
                          {(p.rejectionReason || p.rejection_reason)?.trim() || 'No reason provided.'}
                        </div>
                      )}
                      {!p.imageUrl && status === 'PENDING' && (
                        <div style={{ marginTop: 4, fontSize: 11, color: '#d35400' }}>
                          ⚠️ Missing image (required for approval)
                        </div>
                      )}
                    </td>

                    <td className="admin-row-actions">
                      <button onClick={() => startEdit(p)} disabled={busy || uploadingImg || uploadingVideo}>
                        {status === 'REJECTED' ? 'Edit & Fix' : 'Edit'}
                      </button>
                      <button className="danger" onClick={() => remove(p.id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </SellerLayout>
  )
}
