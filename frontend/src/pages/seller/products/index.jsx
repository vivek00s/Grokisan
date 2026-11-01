import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import SellerLayout from '../../../components/SellerLayout'
import ProductImage from '../../../components/ProductImage'
import {
  listSellerProducts,
  addSellerProduct,
  updateSellerProduct,
  deleteSellerProduct,
  uploadProductImage,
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
  price: '',
  discountPercent: 0,
  stockQuantity: 0,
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
  if (value.startsWith('/uploads/')) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export default function SellerProducts() {
  const navigate = useNavigate()
  const [products, setProducts] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [editingId, setEditingId] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [uploadingImg, setUploadingImg] = useState(false)
  const [imagePreviewStatus, setImagePreviewStatus] = useState('')
  const [search, setSearch] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    setImagePreviewStatus(form.imageUrl.trim() ? 'checking' : '')
  }, [form.imageUrl])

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

  async function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    const extension = file.name.split('.').pop()?.toLowerCase()
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp']
    if (!allowedExtensions.includes(extension) || (file.type && !allowedTypes.includes(file.type))) {
      setError('Choose a JPG, PNG or WebP image.')
      e.target.value = ''
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Product image size cannot exceed 10 MB.')
      e.target.value = ''
      return
    }

    setUploadingImg(true)
    setError('')
    try {
      const res = await uploadProductImage(file)
      if (res.url) {
        setForm((f) => ({ ...f, imageUrl: res.url }))
      } else {
        setError(res.message || 'Image upload did not return an image URL.')
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to upload product image.')
    } finally {
      setUploadingImg(false)
      e.target.value = ''
    }
  }

  function startEdit(p) {
    setEditingId(p.id)
    setForm({
      name: p.name || '',
      description: p.description || '',
      category: p.category || 'Seeds',
      subcategory: p.subcategory || '',
      specifications: p.specifications || '',
      brand: p.brand || '',
      imageUrl: p.imageUrl || '',
      price: p.price ?? '',
      discountPercent: p.discountPercent ?? 0,
      stockQuantity: p.stockQuantity ?? 0,
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(EMPTY)
    setError('')
  }

  async function submit(e) {
    e.preventDefault()
    setError('')

    if (!form.name.trim()) {
      setError('Product name is required.')
      return
    }
    if (form.price === '' || Number(form.price) < 0) {
      setError('A valid selling price (MRP) is required.')
      return
    }
    const imageUrl = form.imageUrl.trim()
    if (imageUrl && !isSupportedImageUrl(imageUrl)) {
      setError('Enter a direct http(s) image URL to an image, or upload the image file. Search-results links cannot be used.')
      return
    }
    if (imageUrl && imagePreviewStatus !== 'loaded') {
      setError(imagePreviewStatus === 'failed'
        ? 'This image link did not load. Use a direct image URL or upload the image file.'
        : 'Wait for the image preview to load before saving.')
      return
    }

    setBusy(true)
    try {
      const payload = {
        ...form,
        imageUrl,
        price: Number(form.price),
        discountPercent: Number(form.discountPercent) || 0,
        stockQuantity: Number(form.stockQuantity) || 0,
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

  const filtered = products.filter(
    (p) =>
      !search ||
      (p.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.sku || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.category || '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <SellerLayout>
      <h1 className="seller-h1">My Products</h1>
      <p className="seller-note" style={{ color: '#2e8b57', fontWeight: 600 }}>
        🛡️ Quality Assurance: Submitted products are reviewed by platform admins before becoming visible on the buyer marketplace.
      </p>

      <form className="admin-form" onSubmit={submit}>
        <h3>{editingId ? 'Edit product & resubmit for review' : 'Add new product'}</h3>
        <div className="admin-form-grid">
          <label>
            Name *
            <input
              name="name"
              value={form.name}
              onChange={change}
              placeholder="e.g. Organic Wheat Seeds"
              required
            />
          </label>

          <label>
            Category *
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
              placeholder="e.g. Hybrid Grains"
            />
          </label>

          <label>
            Brand
            <input
              name="brand"
              value={form.brand}
              onChange={change}
              placeholder="e.g. Pioneer / MyFarm"
            />
          </label>

          <label>
            Price (MRP ₹) *
            <input
              name="price"
              type="number"
              step="0.01"
              value={form.price}
              onChange={change}
              placeholder="299"
              required
            />
          </label>

          <label>
            Discount %
            <input
              name="discountPercent"
              type="number"
              min="0"
              max="99"
              value={form.discountPercent}
              onChange={change}
              placeholder="10"
            />
          </label>

          <label>
            Stock Quantity *
            <input
              name="stockQuantity"
              type="number"
              min="0"
              value={form.stockQuantity}
              onChange={change}
              placeholder="100"
              required
            />
          </label>

          <label>
            Product Image
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                name="imageUrl"
                value={form.imageUrl}
                onChange={change}
                placeholder="https://... or upload below"
                style={{ flex: 1 }}
              />
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: 'none' }}
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '8px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImg}
              >
                {uploadingImg ? 'Uploading…' : '📁 Upload'}
              </button>
            </div>
            {!form.imageUrl && (
              <span style={{ fontSize: 11, color: '#d35400', marginTop: 3 }}>
                ⚠️ An image is required before the product can be approved by admin.
              </span>
            )}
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

        {form.imageUrl && (
          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)' }}>Image Preview:</span>
            <div style={{ width: 50, height: 50, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
              <ProductImage
                src={form.imageUrl}
                alt="Preview"
                onImageLoad={() => setImagePreviewStatus('loaded')}
                onImageError={() => setImagePreviewStatus('failed')}
              />
            </div>
          </div>
        )}
        {imagePreviewStatus === 'checking' && form.imageUrl && (
          <p className="seller-note" role="status" style={{ marginTop: 8 }}>
            Checking the image link…
          </p>
        )}
        {imagePreviewStatus === 'failed' && (
          <p className="seller-note" role="alert" style={{ color: '#b45309', marginTop: 8 }}>
            This link did not load an image. Use a direct image-file link, not an image-search or web-page link, or upload the file.
          </p>
        )}

        {error && <p className="form-error" style={{ marginTop: 14 }}>{error}</p>}

        <div className="admin-form-actions">
          <button type="submit" className="btn btn-success" disabled={busy || uploadingImg}>
            {editingId ? 'Update & Resubmit' : 'Add Product'}
          </button>
          {editingId && (
            <button type="button" className="btn btn-ghost" onClick={cancelEdit}>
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

              return (
                <tr key={p.id}>
                  <td>
                    <div className="admin-prod-cell">
                      <div style={{ width: 44, height: 44, borderRadius: 8, overflow: 'hidden', flexShrink: 0 }}>
                        <ProductImage src={p.imageUrl} alt={p.name} fallbackText="Img" />
                      </div>
                      <div>
                        <div className="admin-prod-name">{p.name}</div>
                        <div className="admin-prod-sku">{p.sku || '—'}</div>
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

                    {/* Show Rejection Reason if rejected */}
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
                          border: '1px solid #fadbd8'
                        }}
                      >
                        <strong>Reason:</strong> {(p.rejectionReason || p.rejection_reason)?.trim() || 'No reason provided.'}
                      </div>
                    )}

                    {!p.imageUrl && status === 'PENDING' && (
                      <div style={{ marginTop: 4, fontSize: 11, color: '#d35400' }}>
                        ⚠️ Missing image (required for approval)
                      </div>
                    )}
                  </td>

                  <td className="admin-row-actions">
                    <button onClick={() => startEdit(p)}>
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
    </SellerLayout>
  )
}
