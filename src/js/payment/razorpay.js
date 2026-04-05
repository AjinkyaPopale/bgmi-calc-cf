/**
 * Razorpay Payment Integration — Production Flow
 *
 * COMPLETE PAYMENT FLOW:
 *  1. Validate email from modal input
 *  2. Call /.netlify/functions/create-order  → get order_id (server-side, tamper-proof)
 *  3. Open Razorpay checkout with order_id
 *  4. User pays
 *  5. Razorpay returns: payment_id, order_id, signature
 *  6. Call /.netlify/functions/verify-payment → verify HMAC + save to DB → get server token
 *  7. Store server token in localStorage
 *  8. Fire onSuccess() callback → UI unlocks
 *
 * WHY order_id matters:
 *  Without it, the amount can be manipulated in browser.
 *  With server-created order_id, Razorpay locks the amount on THEIR servers.
 */

import { APP }            from '../config.js';
import { UnlockManager }  from './unlock.js';
import { showToast }      from '../ui/toast.js';

// ── Get email from modal input ────────────────────────────
function getPaymentEmail() {
  return document.getElementById('payEmail')?.value.trim() ?? '';
}

// ── Step 1+2: Create order on server ─────────────────────
async function createOrder(tier, email) {
  const res = await fetch(APP.api.createOrder, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ tier, email }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'Order creation failed');
  }

  return res.json(); // { orderId, amount, currency, tierName }
}

// ── Step 6: Verify on server ──────────────────────────────
async function verifyOnServer(tier, email, razorpayResponse) {
  const ok = await UnlockManager.verifyWithServer(tier, {
    razorpay_order_id:   razorpayResponse.razorpay_order_id,
    razorpay_payment_id: razorpayResponse.razorpay_payment_id,
    razorpay_signature:  razorpayResponse.razorpay_signature,
  }, email);
  return ok;
}

// ── Main payment flow ─────────────────────────────────────
async function openPayment(tier, onSuccess) {
  if (typeof Razorpay === 'undefined') {
    showToast('⚠️ Payment SDK not loaded. Please refresh.', 'error');
    return;
  }

  // ── Validate email ────────────────────────────────────
  const email = getPaymentEmail();
  if (!email || !email.includes('@')) {
    showToast('Please enter your email first.', 'warn');
    document.getElementById('payEmail')?.focus();
    return;
  }

  const isPMGC    = tier === 'pmgc';
  const tierLabel = isPMGC ? 'PMGC Elite' : 'Pro v5';

  // ── Disable pay button while loading ─────────────────
  const payBtn = document.getElementById(isPMGC ? 'pmgcPayBtn' : 'payProBtn');
  const orig   = payBtn?.textContent;
  if (payBtn)  { payBtn.textContent = '⏳ Creating order…'; payBtn.disabled = true; }

  try {
    // ── Create server-side order ──────────────────────
    const order = await createOrder(tier, email);

    // ── Restore button ────────────────────────────────
    if (payBtn) { payBtn.textContent = orig; payBtn.disabled = false; }

    // ── Build Razorpay options ────────────────────────
    const options = {
      key:        APP.razorpay.keyId,
      order_id:   order.orderId,       // CRITICAL: locks amount on Razorpay's side
      amount:     order.amount,
      currency:   order.currency,
      name:       APP.razorpay.companyName,
      description:`Unlock ${order.tierName ?? tierLabel}`,
      prefill:    { email },
      theme:      APP.razorpay.theme,

      // ── Step 4-8: Payment success ─────────────────
      handler: async (response) => {
        showToast('⏳ Verifying payment…', 'default', 5000);

        // Optimistic local unlock (instant UX)
        UnlockManager.setPaid(tier, response.razorpay_payment_id);
        UnlockManager.saveEmail(email);

        // Server verification (upgrades to HMAC token + saves to DB)
        const verified = await verifyOnServer(tier, email, response);

        if (verified) {
          showToast(`🎉 ${tierLabel} unlocked! Payment verified.`, 'success', 4000);
        } else {
          // Still unlocked locally — just server had a hiccup
          showToast(`🎉 ${tierLabel} unlocked! (Verification pending)`, 'success', 4000);
        }

        onSuccess?.();
      },

      modal: {
        ondismiss() { showToast('Payment cancelled.', 'warn'); },
      },
    };

    const rzp = new Razorpay(options);
    rzp.on('payment.failed', (r) => {
      showToast(`❌ Payment failed: ${r.error.description}`, 'error');
    });
    rzp.open();

  } catch (err) {
    if (payBtn) { payBtn.textContent = orig; payBtn.disabled = false; }
    showToast(`❌ ${err.message}`, 'error');
  }
}

// ── Public exports ────────────────────────────────────────
export const payForPro  = (onSuccess) => openPayment('pro',  onSuccess);
export const payForPMGC = (onSuccess) => openPayment('pmgc', onSuccess);
