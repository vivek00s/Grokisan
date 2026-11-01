import { Navigate } from 'react-router-dom'
import { isSellerLoggedIn } from '../utils/sellerAuth'

// Protects seller pages. A seller only holds a token if the backend issued one,
// and the backend issues tokens ONLY to ACTIVE sellers — so pending/rejected/
// deactivated accounts can never reach these routes. Every seller API call is
// also re-checked server-side (requireActive), so this is defence-in-depth, not
// the only gate.
export default function RequireSeller({ children }) {
  return isSellerLoggedIn() ? children : <Navigate to="/seller/login" replace />
}
