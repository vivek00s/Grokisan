import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import { getUser, clearAuth } from '../utils/auth'
import {
  getAddresses,
  saveAddress,
  deleteAddress,
  setDefaultAddress,
} from '../services/addressService'
import { getUserProfile, updateUserProfile } from '../services/userService'
import { isValidPincode, checkCartServiceability } from '../services/deliveryService'

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'Chandigarh',
]

const EMPTY_FORM = {
  id: null,
  name: '',
  mobile: '',
  pincode: '',
  line1: '',
  line2: '',
  city: '',
  state: 'Karnataka',
  addressType: 'HOME',
  isDefault: false,
}

export default function Profile() {
  const navigate = useNavigate()
  const location = useLocation()
  const [user, setUser] = useState(getUser())

  // Tab: 'personal' or 'addresses'
  const queryParams = new URLSearchParams(location.search)
  const initialTab = queryParams.get('tab') === 'addresses' ? 'addresses' : 'personal'
  const [tab, setTab] = useState(initialTab)

  // Profile Form state
  const [profileName, setProfileName] = useState(user?.name || '')
  const [profileEmail, setProfileEmail] = useState(user?.email || '')
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileMsg, setProfileMsg] = useState({ type: '', text: '' })

  // Addresses state
  const [addresses, setAddresses] = useState([])
  const [loadingAddresses, setLoadingAddresses] = useState(true)
  const [showAddressForm, setShowAddressForm] = useState(false)
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [savingAddress, setSavingAddress] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const [settingDefaultId, setSettingDefaultId] = useState(null)
  const [addressToast, setAddressToast] = useState('')

  // Redirect if guest
  useEffect(() => {
    if (!user?.mobile) {
      navigate('/login', { replace: true })
    }
  }, [user, navigate])

  // Sync tab with URL query parameter changes
  useEffect(() => {
    const t = new URLSearchParams(location.search).get('tab')
    if (t === 'addresses') setTab('addresses')
    else if (t === 'personal') setTab('personal')
  }, [location.search])

  // Fetch updated profile
  useEffect(() => {
    if (user?.mobile) {
      getUserProfile(user.mobile).then((data) => {
        if (data) {
          setUser(data)
          setProfileName(data.name || '')
          setProfileEmail(data.email || '')
        }
      })
    }
  }, [user?.mobile])

  // Load addresses
  useEffect(() => {
    if (!user?.mobile) return
    let cancelled = false
    setLoadingAddresses(true)

    getAddresses(user.mobile)
      .then((list) => {
        if (!cancelled) setAddresses(Array.isArray(list) ? list : [])
      })
      .finally(() => {
        if (!cancelled) setLoadingAddresses(false)
      })

    const onUpdate = () => {
      getAddresses(user.mobile).then((list) => {
        if (!cancelled) setAddresses(Array.isArray(list) ? list : [])
      })
    }
    window.addEventListener('addresses-updated', onUpdate)
    return () => {
      cancelled = true
      window.removeEventListener('addresses-updated', onUpdate)
    }
  }, [user?.mobile])

  // Handle Profile Update
  async function handleProfileSave(e) {
    e.preventDefault()
    setSavingProfile(true)
    setProfileMsg({ type: '', text: '' })

    try {
      const updated = await updateUserProfile({
        name: profileName,
        email: profileEmail,
      })
      setUser(updated)
      setProfileMsg({ type: 'success', text: 'Personal information updated successfully!' })
      setTimeout(() => setProfileMsg({ type: '', text: '' }), 4000)
    } catch (err) {
      setProfileMsg({ type: 'error', text: err?.message || 'Failed to update profile.' })
    } finally {
      setSavingProfile(false)
    }
  }

  // Address Form Actions
  function openAddAddress() {
    setFormData({
      ...EMPTY_FORM,
      name: user?.name || '',
      mobile: user?.mobile || '',
      isDefault: addresses.length === 0,
    })
    setFormError('')
    setShowAddressForm(true)
  }

  function openEditAddress(addr) {
    setFormData({
      id: addr.id,
      name: addr.name || '',
      mobile: addr.mobile || '',
      pincode: addr.pincode || '',
      line1: addr.line1 || '',
      line2: addr.line2 || '',
      city: addr.city || '',
      state: addr.state || 'Karnataka',
      addressType: addr.addressType || 'HOME',
      isDefault: Boolean(addr.isDefault || addr.default),
    })
    setFormError('')
    setShowAddressForm(true)
  }

  function handleFormChange(e) {
    const { name, value, type, checked } = e.target
    if (type === 'checkbox') {
      setFormData((prev) => ({ ...prev, [name]: checked }))
    } else if (name === 'pincode') {
      const cleanPin = value.replace(/\D/g, '').slice(0, 6)
      setFormData((prev) => ({ ...prev, pincode: cleanPin }))
      if (cleanPin.length === 6) {
        checkCartServiceability({ pincode: cleanPin, items: [], subtotal: 0 })
          .then((res) => {
            if (res.city) {
              setFormData((prev) => ({
                ...prev,
                city: prev.city || res.city,
                state: res.state || prev.state,
              }))
            }
          })
          .catch(() => {})
      }
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }))
    }
  }

  async function handleAddressSubmit(e) {
    e.preventDefault()
    setFormError('')

    if (!formData.name.trim() || !formData.mobile.trim() || !formData.line1.trim() || !formData.city.trim() || !formData.pincode.trim()) {
      setFormError('Please fill in all mandatory fields.')
      return
    }
    if (!isValidPincode(formData.pincode)) {
      setFormError('Please enter a valid 6-digit Indian pincode.')
      return
    }

    setSavingAddress(true)
    try {
      await saveAddress(formData)
      setShowAddressForm(false)
      const list = await getAddresses(user.mobile)
      setAddresses(list)
      setAddressToast('Address saved successfully!')
      setTimeout(() => setAddressToast(''), 3500)
    } catch (err) {
      setFormError(err?.message || 'Failed to save address. Please try again.')
    } finally {
      setSavingAddress(false)
    }
  }

  async function handleSetDefault(id) {
    setSettingDefaultId(id)
    try {
      const updated = await setDefaultAddress(id, user.mobile)
      setAddresses(updated)
      setAddressToast('Default delivery address updated successfully!')
      setTimeout(() => setAddressToast(''), 3500)
    } catch (err) {
      console.error(err)
    } finally {
      setSettingDefaultId(null)
    }
  }

  async function handleDelete(id) {
    try {
      await deleteAddress(id, user.mobile)
      setDeleteConfirmId(null)
      const list = await getAddresses(user.mobile)
      setAddresses(list)
      setAddressToast('Address deleted successfully.')
      setTimeout(() => setAddressToast(''), 3500)
    } catch (err) {
      console.error(err)
    }
  }

  function promptLogout() {
    setShowLogoutConfirm(true)
  }

  function confirmLogout() {
    setShowLogoutConfirm(false)
    clearAuth()
    navigate('/')
  }

  const displayName = user?.name?.trim() || 'GrowKisan Customer'
  const userInitial = displayName ? displayName[0].toUpperCase() : 'U'

  return (
    <Layout>
      <div className="profile-page-wrapper">
        <div className="profile-breadcrumb">
          <Link to="/">Home</Link> <span>&rsaquo;</span> <span>My Account</span>
        </div>

        <div className="profile-layout-grid">
          {/* Left Sidebar */}
          <aside className="profile-sidebar">
            <div className="profile-sidebar-user">
              <div className="profile-sidebar-avatar">
                {userInitial}
              </div>
              <div className="profile-sidebar-meta">
                <span className="profile-sidebar-greeting">Hello,</span>
                <span className="profile-sidebar-name">{displayName}</span>
                <span className="profile-sidebar-phone">+91 {user?.mobile}</span>
              </div>
            </div>

            <nav className="profile-sidebar-nav">
              <button
                type="button"
                className={`profile-nav-item ${tab === 'personal' ? 'active' : ''}`}
                onClick={() => setTab('personal')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="7" r="4" />
                  <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
                </svg>
                <span>Personal Information</span>
              </button>

              <button
                type="button"
                className={`profile-nav-item ${tab === 'addresses' ? 'active' : ''}`}
                onClick={() => setTab('addresses')}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>Manage Addresses</span>
                {addresses.length > 0 && <span className="profile-nav-count">{addresses.length}</span>}
              </button>

              <Link to="/orders" className="profile-nav-item">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 8.5 12 4 3 8.5v7L12 20l9-4.5v-7Z" strokeLinejoin="round" />
                  <path d="m3 8.5 9 4.5 9-4.5M12 13v7" strokeLinejoin="round" />
                </svg>
                <span>My Orders</span>
              </Link>

              <Link to="/wishlist" className="profile-nav-item">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <span>My Wishlist</span>
              </Link>

              <div className="profile-nav-divider" />

              <button type="button" className="profile-nav-item profile-nav-logout" onClick={promptLogout}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>Log Out</span>
              </button>
            </nav>
          </aside>

          {/* Right Main Content */}
          <main className="profile-content-card">
            {tab === 'personal' && (
              <section className="profile-section">
                <div className="profile-section-header">
                  <h2>Personal Information</h2>
                  <p className="profile-section-sub">Manage your personal details and contact info.</p>
                </div>

                {profileMsg.text && (
                  <div className={`profile-alert ${profileMsg.type}`}>
                    {profileMsg.type === 'success' ? '✓ ' : '✕ '}
                    {profileMsg.text}
                  </div>
                )}

                <form className="profile-form" onSubmit={handleProfileSave}>
                  <div className="form-group-grid">
                    <div className="form-field">
                      <label htmlFor="p-name">Full Name</label>
                      <input
                        id="p-name"
                        type="text"
                        placeholder="e.g. Mahesh Rathod"
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="p-mobile">Mobile Number</label>
                      <div className="input-with-badge">
                        <input
                          id="p-mobile"
                          type="text"
                          value={user?.mobile || ''}
                          readOnly
                          disabled
                          className="input-disabled"
                        />
                        <span className="badge-verified">✓ Verified</span>
                      </div>
                      <small className="field-hint">Primary number used for OTP logins.</small>
                    </div>

                    <div className="form-field full-width">
                      <label htmlFor="p-email">Email Address</label>
                      <input
                        id="p-email"
                        type="email"
                        placeholder="e.g. mahesh@example.com"
                        value={profileEmail}
                        onChange={(e) => setProfileEmail(e.target.value)}
                      />
                      <small className="field-hint">Used for order receipts and invoice updates.</small>
                    </div>
                  </div>

                  <div className="form-action-row">
                    <button type="submit" className="btn btn-success" disabled={savingProfile}>
                      {savingProfile ? 'SAVING...' : 'SAVE CHANGES'}
                    </button>
                  </div>
                </form>

                <div className="profile-faq-box">
                  <h3>FAQs</h3>
                  <div className="faq-item">
                    <h4>What happens when I update my email address?</h4>
                    <p>Your order notifications and tax invoices will be sent to your new email address.</p>
                  </div>
                  <div className="faq-item">
                    <h4>Can I change my mobile number?</h4>
                    <p>Since your mobile number is your primary account identity, to change numbers, please log in with the new number.</p>
                  </div>
                </div>
              </section>
            )}

            {tab === 'addresses' && (
              <section className="profile-section">
                <div className="profile-section-header between">
                  <div>
                    <h2>Manage Addresses</h2>
                    <p className="profile-section-sub">
                      Add and manage delivery addresses for easy checkout.
                    </p>
                  </div>
                  {!showAddressForm && (
                    <button
                      type="button"
                      className="btn-add-address-trigger"
                      onClick={openAddAddress}
                    >
                      <span className="plus-icon">+</span> ADD A NEW ADDRESS
                    </button>
                  )}
                </div>

                {/* Inline Add / Edit Address Form */}
                {showAddressForm && (
                  <div className="address-form-box">
                    <div className="address-form-header">
                      <h3>{formData.id ? 'Edit Address' : 'Add New Delivery Address'}</h3>
                      <button
                        type="button"
                        className="btn-close-form"
                        onClick={() => setShowAddressForm(false)}
                      >
                        ✕
                      </button>
                    </div>

                    <form onSubmit={handleAddressSubmit}>
                      <div className="address-form-grid">
                        <div className="form-field">
                          <label>Full Name*</label>
                          <input
                            type="text"
                            name="name"
                            value={formData.name}
                            onChange={handleFormChange}
                            placeholder="Recipient full name"
                            required
                          />
                        </div>

                        <div className="form-field">
                          <label>10-digit Mobile Number*</label>
                          <input
                            type="tel"
                            name="mobile"
                            value={formData.mobile}
                            onChange={handleFormChange}
                            maxLength={10}
                            placeholder="Mobile number"
                            required
                          />
                        </div>

                        <div className="form-field">
                          <label>Pincode*</label>
                          <input
                            type="text"
                            name="pincode"
                            value={formData.pincode}
                            onChange={handleFormChange}
                            maxLength={6}
                            placeholder="6-digit pincode"
                            required
                          />
                        </div>

                        <div className="form-field">
                          <label>City / District*</label>
                          <input
                            type="text"
                            name="city"
                            value={formData.city}
                            onChange={handleFormChange}
                            placeholder="City"
                            required
                          />
                        </div>

                        <div className="form-field full-width">
                          <label>Flat, House no., Building, Farm / Plot*</label>
                          <input
                            type="text"
                            name="line1"
                            value={formData.line1}
                            onChange={handleFormChange}
                            placeholder="House / Flat / Farm details"
                            required
                          />
                        </div>

                        <div className="form-field full-width">
                          <label>Area, Colony, Street, Sector, Village (optional)</label>
                          <input
                            type="text"
                            name="line2"
                            value={formData.line2}
                            onChange={handleFormChange}
                            placeholder="Street or Area landmark"
                          />
                        </div>

                        <div className="form-field">
                          <label>State*</label>
                          <select
                            name="state"
                            value={formData.state}
                            onChange={handleFormChange}
                            required
                          >
                            {INDIAN_STATES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </div>

                        <div className="form-field">
                          <label>Address Type</label>
                          <div className="address-type-chips">
                            {['HOME', 'WORK', 'FARM'].map((type) => (
                              <label
                                key={type}
                                className={`type-chip ${formData.addressType === type ? 'selected' : ''}`}
                              >
                                <input
                                  type="radio"
                                  name="addressType"
                                  value={type}
                                  checked={formData.addressType === type}
                                  onChange={handleFormChange}
                                />
                                <span>{type === 'FARM' ? 'Farm / Nursery' : type}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="default-checkbox-wrapper">
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            name="isDefault"
                            checked={formData.isDefault}
                            onChange={handleFormChange}
                            disabled={addresses.length === 0}
                          />
                          <span>Make this my default delivery address</span>
                        </label>
                      </div>

                      {formError && <p className="form-error">{formError}</p>}

                      <div className="address-form-actions">
                        <button type="submit" className="btn btn-success" disabled={savingAddress}>
                          {savingAddress ? 'SAVING...' : 'SAVE ADDRESS'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => setShowAddressForm(false)}
                        >
                          CANCEL
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Addresses Cards Grid */}
                {loadingAddresses ? (
                  <p className="shop-empty">Loading your saved addresses…</p>
                ) : addresses.length === 0 ? (
                  <div className="address-empty-state">
                    <div className="address-empty-icon">📍</div>
                    <h3>No saved addresses found</h3>
                    <p>Add an address to enjoy 1-click faster checkout on all agricultural products!</p>
                    <button
                      type="button"
                      className="btn btn-success"
                      onClick={openAddAddress}
                      style={{ marginTop: 14 }}
                    >
                      + ADD NEW ADDRESS
                    </button>
                  </div>
                ) : (
                  <>
                    {addressToast && (
                      <div className="address-toast-alert">
                        <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <span>{addressToast}</span>
                      </div>
                    )}
                    <div className="saved-addresses-list">
                      {addresses.map((addr) => (
                        <div
                          className={`address-card ${addr.isDefault ? 'is-default' : ''}`}
                          key={addr.id}
                        >
                          <div className="address-card-top">
                            <div className="address-badges">
                              <span className="address-type-badge">
                                {addr.addressType || 'HOME'}
                              </span>
                              {addr.isDefault && (
                                <span className="address-default-badge">
                                  ✓ DEFAULT ADDRESS
                                </span>
                              )}
                            </div>
                            <div className="address-actions-menu">
                              <button
                                type="button"
                                className="addr-btn-edit"
                                onClick={() => openEditAddress(addr)}
                                title="Edit this address"
                              >
                                Edit
                              </button>
                              <span className="addr-action-sep">•</span>
                              <button
                                type="button"
                                className="addr-btn-delete"
                                onClick={() => setDeleteConfirmId(addr.id)}
                                title="Delete this address"
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          <div className="address-card-body">
                            <div className="address-card-recipient">
                              <strong>{addr.name}</strong>
                              <span className="address-card-phone">{addr.mobile}</span>
                            </div>
                            <div className="address-card-text">
                              {addr.line1}
                              {addr.line2 ? `, ${addr.line2}` : ''}
                              <br />
                              {addr.city}, {addr.state} - <strong>{addr.pincode}</strong>
                            </div>
                          </div>

                          <div className="address-card-footer">
                            {addr.isDefault ? (
                              <div className="address-default-indicator">
                                <svg width="15" height="15" viewBox="0 0 20 20" fill="currentColor">
                                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                                </svg>
                                <span>Default Delivery Address</span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="btn-set-default"
                                onClick={() => handleSetDefault(addr.id)}
                                disabled={settingDefaultId === addr.id}
                                title="Set as default delivery address"
                              >
                                {settingDefaultId === addr.id ? 'Setting Default…' : '★ Set as Default Address'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* Delete Confirmation Modal */}
                {deleteConfirmId && (
                  <div className="modal-overlay">
                    <div className="modal-dialog">
                      <h3>Delete Address?</h3>
                      <p>Are you sure you want to delete this address? This cannot be undone.</p>
                      <div className="modal-actions">
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => setDeleteConfirmId(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ background: 'var(--red)', color: '#fff' }}
                          onClick={() => handleDelete(deleteConfirmId)}
                        >
                          Yes, Delete
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Logout Confirmation Modal */}
                {showLogoutConfirm && (
                  <div className="modal-overlay" onClick={() => setShowLogoutConfirm(false)}>
                    <div className="modal-dialog logout-confirm-dialog" onClick={(e) => e.stopPropagation()}>
                      <div className="logout-confirm-icon-box">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#d32f2f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                          <polyline points="16 17 21 12 16 7" />
                          <line x1="21" y1="12" x2="9" y2="12" />
                        </svg>
                      </div>
                      <h3 className="logout-confirm-title">Sign out of GrowKisan?</h3>
                      <p className="logout-confirm-desc">
                        Are you sure you want to log out? You can easily sign back in anytime using your mobile number.
                      </p>
                      <div className="logout-confirm-actions">
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => setShowLogoutConfirm(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-action"
                          onClick={confirmLogout}
                        >
                          Yes, Log Out
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      </div>
    </Layout>
  )
}
