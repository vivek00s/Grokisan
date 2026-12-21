import { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import Layout from '../components/Layout'
import Hero from '../components/Hero'
import CategoryCard from '../components/CategoryCard'
import ProductCard from '../components/ProductCard'
import { getProducts } from '../services/productService'
import { CATEGORY_DEFINITIONS, ALL_DUMMY_PRODUCTS } from '../data/dummyProducts'

export default function Home() {
  const [dbProducts, setDbProducts] = useState([])

  useEffect(() => {
    getProducts()
      .then((data) => {
        if (Array.isArray(data)) {
          // Strictly enforce: only APPROVED products are visible on buyer homepage
          const approved = data.filter((p) => String(p.approvalStatus || '').toUpperCase() === 'APPROVED')
          if (approved.length > 0) setDbProducts(approved)
        }
      })
      .catch(() => {
        // Backend not reachable or empty table: dummy products will be used
      })
  }, [])

  // Build the product pool for Popular Products:
  // Combines approved DB products with top dummy items
  const popularProducts = useMemo(() => {
    const list = [...dbProducts]
    for (const p of ALL_DUMMY_PRODUCTS) {
      if (list.length >= 8) break
      if (!list.some((existing) => existing.id === p.id || existing.name === p.name)) {
        list.push(p)
      }
    }
    return list.slice(0, 8)
  }, [dbProducts])

  // Helper to get products for a specific category
  const getProductsForCategory = (cat) => {
    const realMatches = dbProducts.filter(
      (p) => String(p.category || '').trim().toLowerCase() === cat.name.trim().toLowerCase()
    )
    const dummyMatches = cat.products || []
    const combined = [...realMatches]
    for (const dp of dummyMatches) {
      if (!combined.some((p) => p.id === dp.id || p.name === dp.name)) {
        combined.push(dp)
      }
    }
    return combined.slice(0, 4)
  }

  return (
    <Layout>
      <Hero />

      {/* Featured Categories */}
      <section className="section">
        <div className="section-head-row">
          <div>
            <h2 className="section-title">Featured categories</h2>
            <p className="section-subtitle">Browse farm essentials by category with verified quality assurance</p>
          </div>
          <Link to="/products" className="section-view-all">
            View All Categories &rarr;
          </Link>
        </div>
        <div className="category-grid">
          {CATEGORY_DEFINITIONS.map((c) => (
            <CategoryCard key={c.id} icon={c.icon} name={c.name} />
          ))}
        </div>
      </section>

      {/* Popular Products */}
      <section className="section">
        <div className="section-head-row">
          <div>
            <h2 className="section-title">Popular products</h2>
            <p className="section-subtitle">Top rated choices trusted by farmers across the country</p>
          </div>
          <Link to="/products" className="section-view-all">
            Explore All &rarr;
          </Link>
        </div>
        <div className="product-grid">
          {popularProducts.map((p, i) => (
            <ProductCard key={p.id ?? i} product={p} />
          ))}
        </div>
      </section>

      {/* Dedicated Section for Each Category */}
      {CATEGORY_DEFINITIONS.map((cat) => {
        const catProducts = getProductsForCategory(cat)
        return (
          <section key={cat.id} className="section category-showcase-section" id={`cat-sec-${cat.id}`}>
            <div className="section-head-row">
              <div className="category-section-title-wrap">
                <div className="cat-sec-badge" style={{ borderColor: cat.badgeColor }}>
                  <span className="cat-sec-icon">{cat.icon}</span>
                  <span className="cat-sec-tag">{cat.highlight || 'VERIFIED'}</span>
                </div>
                <div>
                  <h2 className="section-title category-sec-heading">{cat.name}</h2>
                  <p className="section-subtitle">{cat.tagline}</p>
                </div>
              </div>
              <Link
                to={`/products?category=${encodeURIComponent(cat.name)}`}
                className="section-view-all btn-view-cat"
              >
                View All {cat.name} &rarr;
              </Link>
            </div>

            <div className="product-grid">
              {catProducts.map((p, i) => (
                <ProductCard key={p.id ?? `${cat.id}-${i}`} product={p} />
              ))}
            </div>
          </section>
        )
      })}
    </Layout>
  )
}
