import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Layout from '../../../components/Layout'
import { sellerLogin } from './api'
import { saveSeller } from '../../../utils/sellerAuth'
import './style.css'

export default function SellerLogin() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!username.trim() || !password) {
      setError('Please enter your username and password.')
      return
    }
    setLoading(true)
    try {
      const result = await sellerLogin(username.trim(), password)
      saveSeller(result) // { token, seller }
      navigate('/seller/dashboard', { replace: true })
    } catch (err) {
      // PENDING / DEACTIVATED / REJECTED status messages come from the backend.
      setError(err?.response?.data?.message || 'Login failed. Please verify your credentials.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Layout>
      <div className="seller-auth-page">
        <div className="seller-auth-card">
          <div className="seller-auth-badge">SELLER PORTAL</div>
          <h1 className="seller-auth-title">Seller Login</h1>
          <p className="seller-auth-sub">Log in to manage your inventory, products, and orders.</p>

          <form onSubmit={submit}>
            <label className="seller-auth-label" htmlFor="username">Username</label>
            <input
              id="username"
              className="seller-auth-input"
              type="text"
              placeholder="e.g. seller1"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />

            <label className="seller-auth-label" htmlFor="password">Password</label>
            <input
              id="password"
              className="seller-auth-input"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />

            {error && <p className="seller-auth-error">{error}</p>}

            <button type="submit" className="seller-auth-btn" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign In to Seller Portal'}
            </button>
          </form>

          <div className="seller-auth-foot">
            <p className="seller-register-prompt">
              Don't have a seller account yet?{' '}
              <Link to="/seller/register" className="seller-auth-link">
                Register to Sell with us &rsaquo;
              </Link>
            </p>
            <div className="seller-demo-hint">
              <span>Demo Account:</span>
              <code>seller1</code> / <code>seller123</code>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
