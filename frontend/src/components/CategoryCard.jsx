import { Link } from 'react-router-dom'

// A featured category tile (icon, name, Explore link)
export default function CategoryCard({ icon, name, to }) {
  const target = to || `/products?category=${encodeURIComponent(name)}`
  return (
    <Link className="category-card" to={target}>
      <span className="cat-icon" aria-hidden="true">{icon}</span>
      <span className="cat-name">{name}</span>
      <span className="cat-explore">Explore &rarr;</span>
    </Link>
  )
}
