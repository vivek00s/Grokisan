import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import ProductCard from '../components/ProductCard'
import { getProducts } from '../services/productService'
import { CATEGORY_DEFINITIONS, ALL_DUMMY_PRODUCTS } from '../data/dummyProducts'

export default function Products() {
  const location = useLocation()
  const navigate = useNavigate()
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState(location.state?.search || '')
  const [sort, setSort] = useState('newest')
  const [inStockOnly, setInStockOnly] = useState(false)
  const [offersOnly, setOffersOnly] = useState(false)

  const urlCategory = new URLSearchParams(location.search).get('category') || ''
  const [selectedCategory, setSelectedCategory] = useState(urlCategory || location.state?.category || 'all')

  useEffect(() => {
    const currentParam = new URLSearchParams(location.search).get('category') || ''
    setSelectedCategory(currentParam || 'all')
  }, [location.search])

  useEffect(() => {
    getProducts()
      .then((data) => {
        const list = Array.isArray(data) ? data : []
        const approved = list.filter((p) => String(p.approvalStatus || '').toUpperCase() === 'APPROVED')
        
        // Merge real approved items with dummy items so all categories are fully stocked
        const combined = [...approved]
        for (const dummy of ALL_DUMMY_PRODUCTS) {
          if (!combined.some((item) => item.id === dummy.id || item.name === dummy.name)) {
            combined.push(dummy)
          }
        }
        setProducts(combined)
      })
      .catch(() => {
        setProducts(ALL_DUMMY_PRODUCTS)
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (typeof location.state?.search === 'string') setQuery(location.state.search)
  }, [location.state?.search])

  const handleCategoryChange = (catName) => {
    setSelectedCategory(catName)
    const params = new URLSearchParams(location.search)
    if (catName === 'all') {
      params.delete('category')
    } else {
      params.set('category', catName)
    }
    const newSearch = params.toString()
    navigate({ pathname: '/products', search: newSearch ? `?${newSearch}` : '' }, { replace: true })
  }

  const sellPrice = (p) => {
    const price = Number(p.price || 0)
    if (p.offerActive && Number(p.offerPrice) > 0) return Number(p.offerPrice)
    const d = Number(p.discountPercent || 0)
    return d > 0 ? price - (price * d) / 100 : price
  }

  const visible = useMemo(() => {
    let list = [...products]
    const q = query.trim().toLowerCase()
    if (q) {
      list = list.filter((p) =>
        [p.name, p.brand, p.sku, p.category, p.subcategory].filter(Boolean).some((v) =>
          String(v).toLowerCase().includes(q)
        )
      )
    }
    if (selectedCategory && selectedCategory !== 'all') {
      list = list.filter(
        (p) => String(p.category || '').trim().toLowerCase() === selectedCategory.trim().toLowerCase()
      )
    }
    if (inStockOnly) list = list.filter((p) => p.stockQuantity > 0)
    if (offersOnly) list = list.filter((p) => p.offerActive || (p.discountPercent && p.discountPercent > 0))
    if (sort === 'price-low') list.sort((a, b) => sellPrice(a) - sellPrice(b))
    else if (sort === 'price-high') list.sort((a, b) => sellPrice(b) - sellPrice(a))
    else if (sort === 'name') list.sort((a, b) => String(a.name).localeCompare(String(b.name)))
    return list
  }, [products, query, selectedCategory, sort, inStockOnly, offersOnly])

  return (
    <Layout>
      <div className="shop-header">
        <h1 className="page-title">
          {selectedCategory && selectedCategory !== 'all' ? `${selectedCategory} Products` : 'Shop Products'}
        </h1>
        <p className="shop-subhead">
          {selectedCategory && selectedCategory !== 'all'
            ? `Explore certified ${selectedCategory.toLowerCase()} directly from verified agricultural sellers.`
            : 'Explore farm essentials across all agricultural categories with secure ordering and doorstep delivery.'}
        </p>
      </div>

      {/* Category Pills Bar */}
      <div className="category-filter-bar">
        <button
          type="button"
          className={`category-filter-chip ${selectedCategory === 'all' ? 'active' : ''}`}
          onClick={() => handleCategoryChange('all')}
        >
          All Categories
        </button>
        {CATEGORY_DEFINITIONS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`category-filter-chip ${selectedCategory === c.name ? 'active' : ''}`}
            onClick={() => handleCategoryChange(c.name)}
          >
            <span className="cat-chip-icon">{c.icon}</span>
            {c.name}
          </button>
        ))}
      </div>

      <div className="shop-toolbar">
        <input
          className="shop-search"
          placeholder="Search products, brands, crops..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="shop-select" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Sort: Newest</option>
          <option value="price-low">Price: Low to High</option>
          <option value="price-high">Price: High to Low</option>
          <option value="name">Name: A–Z</option>
        </select>
        <label className="shop-check">
          <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
          In stock
        </label>
        <label className="shop-check">
          <input type="checkbox" checked={offersOnly} onChange={(e) => setOffersOnly(e.target.checked)} />
          Offers only
        </label>
      </div>

      {loading ? (
        <p className="shop-empty">Loading products…</p>
      ) : visible.length === 0 ? (
        <div className="shop-empty-wrap">
          <p className="shop-empty">
            No products found matching your filters.
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setQuery('')
              setSelectedCategory('all')
              setInStockOnly(false)
              setOffersOnly(false)
            }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <p className="shop-count">
            Showing <strong>{visible.length}</strong> product{visible.length !== 1 ? 's' : ''}
            {selectedCategory !== 'all' && (
              <span> in <strong>{selectedCategory}</strong></span>
            )}
          </p>
          <div className="product-grid">
            {visible.map((p, i) => (
              <ProductCard key={p.id ?? i} product={p} />
            ))}
          </div>
        </>
      )}
    </Layout>
  )
}
