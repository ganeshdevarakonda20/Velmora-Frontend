import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FiSliders, FiMoreVertical, FiChevronDown, FiX } from 'react-icons/fi'
import { getAllProducts, searchProducts } from '../api/productApi'
import ProductCard from '../components/ProductCard'
import './ProductsPage.css'

const POPULAR_BRANDS = ['ZARA', 'SNITCH', 'RARE RABBIT', "LEVI'S", 'H&M', 'SUPERDRY', 'THE SOULED STORE', 'FLYING MACHINE']
const CATEGORY_FILTERS = ['All', 'T-Shirts', 'Shirts', 'Pants', 'Jeans', 'Track Pants', 'Kurtas', 'Co-ord Sets', 'Women Tops', 'Women Dresses', 'Footwear', 'Kids']
const GENDER_FILTERS = ['All', 'Men', 'Women']

function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const searchQuery = searchParams.get('search') || ''
  const categoryParam = searchParams.get('category') || 'All'
  const brandParam = searchParams.get('brand') || 'All'
  const genderParam = searchParams.get('gender') || ''

  const [products, setProducts] = useState([])
  const [selectedCategory, setSelectedCategory] = useState(categoryParam)
  const [selectedBrand, setSelectedBrand] = useState(brandParam)
  const [selectedGender, setSelectedGender] = useState(genderParam ? (genderParam.toLowerCase() === 'women' ? 'Women' : 'Men') : 'All')
  const [priceCeiling, setPriceCeiling] = useState(15000)
  const [sortBy, setSortBy] = useState('popular')
  const [filterOpen, setFilterOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  const filterRef = useRef(null)

  useEffect(() => {
    setSelectedCategory(categoryParam)
  }, [categoryParam])

  useEffect(() => {
    setSelectedBrand(brandParam)
  }, [brandParam])

  useEffect(() => {
    if (!genderParam) {
      setSelectedGender('All')
    } else {
      setSelectedGender(genderParam.toLowerCase() === 'women' ? 'Women' : 'Men')
    }
  }, [genderParam])

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setFilterOpen(false)
      }
    }
    if (filterOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [filterOpen])

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      try {
        let prods = []
        if (searchQuery.trim()) {
          setSelectedCategory('All')
          setSelectedBrand('All')
          const res = await searchProducts(searchQuery.trim())
          prods = res.data || []

          if (prods.length === 0) {
            const allRes = await getAllProducts()
            const allProds = allRes.data || []
            const q = searchQuery.trim().toLowerCase()
            const singularQ = q.endsWith('s') && q.length > 3 ? q.slice(0, -1) : q
            prods = allProds.filter(p => {
              const hay = [
                p.productName || p.name || '',
                p.brand || '',
                p.category?.categoryName || p.categoryName || '',
                p.description || ''
              ].join(' ').toLowerCase()
              return hay.includes(q) || hay.includes(singularQ)
            })
          }
        } else {
          const res = await getAllProducts()
          prods = res.data || []
        }
        setProducts(prods)
      } catch (err) {
        console.error('Error fetching catalog', err)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [searchQuery])

  // Filter Pipeline
  const filteredProducts = products.filter(p => {
    const rawName = (p.productName || p.name || '')
    const pName = rawName.toLowerCase()
    const pBrand = (p.brand || rawName.split(' ')[0] || '').toLowerCase()
    const pCat = (p.category?.categoryName || p.categoryName || '').toLowerCase()

    // 1. Gender Filter
    if (selectedGender !== 'All') {
      const g = selectedGender.toLowerCase()
      const isWomen = pCat.includes('women') || pName.includes('women') || pCat.includes('dress') || pCat.includes('top')
      if (g === 'women' && !isWomen) return false
      if (g === 'men' && isWomen) return false
    }

    // 2. Category Filter
    let matchesCategory = true
    const activeCat = selectedCategory.toLowerCase()
    if (activeCat !== 'all') {
      if (activeCat === 'topwear' || activeCat === 'top wear') {
        matchesCategory = pCat.includes('shirt') || pCat.includes('top') || pName.includes('shirt') || pName.includes('tee')
      } else if (activeCat === 'bottomwear' || activeCat === 'bottom wear') {
        matchesCategory = pCat.includes('pant') || pCat.includes('cargo') || pCat.includes('denim') || pName.includes('pant') || pName.includes('jean')
      } else if (activeCat === 'ethnic' || activeCat === 'ethnic wear') {
        matchesCategory = pCat.includes('kurta') || pName.includes('kurta') || pName.includes('ethnic')
      } else if (activeCat === 'footwear') {
        matchesCategory = pCat.includes('footwear') || pName.includes('shoe') || pName.includes('sneaker') || pName.includes('boot') || pName.includes('heel') || pName.includes('loafer') || pName.includes('mule')
      } else if (activeCat === 'kids') {
        matchesCategory = pCat.includes('kids') || pName.includes('kids') || pName.includes('boy') || pName.includes('girl')
      } else {
        matchesCategory = pCat.includes(activeCat) || pName.includes(activeCat)
      }
    }

    // 3. Brand Filter
    const matchesBrand = selectedBrand === 'All' ||
      pBrand.includes(selectedBrand.toLowerCase()) ||
      pName.includes(selectedBrand.toLowerCase())

    // 4. Price Filter
    const matchesPrice = (p.price || 0) <= priceCeiling

    return matchesCategory && matchesBrand && matchesPrice
  })

  // Sort Pipeline
  const sortedProducts = [...filteredProducts].sort((a, b) => {
    if (sortBy === 'priceLow') return (a.price || 0) - (b.price || 0)
    if (sortBy === 'priceHigh') return (b.price || 0) - (a.price || 0)
    if (sortBy === 'discount') return ((b.actualPrice || b.price * 1.8) - b.price) - ((a.actualPrice || a.price * 1.8) - a.price)
    return (b.productId || b.id || 0) - (a.productId || a.id || 0)
  })

  const activeFilterCount =
    (selectedGender !== 'All' ? 1 : 0) +
    (selectedCategory !== 'All' ? 1 : 0) +
    (selectedBrand !== 'All' ? 1 : 0) +
    (priceCeiling < 15000 ? 1 : 0)

  const clearAllFilters = () => {
    setSelectedGender('All')
    setSelectedCategory('All')
    setSelectedBrand('All')
    setPriceCeiling(15000)
    setSearchParams({})
  }

  const getPageTitle = () => {
    if (searchQuery) return `Search: "${searchQuery}"`
    if (selectedBrand !== 'All' && selectedCategory !== 'All') return `${selectedBrand} • ${selectedCategory}`
    if (selectedBrand !== 'All') return `${selectedBrand} COLLECTION`
    if (selectedGender !== 'All') return `${selectedGender.toUpperCase()}'S COLLECTION`
    if (selectedCategory !== 'All') return `${selectedCategory.toUpperCase()}`
    return 'ALL COLLECTIONS'
  }

  return (
    <div className="ajio-products-page container">
      {/* Compact Header */}
      <div className="catalog-top-header">
        <h1 className="catalog-title">{getPageTitle()}</h1>
        <span className="catalog-count-pill">{sortedProducts.length} Items</span>
      </div>

      {/* Ajio-Style Single-Row Compact Filter + Sort Toolbar */}
      <div className="ajio-toolbar-wrap" ref={filterRef}>
        <div className="ajio-toolbar">
          <button
            type="button"
            className={`ajio-filter-trigger ${filterOpen ? 'open' : ''} ${activeFilterCount > 0 ? 'has-active' : ''}`}
            onClick={() => setFilterOpen(prev => !prev)}
            aria-expanded={filterOpen}
          >
            <FiMoreVertical className="dots-icon" />
            <FiSliders />
            <span>Filters</span>
            {activeFilterCount > 0 && <span className="filter-badge-count">{activeFilterCount}</span>}
            <FiChevronDown className={`chevron-icon ${filterOpen ? 'rotated' : ''}`} />
          </button>

          <div className="ajio-sort-wrap">
            <label htmlFor="sort-dropdown">Sort:</label>
            <select
              id="sort-dropdown"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="ajio-sort-select"
            >
              <option value="popular">Relevance</option>
              <option value="discount">Discount</option>
              <option value="priceLow">Price: Low to High</option>
              <option value="priceHigh">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* Active Filter Chips (compact single strip, only if filters active) */}
        {activeFilterCount > 0 && (
          <div className="active-chips-row">
            {selectedGender !== 'All' && (
              <button type="button" className="active-chip" onClick={() => setSelectedGender('All')}>
                {selectedGender} <FiX />
              </button>
            )}
            {selectedCategory !== 'All' && (
              <button type="button" className="active-chip" onClick={() => setSelectedCategory('All')}>
                {selectedCategory} <FiX />
              </button>
            )}
            {selectedBrand !== 'All' && (
              <button type="button" className="active-chip" onClick={() => setSelectedBrand('All')}>
                {selectedBrand} <FiX />
              </button>
            )}
            {priceCeiling < 15000 && (
              <button type="button" className="active-chip" onClick={() => setPriceCeiling(15000)}>
                Under ₹{priceCeiling.toLocaleString('en-IN')} <FiX />
              </button>
            )}
            <button type="button" className="clear-chips-link" onClick={clearAllFilters}>
              Reset
            </button>
          </div>
        )}

        {/* Compact Dropdown Filter Panel */}
        {filterOpen && (
          <div className="ajio-filter-dropdown card">
            <div className="dropdown-header-row">
              <strong>Filter Products</strong>
              <div className="dropdown-header-actions">
                {activeFilterCount > 0 && (
                  <button type="button" className="clear-all-btn" onClick={clearAllFilters}>
                    Clear All
                  </button>
                )}
                <button type="button" className="done-filter-btn" onClick={() => setFilterOpen(false)}>
                  Done
                </button>
              </div>
            </div>

            <div className="dropdown-sections-grid">
              {/* Gender */}
              <div className="filter-box">
                <span className="filter-box-title">GENDER</span>
                <div className="filter-options-list">
                  {GENDER_FILTERS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`filter-pill-opt ${selectedGender === g ? 'active' : ''}`}
                      onClick={() => setSelectedGender(g)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category */}
              <div className="filter-box">
                <span className="filter-box-title">CATEGORY</span>
                <div className="filter-options-list">
                  {CATEGORY_FILTERS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`filter-pill-opt ${selectedCategory === cat ? 'active' : ''}`}
                      onClick={() => setSelectedCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Brand */}
              <div className="filter-box">
                <span className="filter-box-title">BRAND</span>
                <div className="filter-options-list">
                  <button
                    type="button"
                    className={`filter-pill-opt ${selectedBrand === 'All' ? 'active' : ''}`}
                    onClick={() => setSelectedBrand('All')}
                  >
                    All Brands
                  </button>
                  {POPULAR_BRANDS.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className={`filter-pill-opt ${selectedBrand === b ? 'active' : ''}`}
                      onClick={() => setSelectedBrand(b)}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              {/* Max Price */}
              <div className="filter-box">
                <div className="filter-box-title-row">
                  <span className="filter-box-title">MAX PRICE</span>
                  <span className="price-val-tag">₹{priceCeiling.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="range"
                  min="499"
                  max="15000"
                  step="500"
                  value={priceCeiling}
                  onChange={(e) => setPriceCeiling(Number(e.target.value))}
                  className="modern-range-slider"
                />
                <div className="range-bounds">
                  <span>₹499</span>
                  <span>₹15,000+</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Product Grid — Immediately Visible! */}
      {loading ? (
        <div className="spinner"></div>
      ) : sortedProducts.length === 0 ? (
        <div className="catalog-empty card">
          <h3>No Matches Found</h3>
          <p>Try resetting filters or searching for top brands like Zara, Snitch, or Levi's.</p>
          <button type="button" className="btn-primary mt-md" onClick={clearAllFilters}>
            Show All Products
          </button>
        </div>
      ) : (
        <div className="products-grid-feed">
          {sortedProducts.map((p) => (
            <ProductCard key={p.productId || p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  )
}

export default ProductsPage
