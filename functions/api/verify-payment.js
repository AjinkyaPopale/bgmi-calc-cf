/**
 * Cloudflare Pages Function: verify-payment
 * URL: /api/verify-payment
 * Method: POST
 *
 * FLOW:
 * 1. Verify Razorpay HMAC-SHA256 signature (Web Crypto API)
 * 2. Insert unlock record in Supabase (service key — bypasses RLS)
 * 3. Return server-signed token to client
 */

import { createClient } from '@supabase/supabase-js';

const CORS = {
  'Content-Type':                 'application/json',
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// ── Web Crypto HMAC-SHA256 (replaces Node.js crypto.createHmac) ──
async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig  = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') return new Response('', { status: 200, headers: CORS });
  if (request.method !== 'POST')    return new Response('{}', { status: 405, headers: CORS });

  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      tier,
      email,
    } = await request.json();

    // ── 1. Validate fields ────────────────────────────────
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !tier || !email) {
      return new Response(JSON.stringify({ ok: false, error: 'Missing fields' }), { status: 400, headers: CORS });
    }

    if (!env.RAZORPAY_KEY_SECRET) {
      console.error('[verify-payment] RAZORPAY_KEY_SECRET not set');
      return new Response(JSON.stringify({ ok: false, error: 'Server misconfiguration' }), { status: 500, headers: CORS });
    }

    // ── 2. Verify HMAC-SHA256 signature ───────────────────
    const expected = await hmacHex(
      env.RAZORPAY_KEY_SECRET,
      `${razorpay_order_id}|${razorpay_payment_id}`,
    );

    if (expected !== razorpay_signature) {
      console.warn('[verify-payment] Signature mismatch — possible tamper attempt');
      return new Response(JSON.stringify({ ok: false, error: 'Invalid signature' }), { status: 400, headers: CORS });
    }

    // ── 3. Save to Supabase (service key — bypasses RLS) ──
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) {
      const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
      const { error: dbError } = await supabase.from('unlocks').insert({
        email:      email.toLowerCase().trim(),
        tier,
        payment_id: razorpay_payment_id,
        order_id:   razorpay_order_id,
      });

      if (dbError) {
        if (dbError.code === '23505') {
          // UNIQUE violation — already recorded, safe to continue
          console.log('[verify-payment] Duplicate payment_id — skipping:', razorpay_payment_id);
        } else {
          console.error('[verify-payment] DB error:', dbError.message, dbError.code);
        }
      }
    }

    // ── 4. Issue server-signed token ──────────────────────
    const tokenPayload = `${tier}:${email.toLowerCase()}:${razorpay_payment_id}`;
    const token        = 'v2_srv_' + await hmacHex(env.RAZORPAY_KEY_SECRET, tokenPayload);

    return new Response(JSON.stringify({ ok: true, token }), { status: 200, headers: CORS });

  } catch (err) {
    console.error('[verify-payment] Unexpected error:', err.message);
    return new Response(
      JSON.stringify({ ok: false, error: 'Server error. Payment captured — contact support.' }),
      { status: 500, headers: CORS },
    );
  }
}
