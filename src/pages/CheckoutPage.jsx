import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { 
  FiCheckCircle, 
  FiShield, 
  FiArrowLeft, 
  FiLock, 
  FiCreditCard, 
  FiTruck, 
  FiAlertCircle, 
  FiShoppingBag, 
  FiArrowRight, 
  FiHome, 
  FiPackage, 
  FiCheck,
} from 'react-icons/fi'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import { checkoutOrder, createRazorpayOrder, verifyRazorpayPayment } from '../api/orderApi'
import { getAddressesByUserId } from '../api/authApi'
import './CheckoutPage.css'

function CheckoutPage() {
  const { cartItems, cartTotal, fetchCart } = useCart()
  const { user, isLoggedIn } = useAuth()
  const navigate = useNavigate()

  // Form State: Pre-filled automatically from database user & addresses table (no hardcoded city/state/pincode)
  const [formData, setFormData] = useState({
    fullName: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    landmark: '',
    paymentMethod: 'RAZORPAY' // RAZORPAY, COD
  })

  const [loading, setLoading] = useState(false)
  const [orderComplete, setOrderComplete] = useState(false)
  const [orderId, setOrderId] = useState(null)
  const [confirmedTotal, setConfirmedTotal] = useState(0)
  const [error, setError] = useState('')

  // Auth Guard
  useEffect(() => {
    if (!isLoggedIn) {
      navigate('/login', { state: { from: '/checkout' } })
    }
  }, [isLoggedIn, navigate])

  // Automatically detect and prefill contact & address details from MySQL users and addresses tables
  useEffect(() => {
    if (!user) return

    const cleanStreet = (rawStreet, userName) => {
      if (!rawStreet || rawStreet === 'None') return ''
      let cleaned = rawStreet.replace(/\.?\s*Phone:\s*.*$/i, '').trim()
      if (userName) {
        const prefix = `${userName.trim()},`
        if (cleaned.toLowerCase().startsWith(prefix.toLowerCase())) {
          cleaned = cleaned.slice(prefix.length).trim()
        }
      }
      return cleaned
    }

    const parseAddressString = (rawAddr) => {
      const cleaned = cleanStreet(rawAddr, user.name)
      if (!cleaned) return { street: '', city: '', state: '', pincode: '' }
      const parts = cleaned.split(',').map(s => s.trim()).filter(Boolean)
      const street = parts[0] || ''
      let city = ''
      let state = ''
      let pincode = ''
      if (parts[1]) {
        if (parts[1].includes('-')) {
          const cityPin = parts[1].split('-').map(s => s.trim())
          city = cityPin[0] || ''
          pincode = cityPin[1] || ''
        } else {
          city = parts[1]
        }
      }
      if (parts[2]) {
        if (parts[2].includes('-')) {
          const statePin = parts[2].split('-').map(s => s.trim())
          state = statePin[0] || ''
          pincode = pincode || statePin[1] || ''
        } else {
          state = parts[2]
        }
      }
      return { street, city, state, pincode }
    }

    const fallbackParsed = parseAddressString(user.address)

    setFormData(prev => ({
      ...prev,
      fullName: prev.fullName || user.name || '',
      email: prev.email || user.email || '',
      phone: prev.phone || user.phone || '',
      address: prev.address || fallbackParsed.street || '',
      city: prev.city || fallbackParsed.city || '',
      state: prev.state || fallbackParsed.state || '',
      pincode: prev.pincode || fallbackParsed.pincode || ''
    }))

    if (user.userId) {
      getAddressesByUserId(user.userId)
        .then(res => {
          const addresses = res.data
          if (Array.isArray(addresses) && addresses.length > 0) {
            const dbAddr = addresses[0]
            const sanitizedStreet = cleanStreet(dbAddr.street, user.name)
            const reparsed = sanitizedStreet.includes(',') ? parseAddressString(sanitizedStreet) : null
            setFormData(prev => ({
              ...prev,
              address: (reparsed?.street || sanitizedStreet) || prev.address,
              city: dbAddr.city || reparsed?.city || prev.city,
              state: dbAddr.state || reparsed?.state || prev.state,
              pincode: dbAddr.pincode || reparsed?.pincode || prev.pincode
            }))
          }
        })
        .catch(err => console.warn('Could not fetch from addresses table:', err.message))
    }
  }, [user])

  const handleChange = (e) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }))
    setError('')
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (!user?.userId) {
      setError('Please sign in to complete your purchase.')
      setLoading(false)
      return
    }

    if (cartItems.length === 0) {
      setError('Your shopping bag is empty. Please add items before placing an order.')
      setLoading(false)
      return
    }

    // Format strictly as: Street (+ Landmark), City - Pincode, State (without username or phone)
    const streetPart = `${formData.address.trim()}${formData.landmark ? ', ' + formData.landmark.trim() : ''}`
    const fullShippingAddress = `${streetPart}, ${formData.city.trim()} - ${formData.pincode.trim()}, ${formData.state.trim()}`

    if (formData.paymentMethod === 'RAZORPAY') {
      if (!window.Razorpay) {
        setError('Razorpay payment SDK failed to load. Please refresh the page and try again.')
        setLoading(false)
        return
      }

      try {
        const orderRes = await createRazorpayOrder(user.userId)
        const { razorpayOrderId, amount, currency, keyId } = orderRes.data

        const options = {
          key: keyId,
          amount,
          currency,
          name: 'VELMORA',
          description: 'Velmora Order Payment',
          order_id: razorpayOrderId,
          prefill: {
            name: formData.fullName,
            email: formData.email,
            contact: formData.phone
          },
          theme: {
            color: '#111111'
          },
          modal: {
            ondismiss: () => {
              setLoading(false)
            }
          },
          handler: async (rzpResponse) => {
            try {
              const verifyRes = await verifyRazorpayPayment(user.userId, {
                razorpayOrderId: rzpResponse.razorpay_order_id,
                razorpayPaymentId: rzpResponse.razorpay_payment_id,
                razorpaySignature: rzpResponse.razorpay_signature,
                shippingAddress: fullShippingAddress
              })
              if (verifyRes.data && (verifyRes.data.orderId || verifyRes.data.id)) {
                const createdId = verifyRes.data.orderId || verifyRes.data.id
                const serverTotal = Number(verifyRes.data.totalAmount || 0)
                setConfirmedTotal(serverTotal > 0 ? serverTotal : cartTotal)
                setOrderId(createdId)
                setOrderComplete(true)
                await fetchCart()
              } else {
                throw new Error('Order confirmation not received after payment verification.')
              }
            } catch (verifyErr) {
              console.error('Razorpay verification error:', verifyErr)
              const msg = verifyErr.response?.data?.message || verifyErr.response?.data?.error || verifyErr.message || 'Payment verification failed.'
              setError(msg)
            } finally {
              setLoading(false)
            }
          }
        }

        const rzp = new window.Razorpay(options)
        rzp.on('payment.failed', (failResp) => {
          setError(failResp.error?.description || 'Payment failed. Please try again.')
          setLoading(false)
        })
        rzp.open()
      } catch (err) {
        console.error('Razorpay order creation error:', err)
        const errorMsg = err.response?.data?.message || err.response?.data?.error || err.message || 'Unable to initialize Razorpay checkout.'
        setError(errorMsg)
        setLoading(false)
      }
      return
    }

    // Cash on Delivery (COD)
    const orderPayload = {
      shippingAddress: fullShippingAddress,
      paymentMethod: 'Cash on Delivery (COD)'
    }

    try {
      const res = await checkoutOrder(user.userId, orderPayload)
      if (res.data && (res.data.orderId || res.data.id)) {
        const createdId = res.data.orderId || res.data.id
        const serverTotal = Number(res.data.totalAmount || 0)
        setConfirmedTotal(serverTotal > 0 ? serverTotal : cartTotal)
        setOrderId(createdId)
        setOrderComplete(true)
        await fetchCart()
      } else {
        throw new Error('Order confirmation not received from server.')
      }
    } catch (err) {
      console.error('Order checkout error:', err)
      const errorMsg = err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to place order with database. Please verify your items are in stock.'
      setError(errorMsg)
    } finally {
      setLoading(false)
    }
  }

  // ==========================================
  // VIEW: Order Complete ("Thank You for Ordering")
  // With explicit back and navigation buttons
  // ==========================================
  if (orderComplete) {
    return (
      <div className="checkout-page container">
        <div className="order-success-card card">
          <div className="success-icon-wrap">
            <FiCheckCircle className="success-icon" />
          </div>
          <span className="success-tag">Order Confirmed</span>
          <h2>Thank You for Ordering with Velmora</h2>
          <p className="order-num-text">Order Reference: <strong>#VEL-{orderId}</strong></p>
          <p className="order-success-desc">
            Your order has been placed successfully.
            Real-time tracking and delivery updates have been scheduled for <strong>{formData.email || 'your registered email'}</strong>.
          </p>

          <div className="success-order-summary-box">
            <div className="summary-pill">
              <span>Payment Mode:</span>
              <strong>{formData.paymentMethod}</strong>
            </div>
            <div className="summary-pill">
              <span>Total Paid:</span>
              <strong>₹{confirmedTotal.toLocaleString('en-IN')}</strong>
            </div>
            <div className="summary-pill">
              <span>Delivery Status:</span>
              <strong className="status-processing">Processing</strong>
            </div>
          </div>

          {/* Prominent Action Navigation Buttons */}
          <div className="success-actions">
            <button type="button" onClick={() => navigate('/')} className="btn-primary success-home-cta">
              <FiHome /> Back to Home
            </button>
            <Link to="/orders" className="btn-secondary">
              <FiPackage /> View My Orders
            </Link>
            <Link to="/products" className="btn-secondary">
              <FiShoppingBag /> Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // VIEW: Empty Cart
  if (cartItems.length === 0 && !loading) {
    return (
      <div className="checkout-page container">
        <div className="empty-cart-box card">
          <FiShoppingBag className="empty-bag-large-icon" />
          <h2>Your Shopping Bag is Empty</h2>
          <p>
            There are no products in your bag to checkout. Please browse our boutique and add items.
          </p>
          <Link to="/products" className="btn-primary">
            Explore Collection <FiArrowRight />
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="checkout-page container">
      <div className="checkout-header">
        <h1>Checkout</h1>
        <p>Review your shipping address and complete your secure payment.</p>
      </div>

      {error && (
        <div className="checkout-error-banner">
          <FiAlertCircle className="error-icon" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handlePlaceOrder} className="checkout-layout">
        
        {/* Left Column: 1. Address + 2. Interactive Payment Methods */}
        <div className="checkout-forms">
          
          {/* Section 1: Shipping Address (Auto-detected from database) */}
          <div className="checkout-section-card card">
            <div className="section-title-row">
              <h3 className="section-title">1. Delivery & Contact Details</h3>
            </div>
            
            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label">Recipient Full Name *</label>
                <input
                  type="text"
                  name="fullName"
                  required
                  placeholder="e.g. Anandha Kumar"
                  value={formData.fullName}
                  onChange={handleChange}
                  className="form-input"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Contact Phone *</label>
                <input
                  type="tel"
                  name="phone"
                  required
                  placeholder="+91 9876543210"
                  value={formData.phone}
                  onChange={handleChange}
                  className="form-input"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Email Address (Order Confirmation) *</label>
              <input
                type="email"
                name="email"
                required
                placeholder="name@example.com"
                value={formData.email}
                onChange={handleChange}
                className="form-input"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Street Address *</label>
              <textarea
                name="address"
                required
                rows="3"
                placeholder="Flat / House No., Building Name, Street Name"
                value={formData.address}
                onChange={handleChange}
                className="form-input"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Landmark (Optional)</label>
              <input
                type="text"
                name="landmark"
                placeholder="Near Metro Station, Opp. Park"
                value={formData.landmark}
                onChange={handleChange}
                className="form-input"
              />
            </div>

            <div className="form-grid-3">
              <div className="form-group">
                <label className="form-label">City *</label>
                <input
                  type="text"
                  name="city"
                  required
                  placeholder="Chennai"
                  value={formData.city}
                  onChange={handleChange}
                  className="form-input"
                />
              </div>

              <div className="form-group">
                <label className="form-label">State *</label>
                <input
                  type="text"
                  name="state"
                  required
                  placeholder="Tamil Nadu"
                  value={formData.state}
                  onChange={handleChange}
                  className="form-input"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Postal Pincode *</label>
                <input
                  type="text"
                  name="pincode"
                  required
                  placeholder="600001"
                  value={formData.pincode}
                  onChange={handleChange}
                  className="form-input"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Interactive Payment Details System */}
          <div className="checkout-section-card card">
            <div className="section-title-row">
              <h3 className="section-title">2. Select Payment Mode</h3>
              <span className="secure-badge-pill">
                <FiLock /> 256-Bit SSL Secured
              </span>
            </div>

            {/* Payment Mode Selector Tabs */}
            <div className="payment-method-selector-tabs">
              <button
                type="button"
                className={`pm-tab-btn ${formData.paymentMethod === 'RAZORPAY' ? 'active' : ''}`}
                onClick={() => setFormData(prev => ({ ...prev, paymentMethod: 'RAZORPAY' }))}
              >
                <FiCreditCard className="tab-icon" />
                <div className="tab-text">
                  <strong>Pay Online (Razorpay)</strong>
                  <span>UPI, Cards, NetBanking, Wallets</span>
                </div>
              </button>

              <button
                type="button"
                className={`pm-tab-btn ${formData.paymentMethod === 'COD' ? 'active' : ''}`}
                onClick={() => setFormData(prev => ({ ...prev, paymentMethod: 'COD' }))}
              >
                <FiTruck className="tab-icon" />
                <div className="tab-text">
                  <strong>Cash on Delivery</strong>
                  <span>Pay upon arrival</span>
                </div>
              </button>
            </div>

            {/* Sub-Panel: Razorpay Online Payment Notice */}
            {formData.paymentMethod === 'RAZORPAY' && (
              <div className="payment-subpanel card">
                <div className="cod-info-box">
                  <div className="cod-icon-circle">
                    <FiShield />
                  </div>
                  <div>
                    <h4>Secure Razorpay Checkout</h4>
                    <p>
                      Click <strong>"Pay ₹{cartTotal.toLocaleString('en-IN')} with Razorpay"</strong> to open Razorpay’s encrypted payment window supporting UPI (GPay, PhonePe, Paytm), Debit/Credit Cards, and NetBanking.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-Panel: Cash on Delivery Notice */}
            {formData.paymentMethod === 'COD' && (
              <div className="payment-subpanel cod-subpanel card">
                <div className="cod-info-box">
                  <div className="cod-icon-circle">
                    <FiTruck />
                  </div>
                  <div>
                    <h4>Cash on Delivery Selected</h4>
                    <p>
                      No advance payment is needed now. Simply pay <strong>₹{cartTotal.toLocaleString('en-IN')}</strong> in cash or via UPI to the delivery courier partner when the parcel arrives at your address.
                    </p>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>

        {/* Right Column: Order Summary & Confirm Button */}
        <aside className="checkout-summary card">
          <h3 className="summary-title">Order Overview</h3>
          
          <div className="checkout-items-preview">
            {cartItems.map((item) => {
              const product = item.product || item
              const id = item.cartItemId || item.productId
              const price = product.price || item.price || 0
              const name = product.productName || product.name || 'Bespoke Creation'
              const image = product.imageUrl || product.image || 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=150&q=80'
              return (
                <div key={id} className="preview-item-row">
                  <img src={image} alt={name} className="preview-img" />
                  <div className="preview-details">
                    <h5>{name}</h5>
                    <p>Qty: {item.quantity || 1} | Size: {item.size || 'M'}</p>
                    <span className="preview-price">₹{((price) * (item.quantity || 1)).toLocaleString('en-IN')}</span>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="summary-divider"></div>

          <div className="summary-row">
            <span>Subtotal</span>
            <span>₹{cartTotal.toLocaleString('en-IN')}</span>
          </div>

          <div className="summary-row">
            <span>Delivery Concierge</span>
            <span className="text-free-shipping">FREE (Season Perk)</span>
          </div>

          <div className="summary-row">
            <span>Selected Payment</span>
            <span className="payment-mode-indicator">{formData.paymentMethod}</span>
          </div>

          <div className="summary-row summary-total">
            <span>Total Payable</span>
            <span className="total-val">₹{cartTotal.toLocaleString('en-IN')}</span>
          </div>

          {/* Dynamic Action Button according to payment mode */}
          <button 
            type="submit" 
            className="btn-primary place-order-submit-btn"
            disabled={loading}
          >
            {loading ? (
              "Processing Order..."
            ) : formData.paymentMethod === 'RAZORPAY' ? (
              `Pay ₹${cartTotal.toLocaleString('en-IN')} with Razorpay`
            ) : (
              "Confirm Cash on Delivery Order"
            )} <FiLock />
          </button>

          <p className="secure-badge-note">
            <FiShield /> 100% Encrypted & Authenticated Transaction
          </p>
        </aside>
      </form>
    </div>
  )
}

export default CheckoutPage
