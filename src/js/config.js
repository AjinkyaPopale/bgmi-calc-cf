/**
 * App-wide configuration — single source of truth.
 *
 * BEFORE LAUNCH:
 *  1. Replace RAZORPAY_KEY_ID with your live key (rzp_live_...)
 *  2. Backend functions use env vars set in Netlify dashboard
 */
export const APP = Object.freeze({
  name:    'Ajinkya2OP',
  version: '6.1',
  base:    'iQOO Neo 7 Pro · 90FPS · 8yr Tuned',

  tiers: {
    free: { label: 'Free',          price: 0   },
    pro:  { label: 'Pro 👑',        price: 99  },
    pmgc: { label: 'PMGC Elite 🔥', price: 199 },
  },

  razorpay: {
    // This key is PUBLIC — safe to expose in frontend
    // It can only initiate payments, NOT read data
    keyId:       'rzp_test_SZNFVj9SaSxFJq',   // ← replace with rzp_live_... before launch
    currency:    'INR',
    companyName: 'Ajinkya2OP Sensitivity',
    theme:       { color: '#00f5a0' },
  },

  // ── Backend API endpoints (Cloudflare Pages Functions) ──
  api: {
    createOrder:   '/api/create-order',
    verifyPayment: '/api/verify-payment',
    checkStatus:   '/api/check-status',
  },

  // ── Obfuscated localStorage keys ──────────────────────
  storage: {
    pro:   '__b_p',
    pmgc:  '__b_m',
    seed:  '__b_s',
    email: '__b_e',   // remember email for restore feature
  },

   debounce: 100,
});
