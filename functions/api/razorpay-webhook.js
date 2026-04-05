/**
 * Cloudflare Pages Function: razorpay-webhook
 * URL: /api/razorpay-webhook
 *
 * Handles payment.captured webhook from Razorpay servers.
 * Fallback for users who closed browser before verify-payment completed.
 *
 * Setup in Razorpay Dashboard:
 * Settings → Webhooks → URL: https://YOUR-SITE.pages.dev/api/razorpay-webhook
 * Events: ✅ payment.captured
 */

import { createClient } from '@supabase/supabase-js';

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const rawBody     = await request.text();
  const receivedSig = request.headers.get('x-razorpay-signature');

  if (!receivedSig) {
    console.warn('[webhook] Missing signature header');
    return new Response('Missing signature', { status: 400 });
  }

  // ── 1. Verify webhook signature ───────────────────────
  const expectedSig = await hmacHex(env.RAZORPAY_KEY_SECRET, rawBody);
  if (expectedSig !== receivedSig) {
    console.warn('[webhook] Signature mismatch — ignoring');
    return new Response('Invalid signature', { status: 400 });
  }

  // ── 2. Parse event ────────────────────────────────────
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  if (payload.event !== 'payment.captured') {
    return new Response(JSON.stringify({ received: true, action: 'ignored' }), { status: 200 });
  }

  // ── 3. Extract payment data ───────────────────────────
  const payment   = payload.payload?.payment?.entity;
  const paymentId = payment?.id;
  const orderId   = payment?.order_id;
  const email     = (payment?.email ?? payment?.notes?.email ?? '').toLowerCase().trim();
  const tier      = payment?.notes?.tier;

  if (!paymentId || !orderId || !tier) {
    console.error('[webhook] Missing required fields', { paymentId, orderId, tier });
    return new Response(JSON.stringify({ received: true, action: 'skipped_missing_fields' }), { status: 200 });
  }

  // ── 4. Upsert into Supabase (idempotent) ─────────────
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
  const { error } = await supabase
    .from('unlocks')
    .upsert(
      { email: email || 'unknown', tier, payment_id: paymentId, order_id: orderId },
      { onConflict: 'payment_id' },
    );

  if (error) {
    console.error('[webhook] DB error:', error.message);
    // Return 200 so Razorpay doesn't retry
    return new Response(JSON.stringify({ received: true, action: 'db_error_logged' }), { status: 200 });
  }

  console.log(`[webhook] ✅ Recorded: ${tier} / ${paymentId}`);
  return new Response(JSON.stringify({ received: true, action: 'recorded', tier, paymentId }), { status: 200 });
}
