import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Automatically scrolls window to top on every route transition.
 * Fixes single-page app (SPA) issue where scroll position is preserved
 * when navigating from the bottom of one page to another.
 */
export default function ScrollToTop() {
  const { pathname, search } = useLocation()

  useEffect(() => {
    // Immediate scroll to top on route change
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant',
    })
  }, [pathname, search])

  return null
}
