/**
 * Cloudflare Pages Function: check-status
 * URL: /api/check-status?email=user@example.com
 * Method: GET
 *
 * Restores unlock access by email lookup — for users who cleared cache.
 */

import { createClient } from '@supabase/supabase-js';

const CORS = {
  'Content-Type':                 'application/json',
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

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

  if (request.method === 'OPTIONS') return new Response('', { status: 200, headers: CORS });
  if (request.method !== 'GET')     return new Response('{}', { status: 405, headers: CORS });

  const url   = new URL(request.url);
  const email = url.searchParams.get('email')?.toLowerCase().trim();

  if (!email || !email.includes('@')) {
    return new Response(JSON.stringify({ error: 'Valid email required' }), { status: 400, headers: CORS });
  }

  try {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);

    const { data, error } = await supabase
      .from('unlocks')
      .select('tier, payment_id')
      .eq('email', email)
      .order('created_at', { ascending: false });

    if (error) throw error;

    const tiers       = data.map(r => r.tier);
    const hasPro      = tiers.includes('pro') || tiers.includes('pmgc');
    const hasPMGC     = tiers.includes('pmgc');
    const latestPayId = data[0]?.payment_id ?? '';

    let token = null;
    if (hasPMGC || hasPro) {
      const tier = hasPMGC ? 'pmgc' : 'pro';
      token = 'v2_srv_' + await hmacHex(env.RAZORPAY_KEY_SECRET, `${tier}:${email}:${latestPayId}`);
    }

    return new Response(JSON.stringify({
      found:  hasPro || hasPMGC,
      isPro:  hasPro,
      isPMGC: hasPMGC,
      tiers,
      token,
    }), { status: 200, headers: CORS });

  } catch (err) {
    console.error('[check-status] Error:', err.message);
    return new Response(JSON.stringify({ error: 'Lookup failed' }), { status: 500, headers: CORS });
  }
}
