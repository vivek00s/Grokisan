import { Link } from 'react-router-dom'

const categories = ['Seeds', 'Fertilizers', 'Crop Protection', 'Irrigation', 'Farm Tools', 'Organic Farming']
const searchedTerms = ['Seeds', 'Fertilizers', 'Pesticides', 'Farm equipment', 'Irrigation', 'Crop protection']

const footerGroups = [
  {
    title: 'Know GrowKisan',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Shop Products', to: '/products' },
      { label: 'Sell with us', to: '/seller/register' },
    ],
  },
  {
    title: 'Our Policies',
    links: [
      { label: 'Privacy Policy' },
      { label: 'Shipping & Delivery' },
      { label: 'Cancellation Policy' },
      { label: 'Returns' },
      { label: 'Terms of Use' },
    ],
  },
  {
    title: 'Services',
    links: [
      { label: 'Sell with us', to: '/seller/register' },
      { label: 'Customer Login', to: '/login' },
      { label: 'Shopping Cart', to: '/cart' },
    ],
  },
]

const benefits = [
  { icon: '✦', title: 'Farm essentials in one place' },
  { icon: '⌕', title: 'Easy product discovery' },
  { icon: '✓', title: 'Convenient online shopping' },
  { icon: '↺', title: 'Simple order management' },
]

export default function Footer() {
  return (
    <footer className="footer">
      <section className="footer-benefits">
        <div className="footer-container">
          <h2>GrowKisan: your online agriculture shop</h2>
          <div className="footer-benefit-grid">
            {benefits.map((benefit) => (
              <div className="footer-benefit" key={benefit.title}>
                <span className="footer-benefit-icon" aria-hidden="true">{benefit.icon}</span>
                <strong>{benefit.title}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="footer-intro">
        <div className="footer-container footer-intro-inner">
          <div className="footer-brand">
            <span className="brand-name brand-name-footer">GROWKISAN</span>
            <span className="brand-tagline">Grow &bull; Protect &bull; Harvest</span>
          </div>
          <p className="footer-copy">&copy; {new Date().getFullYear()} GrowKisan. All rights reserved.</p>
        </div>
      </div>

      <div className="footer-main">
        <div className="footer-container footer-columns">
          <section className="footer-column">
            <h2>Categories</h2>
            <ul>
              {categories.map((category) => (
                <li key={category}>
                  <Link to="/products" state={{ search: category }}>{category}</Link>
                </li>
              ))}
            </ul>
          </section>

          {footerGroups.map((group) => (
            <section className="footer-column" key={group.title}>
              <h2>{group.title}</h2>
              <ul>
                {group.links.map((item) => (
                  <li key={item.label}>
                    {item.to
                      ? <Link to={item.to}>{item.label}</Link>
                      : <span>{item.label}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="footer-container footer-social-row">
          <p>Connect with GrowKisan</p>
          <div className="footer-social-icons" aria-label="GrowKisan social channels">
            <span aria-label="Facebook">f</span>
            <span aria-label="Instagram">◎</span>
            <span aria-label="YouTube">▶</span>
            <span aria-label="WhatsApp">◔</span>
          </div>
        </div>
      </div>

      <section className="footer-searches">
        <div className="footer-container">
          <h2>Most searched on GrowKisan</h2>
          <div className="footer-search-terms">
            {searchedTerms.map((term) => (
              <Link key={term} to="/products" state={{ search: term }}>{term}</Link>
            ))}
          </div>
        </div>
      </section>

      <a className="footer-call" href="tel:18002031425">
        <span aria-hidden="true">☎</span> Call to Order: <strong>1800-203-1425</strong>
      </a>
    </footer>
  )
}
