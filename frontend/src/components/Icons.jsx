// Inline SVG icons (no external icon dependency). Each takes an optional size.
const base = (size = 16) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' })

export const EyeIcon = ({ size }) => (
  <svg {...base(size)}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
)
export const EditIcon = ({ size }) => (
  <svg {...base(size)}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
)
export const CheckIcon = ({ size }) => (
  <svg {...base(size)}><path d="M20 6L9 17l-5-5" /></svg>
)
export const XIcon = ({ size }) => (
  <svg {...base(size)}><path d="M18 6L6 18" /><path d="M6 6l12 12" /></svg>
)
export const PowerIcon = ({ size }) => (
  <svg {...base(size)}><path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><line x1="12" y1="2" x2="12" y2="12" /></svg>
)
export const RefreshIcon = ({ size }) => (
  <svg {...base(size)}><path d="M23 4v6h-6" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg>
)
export const ShieldCheckIcon = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></svg>
)
export const ClipboardCheckIcon = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><rect x="8" y="2" width="8" height="4" rx="1" ry="1" /><path d="M9 14l2 2 4-4" /></svg>
)
export const ImageIcon = ({ size = 16 }) => (
  <svg {...base(size)}><rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><circle cx="8.5" cy="8.5" r="1.5" /><polyline points="21 15 16 10 5 21" /></svg>
)
export const AlertCircleIcon = ({ size = 16 }) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
)
export const BarChartIcon = ({ size = 16 }) => (
  <svg {...base(size)}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>
)
export const UsersIcon = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
)

export const CartOutlineIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="9" cy="21" r="1" />
    <circle cx="20" cy="21" r="1" />
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
  </svg>
)

export const LightningCartIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="21" r="1" />
    <circle cx="19" cy="21" r="1" />
    <path d="M2 2h3l2.4 11.2a2 2 0 0 0 2 1.6h9.6a2 2 0 0 0 1.95-1.57l1.35-6.23H6" />
    <polygon points="13 2 9 8 13 8 11 13 16 6.5 12.5 6.5 14 2" fill="currentColor" stroke="none" />
  </svg>
)

export const LocationPinIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
)

export const IndiaFlagIcon = ({ width = 20, height = 14 }) => (
  <svg width={width} height={height} viewBox="0 0 20 14" fill="none" style={{ borderRadius: 2, boxShadow: '0 0 1px rgba(0,0,0,0.35)', flexShrink: 0 }} aria-hidden="true">
    <rect width="20" height="4.67" fill="#FF9933" />
    <rect y="4.67" width="20" height="4.67" fill="#FFFFFF" />
    <rect y="9.33" width="20" height="4.67" fill="#138808" />
    <circle cx="10" cy="7" r="1.8" stroke="#000080" strokeWidth="0.5" fill="none" />
    <circle cx="10" cy="7" r="0.4" fill="#000080" />
  </svg>
)
