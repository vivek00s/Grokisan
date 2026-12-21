import { useState, useEffect } from 'react'

let toastListener = null

export function showToast(message, type = 'info', duration = 2800) {
  if (toastListener) {
    toastListener({ message, type, duration })
  }
}

export default function Toast() {
  const [toast, setToast] = useState(null)

  useEffect(() => {
    toastListener = (data) => {
      setToast(data)
    }
    return () => {
      toastListener = null
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      setToast(null)
    }, toast.duration || 2800)
    return () => clearTimeout(timer)
  }, [toast])

  if (!toast) return null

  return (
    <div className={`gk-toast gk-toast-${toast.type || 'info'}`} role="status" aria-live="polite">
      <div className="gk-toast-content">
        <span>{toast.message}</span>
      </div>
    </div>
  )
}
