/**
 * Unlock Manager
 * Persists + validates tier unlock state.
 *
 * Token hierarchy (highest trust wins):
 *  v2_srv_...   → server-issued HMAC token   (strongest — can't be forged)
 *  v1_paid_...  → local payment token         (good — has Razorpay payment_id)
 *  v1_demo_...  → demo preview token          (weakest — Pro preview only)
 */
import { APP } from '../config.js';
import { encodeToken, validateToken }  from './security.js';

function _get(key)     { try { return localStorage.getItem(key);         } catch { return null; } }
function _set(key, val){ try { localStorage.setItem(key, val); return true; } catch { return false; } }
function _del(key)     { try { localStorage.removeItem(key);             } catch { /* ignore */ } }

export const UnlockManager = {

  // ── Read ───────────────────────────────────────────────

  /** Returns 'demo' | 'paid' | null */
  getProStatus()  { return validateToken(_get(APP.storage.pro));  },

  /** Returns 'paid' | null  (demo not valid for PMGC) */
  getPMGCStatus() {
    const t = validateToken(_get(APP.storage.pmgc));
    return t === 'paid' ? 'paid' : null;
  },

  isPro()  { return !!this.getProStatus(); },
  isPMGC() { return this.getPMGCStatus() === 'paid'; },

  // ── Stored email (for restore feature) ────────────────

  getEmail()        { return _get(APP.storage.email) ?? ''; },
  saveEmail(email)  { _set(APP.storage.email, email.toLowerCase().trim()); },

  // ── Write ──────────────────────────────────────────────

  /** Preview-only demo unlock */
  setDemo() {
    _set(APP.storage.pro, encodeToken({ tier: 'demo', ts: Date.now(), payId: 'demo' }));
  },

  /** Store local payment token (before server verification completes) */
  setPaid(tier, paymentId) {
    const key = tier === 'pmgc' ? APP.storage.pmgc : APP.storage.pro;
    _set(key, encodeToken({ tier: 'paid', ts: Date.now(), payId: paymentId }));
  },

  /**
   * Store a server-issued HMAC token (after verify-payment confirms it).
   * Server tokens start with 'v2_srv_' and override local tokens.
   */
  setServerToken(tier, serverToken) {
    const key = tier === 'pmgc' ? APP.storage.pmgc : APP.storage.pro;
    _set(key, serverToken);
  },

  /**
   * Restore unlocks from server by email lookup.
   * Called when user enters email in the "Restore Access" section.
   *
   * @param {string} email
   * @returns {Promise<{ isPro, isPMGC, token }|null>}
   */
  async restoreFromServer(email) {
    if (!email || !email.includes('@')) return null;
    try {
      const res  = await fetch(`${APP.api.checkStatus}?email=${encodeURIComponent(email)}`);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data.found) return null;

      // Store the re-issued server token
      if (data.token && data.isPMGC) {
        _set(APP.storage.pmgc, data.token);
      } else if (data.token && data.isPro) {
        _set(APP.storage.pro, data.token);
      }

      this.saveEmail(email);
      return data;
    } catch {
      return null;
    }
  },

  /**
   * Verify payment with server and upgrade local token to server-signed JWT.
   * Called after every Razorpay payment.success.
   */
  async verifyWithServer(tier, payData, email) {
    try {
      const res = await fetch(APP.api.verifyPayment, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ ...payData, tier, email }),
      });
      if (!res.ok) return false;
      const { ok, token } = await res.json();
      if (ok && token) {
        // Store server-issued HMAC token — upgrades local token to server-signed.
        // DB write already happened inside verify-payment Netlify function (backend only).
        this.setServerToken(tier, token);
        return true;
      }
      return false;
    } catch {
      return false; // Network error — keep local payment token
    }
  },

  /** Revoke a tier (testing / admin) */
  revoke(tier) { _del(tier === 'pmgc' ? APP.storage.pmgc : APP.storage.pro); },
  revokeAll()  { _del(APP.storage.pro); _del(APP.storage.pmgc); _del(APP.storage.email); },
};
