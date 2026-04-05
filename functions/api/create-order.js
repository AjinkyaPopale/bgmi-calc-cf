/**
 * Cloudflare Pages Function: create-order
 * URL: /api/create-order
 * Method: POST
 * Body: { tier: 'pro'|'pmgc', email: string }
 *
 * Uses Razorpay REST API directly — no Node.js SDK required.
 * Runs in Cloudflare Workers (V8 isolate, not Node.js).
 */

const TIER_PRICES = { pro: 9900, pmgc: 19900 };
const TIER_NAMES  = { pro: 'Pro v5 (₹99)', pmgc: 'PMGC Elite (₹199)' };

const CORS = {
  'Content-Type':                 'application/json',
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function onRequest(context) {
  const { request, env } = context;

  // Preflight
  if (request.method === 'OPTIONS') return new Response('', { status: 200, headers: CORS });
  if (request.method !== 'POST')    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: CORS });

  // ── Guard: env vars ───────────────────────────────────
  const keyId     = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    console.error('[create-order] RAZORPAY env vars not set');
    return new Response(
      JSON.stringify({ error: 'Payment gateway not configured. Contact support.' }),
      { status: 500, headers: CORS },
    );
  }

  try {
    const { tier, email } = await request.json();

    // ── Validate inputs ───────────────────────────────────
    if (!tier || !TIER_PRICES[tier]) {
      return new Response(JSON.stringify({ error: 'Invalid tier. Use pro or pmgc.' }), { status: 400, headers: CORS });
    }
    if (!email || !email.includes('@')) {
      return new Response(JSON.stringify({ error: 'Valid email required.' }), { status: 400, headers: CORS });
    }

    // ── Call Razorpay REST API directly ───────────────────
    // btoa() is available globally in Cloudflare Workers
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': 'Basic ' + btoa(`${keyId}:${keySecret}`),
      },
      body: JSON.stringify({
        amount:   TIER_PRICES[tier],
        currency: 'INR',
        receipt:  `bgmi_${tier}_${Date.now()}`,
        notes:    { tier, email: email.toLowerCase() },
      }),
    });

    if (!rzpRes.ok) {
      const errText = await rzpRes.text();
      console.error('[create-order] Razorpay error:', errText);
      return new Response(JSON.stringify({ error: 'Order creation failed. Try again.' }), { status: 500, headers: CORS });
    }

    const order = await rzpRes.json();

    return new Response(JSON.stringify({
      orderId:  order.id,
      amount:   order.amount,
      currency: order.currency,
      tierName: TIER_NAMES[tier],
    }), { status: 200, headers: CORS });

  } catch (err) {
    console.error('[create-order] Error:', err.message);
    return new Response(JSON.stringify({ error: 'Order creation failed. Try again.' }), { status: 500, headers: CORS });
  }
}
