import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Layout from '../../../components/Layout'
import { registerSeller, uploadSellerDocument } from './api'
import './style.css'

const EMPTY = {
  businessName: '',     // Company Name
  businessAddress: '',  // Address
  pickupAddress: '',    // Warehouse Pickup Address (Shiprocket)
  pickupCity: '',
  pickupState: '',
  pickupPincode: '',
  pickupPhone: '',
  email: '',            // Email
  phone: '',            // Contact No.
  ownerName: '',        // Contact Person / Owner Name
  username: '',
  password: '',
  confirmPassword: '',
  licenseNumber: '',
  gstNumber: '',
  aadhaarNumber: '',
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_BYTES = 10 * 1024 * 1024
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.xlsx,.xls,.doc,.docx'

export default function SellerRegister() {
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [apiError, setApiError] = useState('')
  const [result, setResult] = useState(null)

  // Uploaded document paths
  const [docs, setDocs] = useState({
    catalogueDocUrl: '',  // Product Catalogue / Brochure
    priceListDocUrl: '',  // Price List
    licenseDocUrl: '',    // Manufacturing / Sale Permission / Distribution License
    gstDocUrl: '',
    aadhaarDocUrl: '',
  })
  const [uploading, setUploading] = useState({})     // { field: true }
  const [uploadMsg, setUploadMsg] = useState({})     // { field: 'message' }

  function set(name, value) {
    setForm((f) => ({ ...f, [name]: value }))
    if (errors[name]) setErrors((e) => ({ ...e, [name]: '' }))
    if (apiError) setApiError('')
  }

  async function onFile(field, file) {
    setUploadMsg((m) => ({ ...m, [field]: '' }))
    if (errors[field]) setErrors((e) => ({ ...e, [field]: '' }))
    if (!file) return
    if (file.size > MAX_BYTES) {
      setUploadMsg((m) => ({ ...m, [field]: 'File size should not exceed 10 MB.' }))
      return
    }
    setUploading((u) => ({ ...u, [field]: true }))
    try {
      const res = await uploadSellerDocument(file)
      if (res.status === 1 && res.url) {
        setDocs((d) => ({ ...d, [field]: res.url }))
        setUploadMsg((m) => ({ ...m, [field]: '✓ Uploaded: ' + file.name }))
      } else {
        setUploadMsg((m) => ({ ...m, [field]: res.message || 'Upload failed.' }))
      }
    } catch (err) {
      setUploadMsg((m) => ({ ...m, [field]: err?.response?.data?.message || 'Upload failed.' }))
    } finally {
      setUploading((u) => ({ ...u, [field]: false }))
    }
  }

  function validate() {
    const e = {}
    // 1. Company details
    if (!form.businessName.trim()) e.businessName = 'Company name is required.'
    if (!form.businessAddress.trim()) e.businessAddress = 'Company address is required.'
    if (!EMAIL_RE.test(form.email.trim())) e.email = 'A valid email is required.'
    if (form.phone.replace(/\D/g, '').length < 10) e.phone = 'A valid 10-digit contact number is required.'
    if (!form.licenseNumber.trim()) e.licenseNumber = 'License number is required.'
    if (!form.gstNumber.trim()) e.gstNumber = 'GST number is required.'

    // 2. Account / login credentials
    if (!form.ownerName.trim()) e.ownerName = 'Contact person name is required.'
    if (!form.username.trim()) e.username = 'Username is required.'
    else if (form.username.trim().length < 3) e.username = 'Username must be at least 3 characters.'
    if (!form.password || form.password.length < 6) e.password = 'Password must be at least 6 characters.'
    if (form.password !== form.confirmPassword) e.confirmPassword = 'Passwords do not match.'

    // 3. Required documents
    if (!docs.catalogueDocUrl) e.catalogueDocUrl = 'Product Catalogue / Brochure is required.'
    if (!docs.priceListDocUrl) e.priceListDocUrl = 'Price List document is required.'
    if (!docs.licenseDocUrl) e.licenseDocUrl = 'Manufacturing / Sale Permission / Distribution License is required.'

    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function submit(ev) {
    ev.preventDefault()
    setApiError('')
    if (!validate()) {
      window.scrollTo({ top: 380, behavior: 'smooth' })
      return
    }
    setBusy(true)
    try {
      const payload = {
        businessName: form.businessName.trim(),
        businessAddress: form.businessAddress.trim(),
        pickupAddress: (form.pickupAddress || form.businessAddress).trim(),
        pickupCity: form.pickupCity.trim() || null,
        pickupState: form.pickupState.trim() || null,
        pickupPincode: form.pickupPincode.replace(/\D/g, '') || null,
        pickupPhone: (form.pickupPhone || form.phone).trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        ownerName: form.ownerName.trim(),
        username: form.username.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
        catalogueDocUrl: docs.catalogueDocUrl || null,
        priceListDocUrl: docs.priceListDocUrl || null,
        licenseDocUrl: docs.licenseDocUrl || null,
        licenseNumber: form.licenseNumber.trim() || null,
        gstNumber: form.gstNumber.trim() || null,
        gstDocUrl: docs.gstDocUrl || null,
        aadhaarNumber: form.aadhaarNumber.replace(/\D/g, '') || null,
        aadhaarDocUrl: docs.aadhaarDocUrl || null,
      }
      const res = await registerSeller(payload)
      setResult(res)
    } catch (err) {
      setApiError(err?.response?.data?.message || 'Registration failed. Please check your details and try again.')
    } finally {
      setBusy(false)
    }
  }

  function scrollToForm() {
    const el = document.getElementById('seller-register-form')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' })
    }
  }

  // File upload component with status & error hints
  function FileField({ field, label, required }) {
    return (
      <div className="seller-file-field">
        <label className="seller-file-label">
          {label} {required && <span className="req-star">*</span>}
          <div className="file-input-wrapper">
            <input
              type="file"
              accept={ACCEPT}
              className="seller-file"
              onChange={(e) => onFile(field, e.target.files && e.target.files[0])}
            />
          </div>
        </label>
        {uploading[field] && <span className="file-hint uploading">Uploading document…</span>}
        {uploadMsg[field] && (
          <span className={'file-hint' + (uploadMsg[field].startsWith('✓') ? ' ok' : ' err')}>
            {uploadMsg[field]}
          </span>
        )}
        {errors[field] && <span className="field-err">{errors[field]}</span>}
      </div>
    )
  }

  if (result) {
    return (
      <Layout>
        <div className="seller-reg-page">
          <div className="seller-success-card">
            <div className="seller-success-tick">✓</div>
            <h2>Registration Submitted Successfully</h2>
            <p>{result.message}</p>
            <div className="seller-success-details">
              <p><strong>Company Name:</strong> {form.businessName}</p>
              <p><strong>Email:</strong> {form.email} | <strong>Contact No.:</strong> {form.phone}</p>
            </div>
            <div className="seller-success-actions">
              <button className="seller-auth-btn" onClick={() => navigate('/seller/login')}>
                Go to Seller Login
              </button>
            </div>
          </div>
        </div>
      </Layout>
    )
  }

  return (
    <Layout>
      {/* Hero Banner */}
      <div className="sell-hero-banner">
        <div className="sell-hero-overlay"></div>
        <div className="sell-hero-content">
          <span className="sell-hero-kicker">GROWKISAN SELLER NETWORK</span>
          <h1 className="sell-hero-title">
            BE SMART, RELAX AND<br />
            SELL WITH <span className="highlight-brand">GROWKISAN</span>
          </h1>
          <p className="sell-hero-subtitle">
            With a few simple steps start your own Online Agriculture Business
          </p>
          <div className="sell-hero-actions">
            <button type="button" className="sell-hero-btn" onClick={scrollToForm}>
              Register Today &rsaquo;
            </button>
            <Link to="/seller/login" className="sell-hero-login-link">
              Already a Seller? Login here &rsaquo;
            </Link>
          </div>
        </div>
        <div className="sell-hero-badge-wrap">
          <div className="sell-hero-card-stat">
            <span className="stat-number">10,000+</span>
            <span className="stat-label">Farmers &amp; Buyers</span>
          </div>
          <div className="sell-hero-card-stat">
            <span className="stat-number">100%</span>
            <span className="stat-label">Verified Payouts</span>
          </div>
        </div>
      </div>

      {/* Seller Requirement Notice Banner */}
      <div className="agribegri-spec-banner">
        <div className="spec-badge">AGRI-VENDOR REQUIREMENTS</div>
        <div className="spec-body">
          <strong>Seller Registration Requirements:</strong>
          <span>• Product Catalogue / Brochure</span> &nbsp;|&nbsp;
          <span>• Price List</span> &nbsp;|&nbsp;
          <span>• Manufacturing / Sale Permission / Distribution License</span>
        </div>
      </div>

      {/* Registration Form */}
      <div className="seller-reg-page" id="seller-register-form">
        <div className="seller-reg">
          {/* Header notice with direct login link */}
          <div className="seller-login-notice">
            <span>Already registered with GrowKisan?</span>
            <Link to="/seller/login" className="seller-login-notice-link">
              Click here to Login to Seller Portal &rsaquo;
            </Link>
          </div>

          <h2 className="seller-reg-title">Seller Registration Form</h2>
          <p className="seller-reg-sub">
            Please provide your company details, login credentials, and verification documents below.
            Once approved by our verification team, your account will be activated to start listing products.
          </p>

          <form className="seller-form" onSubmit={submit} autoComplete="off">
            {/* 1. Company Information */}
            <section className="seller-section">
              <h3 className="seller-section-title">
                <span className="sec-num">1</span> Company Details
              </h3>
              <div className="seller-grid">
                <label className="seller-full">Company Name *
                  <input
                    value={form.businessName}
                    onChange={(e) => set('businessName', e.target.value)}
                    placeholder="e.g. GrowKisan Agro Traders"
                  />
                  {errors.businessName && <span className="field-err">{errors.businessName}</span>}
                </label>

                <label className="seller-full">Company Address *
                  <input
                    value={form.businessAddress}
                    onChange={(e) => set('businessAddress', e.target.value)}
                    placeholder="Building, Street, Industrial Area, City, State, PIN Code"
                  />
                  {errors.businessAddress && <span className="field-err">{errors.businessAddress}</span>}
                </label>

                <label>Email *
                  <input
                    value={form.email}
                    onChange={(e) => set('email', e.target.value)}
                    placeholder="sales@company.com"
                  />
                  {errors.email && <span className="field-err">{errors.email}</span>}
                </label>

                <label>Contact No. *
                  <input
                    value={form.phone}
                    onChange={(e) => set('phone', e.target.value)}
                    maxLength={10}
                    placeholder="10-digit mobile / phone number"
                  />
                  {errors.phone && <span className="field-err">{errors.phone}</span>}
                </label>
                <label className="seller-full">Pickup Warehouse Address (for courier pickup)
                  <input value={form.pickupAddress} onChange={(e) => set('pickupAddress', e.target.value)} placeholder="Leave blank if same as Company Address" />
                </label>
                <label>Pickup City
                  <input value={form.pickupCity} onChange={(e) => set('pickupCity', e.target.value)} placeholder="e.g. Pune" />
                </label>
                <label>Pickup State
                  <input value={form.pickupState} onChange={(e) => set('pickupState', e.target.value)} placeholder="e.g. Maharashtra" />
                </label>
                <label>Pickup Pincode (6-digit)
                  <input value={form.pickupPincode} onChange={(e) => set('pickupPincode', e.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} inputMode="numeric" placeholder="e.g. 411001" />
                </label>
                <label>Pickup Contact Phone
                  <input value={form.pickupPhone} onChange={(e) => set('pickupPhone', e.target.value.replace(/\D/g, '').slice(0, 10))} maxLength={10} placeholder="Leave blank if same as Contact No." />
                </label>
              </div>
            </section>

            {/* 2. Login Credentials */}
            <section className="seller-section">
              <h3 className="seller-section-title">
                <span className="sec-num">2</span> Account &amp; Login Credentials
              </h3>
              <div className="seller-grid">
                <label>Contact Person / Owner Name *
                  <input
                    value={form.ownerName}
                    onChange={(e) => set('ownerName', e.target.value)}
                    placeholder="e.g. Rajesh Sharma"
                  />
                  {errors.ownerName && <span className="field-err">{errors.ownerName}</span>}
                </label>

                <label>Username * (used for portal login)
                  <input
                    value={form.username}
                    onChange={(e) => set('username', e.target.value)}
                    autoComplete="off"
                    placeholder="e.g. rajesh_growkisan"
                  />
                  {errors.username && <span className="field-err">{errors.username}</span>}
                </label>

                <label>Password * (min 6 characters)
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => set('password', e.target.value)}
                    autoComplete="new-password"
                    placeholder="••••••••"
                  />
                  {errors.password && <span className="field-err">{errors.password}</span>}
                </label>

                <label>Confirm Password *
                  <input
                    type="password"
                    value={form.confirmPassword}
                    onChange={(e) => set('confirmPassword', e.target.value)}
                    autoComplete="new-password"
                    placeholder="••••••••"
                  />
                  {errors.confirmPassword && <span className="field-err">{errors.confirmPassword}</span>}
                </label>
              </div>
            </section>

            {/* 3. Verification Documents */}
            <section className="seller-section">
              <h3 className="seller-section-title">
                <span className="sec-num">3</span> Required Documents
              </h3>
              <p className="seller-note">
                📁 Upload documents in PDF, JPG, PNG, Excel or Word format (up to 10 MB each).
                These are verified before granting access to the seller portal.
              </p>
              <div className="seller-grid">
                {/* Product Catalogue / Brochure */}
                <div className="seller-full">
                  <FileField
                    field="catalogueDocUrl"
                    label="• Product Catalogue / Brochure"
                    required
                  />
                </div>

                {/* Price List */}
                <div className="seller-full">
                  <FileField
                    field="priceListDocUrl"
                    label="• Price List Document"
                    required
                  />
                </div>

                {/* Manufacturing / Sale Permission / Distribution License */}
                <div className="seller-full">
                  <FileField
                    field="licenseDocUrl"
                    label="• Manufacturing / Sale Permission / Distribution License"
                    required
                  />
                </div>

                <label>License Number *
                  <input
                    value={form.licenseNumber}
                    onChange={(e) => set('licenseNumber', e.target.value)}
                    required
                    placeholder="e.g. SEED-LIC-2024-987"
                  />
                  {errors.licenseNumber && <span className="field-err">{errors.licenseNumber}</span>}
                </label>

                <label>GST Number *
                  <input
                    value={form.gstNumber}
                    onChange={(e) => set('gstNumber', e.target.value)}
                    maxLength={15}
                    required
                    placeholder="15-character GSTIN"
                  />
                  {errors.gstNumber && <span className="field-err">{errors.gstNumber}</span>}
                </label>
              </div>
            </section>

            {apiError && <p className="seller-auth-error">{apiError}</p>}

            <div className="seller-form-actions">
              <button type="submit" className="seller-auth-btn seller-submit" disabled={busy}>
                {busy ? 'Submitting Application…' : 'Submit Seller Application'}
              </button>
            </div>

            <p className="seller-footer-login-link">
              Already have an account? <Link to="/seller/login">Login to Seller Portal &rsaquo;</Link>
            </p>
          </form>
        </div>
      </div>
    </Layout>
  )
}
