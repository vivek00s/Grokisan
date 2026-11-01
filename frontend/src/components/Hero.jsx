import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

const SLIDES = [
  {
    kicker: 'Beat the Summer Heat',
    title: 'Shade Nets',
    description: 'Top-quality shade nets for durable build, strong UV protection and healthier crops.',
    image: 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=1800&q=85',
    search: 'shade net',
    features: ['🔗 Durable Build', '☀️ UV Protection', '🌱 Soil & Crop Care'],
  },
  {
    kicker: 'A Better Start for Every Season',
    title: 'Quality Seeds',
    description: 'Discover dependable seeds selected to help your farm grow from the ground up.',
    image: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1800&q=85',
    search: 'seeds',
    features: ['🌾 Trusted Varieties', '🌱 Strong Growth', '🚜 Made for Farmers'],
  },
  {
    kicker: 'Nourish the Land',
    title: 'Farm Essentials',
    description: 'Find trusted crop care and farm supplies to support healthy fields and better harvests.',
    image: 'https://images.unsplash.com/photo-1523348837708-15d4a09cfac2?auto=format&fit=crop&w=1800&q=85',
    search: 'fertilizer',
    features: ['🌿 Crop Care', '♻️ Farm Friendly', '🌱 Healthier Soil'],
  },
]

export default function Hero() {
  const [activeSlide, setActiveSlide] = useState(0)
  const [paused, setPaused] = useState(false)
  const [interactionPaused, setInteractionPaused] = useState(false)

  useEffect(() => {
    if (paused || interactionPaused) return undefined

    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % SLIDES.length)
    }, 6000)

    return () => window.clearInterval(timer)
  }, [paused, interactionPaused])

  function showSlide(index) {
    setActiveSlide((index + SLIDES.length) % SLIDES.length)
  }

  const slide = SLIDES[activeSlide]

  return (
    <section
      className="hero"
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured farm products"
      onMouseEnter={() => setInteractionPaused(true)}
      onMouseLeave={() => setInteractionPaused(false)}
      onFocusCapture={() => setInteractionPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setInteractionPaused(false)
      }}
    >
      <div
        className="hero-image"
        key={activeSlide}
        style={{ '--hero-image': `url("${slide.image}")` }}
        aria-hidden="true"
      />
      <div className="hero-overlay" aria-hidden="true" />
      <div className="hero-content" aria-live="polite" aria-atomic="true">
        <p className="hero-kicker">{slide.kicker}</p>
        <h1 className="hero-title">{slide.title}</h1>
        <p className="hero-sub">{slide.description}</p>
        <div className="hero-features">
          {slide.features.map((feature) => <span key={feature}>{feature}</span>)}
        </div>
        <Link className="btn btn-primary hero-btn" to="/products" state={{ search: slide.search }}>
          SHOP NOW
        </Link>
      </div>

      <div className="hero-controls" aria-label="Carousel controls">
        <button
          className="hero-arrow"
          type="button"
          aria-label="Previous slide"
          onClick={() => showSlide(activeSlide - 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <div className="hero-dots" role="group" aria-label="Choose a slide">
          {SLIDES.map((item, index) => (
            <button
              className={'hero-dot' + (activeSlide === index ? ' active' : '')}
              key={item.title}
              type="button"
              aria-label={`Show slide ${index + 1}: ${item.title}`}
              aria-current={activeSlide === index ? 'true' : undefined}
              onClick={() => showSlide(index)}
            />
          ))}
        </div>
        <button
          className="hero-arrow"
          type="button"
          aria-label="Next slide"
          onClick={() => showSlide(activeSlide + 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
        </button>
        <button
          className="hero-pause"
          type="button"
          aria-label={paused ? 'Resume automatic slides' : 'Pause automatic slides'}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? '▶' : 'Ⅱ'}
        </button>
      </div>
    </section>
  )
}
