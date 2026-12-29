/**
 * Vibe Check Video Orders — Cloudflare Worker + D1
 *
 * Takes orders for the personal video card (video-card.html) and hands the PAID ones to the video pipeline on
 * the Mini (orders.py in TiktokVideos), which makes each video and emails it. Nothing is made before Stripe
 * confirms the payment, and nothing here can send mail or charge anyone.
 *
 *   buyer:    POST /orders               {scene, to, from, message, photo?} -> {id}, then the site opens the Stripe
 *                                        Payment Link with ?client_reference_id=<id>
 *             GET  /orders/<id>          -> {status}   (never the words or the email address)
 *   Stripe:   POST /stripe               webhook: checkout.session.completed / async_payment_succeeded
 *   pipeline: GET  /pipeline/orders      paid orders, oldest first     (Authorization: Bearer PIPELINE_TOKEN)
 *             POST /pipeline/orders/<id> {status, note?}
 *
 * What's kept: an order nobody paid for is deleted after 2 days. A finished order's names, message, photo and email
 * address are erased 30 days after it was sent (kept that long for a free remake). One that was held or failed is
 * deleted after 60 days. privacy.html promises all three.
 *
 * Setup: docs/video-orders.md. Bindings: DB (D1 "vibe-orders", schema in workers/video-orders.sql).
 * Secrets: STRIPE_WEBHOOK_SECRET, PIPELINE_TOKEN. Variable: STRIPE_PAYMENT_LINK_ID (plink_...).
 */

const ALLOWED_ORIGINS = ['https://thevibecheckproject.com', 'https://www.thevibecheckproject.com'];
const SCENES = ['birthday', 'rose', 'coffee', 'chest', 'bottle'];
const PHOTO_SCENES = ['birthday', 'rose', 'coffee'];
const MAX_NAME = 40, MAX_MESSAGE = 255;                 // the same limits as gift.py
const MAX_PHOTO = 1_200_000;                            // base64 characters; the page shrinks photos to fit
const MAX_BODY = MAX_PHOTO + 10_000;
const DRAFTS_PER_HOUR = 12, DRAFTS_TOTAL = 400;         // one visitor; everyone (D1's free size is 500 MB)
const DAY = 86400;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const PIPELINE_STATUSES = ['making', 'sent', 'held', 'failed'];

const now = () => Math.floor(Date.now() / 1000);

function cors(request) {
    const origin = request.headers.get('Origin') || '';
    const ok = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    return {
        'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Vary': 'Origin',
        'Cache-Control': 'no-store',
    };
}
const json = (request, body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', ...cors(request) },
});

/** Reads at most `limit` bytes, so an oversized upload is refused without being held in memory. */
async function readBody(request, limit) {
    if (Number(request.headers.get('Content-Length') || 0) > limit) return null;
    const text = await request.text();
    return text.length > limit ? null : text;
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, text) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
/** Same time whatever differs, so a secret can't be guessed a character at a time. */
function sameText(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

function newId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const tidy = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim() : '');
const length = (s) => [...s].length;                     // characters as people (and Python) count them

/** The order as it will be made, or what's wrong with it, worded for the buyer. */
export function checkOrder(body) {
    const order = { scene: body.scene, to: tidy(body.to), from: tidy(body.from), message: tidy(body.message), photo: null };
    if (!SCENES.includes(order.scene)) return { error: 'Choose a scene.' };
    if (!order.to) return { error: 'Add the name of the person it is for.' };
    if (!order.from) return { error: 'Add your name.' };
    if (!order.message) return { error: 'Write your message.' };
    if (length(order.to) > MAX_NAME || length(order.from) > MAX_NAME) return { error: `Names can be up to ${MAX_NAME} characters.` };
    if (length(order.message) > MAX_MESSAGE) return { error: `Your message can be up to ${MAX_MESSAGE} characters.` };
    if (body.photo) {
        if (!PHOTO_SCENES.includes(order.scene)) return { error: 'That scene has no room for a photo. Birthday and rose do.' };
        // A JPEG made by the page itself: "/9j/" is how every JPEG starts in base64
        if (typeof body.photo !== 'string' || body.photo.length > MAX_PHOTO || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(body.photo)) {
            return { error: "That photo couldn't be used. Try a different one." };
        }
        order.photo = body.photo;
    }
    return { order };
}

async function createOrder(request, env) {
    const text = await readBody(request, MAX_BODY);
    if (text === null) return json(request, { error: 'That photo is too large.' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { body = null; }
    if (!body || typeof body !== 'object') return json(request, { error: 'Something went wrong. Please try again.' }, 400);
    const { order, error } = checkOrder(body);
    if (error) return json(request, { error }, 400);

    // Who's asking, only as a keyed hash that can't be turned back into an address
    const visitor = (await hmac(env.PIPELINE_TOKEN, 'visitor:' + (request.headers.get('CF-Connecting-IP') || ''))).slice(0, 24);
    const recent = await env.DB.prepare(
        `SELECT SUM(visitor = ?1 AND created > ?2) AS mine, COUNT(*) AS everyone FROM orders WHERE status = 'draft'`
    ).bind(visitor, now() - 3600).first();
    if ((recent.mine || 0) >= DRAFTS_PER_HOUR || recent.everyone >= DRAFTS_TOTAL) {
        return json(request, { error: 'Too many tries just now. Please wait an hour and try again.' }, 429);
    }
    const id = newId();
    await env.DB.prepare(
        `INSERT INTO orders (id, status, scene, to_name, from_name, message, photo, visitor, created) VALUES (?1, 'draft', ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
    ).bind(id, order.scene, order.to, order.from, order.message, order.photo, visitor, now()).run();
    return json(request, { id });
}

/** Stripe signs "<time>.<body>"; anything unsigned, altered or older than 5 minutes is refused. */
export async function signedByStripe(header, body, secret, at = now()) {
    const parts = (header || '').split(',').map((p) => p.trim().split('='));
    const t = Number((parts.find(([k]) => k === 't') || [])[1]);
    if (!secret || !t || Math.abs(at - t) > 300) return false;
    const expected = await hmac(secret, `${t}.${body}`);
    return parts.some(([k, v]) => k === 'v1' && sameText(v, expected));
}

async function stripeEvent(request, env) {
    const body = await readBody(request, 400_000);
    if (body === null || !(await signedByStripe(request.headers.get('Stripe-Signature'), body, env.STRIPE_WEBHOOK_SECRET))) {
        return json(request, { error: 'bad signature' }, 400);
    }
    const event = JSON.parse(body);
    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return json(request, { ignored: event.type });
    const s = event.data.object;
    if (s.payment_link !== env.STRIPE_PAYMENT_LINK_ID) return json(request, { ignored: 'another product' });
    if (s.payment_status !== 'paid') return json(request, { ignored: 'not paid yet' });

    const email = (s.customer_details && s.customer_details.email) || s.customer_email || '';
    const id = ID_RE.test(s.client_reference_id || '') ? s.client_reference_id : null;
    // Only a draft becomes paid: Stripe repeats events, and a repeat must never make a second video
    const done = id && await env.DB.prepare(
        `UPDATE orders SET status = 'paid', email = ?2, session = ?3, paid = ?4, updated = ?4 WHERE id = ?1 AND status = 'draft'`
    ).bind(id, email, s.id, now()).run();
    if (!done || !done.meta.changes) {
        // Money arrived without a draft to go with it (someone opened the bare link, or paid the same order twice).
        // It's kept as 'held' so a person sorts it out: never dropped silently.
        const seen = await env.DB.prepare(`SELECT 1 FROM orders WHERE session = ?1`).bind(s.id).first();
        if (!seen) {
            await env.DB.prepare(
                `INSERT INTO orders (id, status, email, session, note, created, paid, updated) VALUES (?1, 'held', ?2, ?3, ?4, ?5, ?5, ?5)`
            ).bind(newId(), email, s.id, id ? 'paid again for an order already paid' : 'paid without filling in the card', now()).run();
        }
    }
    return json(request, { received: true });
}

async function pipeline(request, env, id) {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!env.PIPELINE_TOKEN || !sameText(token, env.PIPELINE_TOKEN)) return json(request, { error: 'not allowed' }, 401);
    if (!id && request.method === 'GET') {
        const { results } = await env.DB.prepare(
            `SELECT id, status, scene, to_name, from_name, message, photo, email, session, note, tries, paid, updated FROM orders
             WHERE status IN ('paid', 'making', 'held', 'failed') ORDER BY status IN ('held', 'failed'), paid LIMIT 20`
        ).all();
        return json(request, { orders: results });
    }
    if (id && request.method === 'POST') {
        let body;
        try { body = JSON.parse(await readBody(request, 4000)); } catch { body = null; }
        if (!body || !PIPELINE_STATUSES.includes(body.status)) return json(request, { error: 'bad status' }, 400);
        // 'sent' is final: nothing moves a delivered order back into the queue
        const r = await env.DB.prepare(
            `UPDATE orders SET status = ?2, note = ?3, tries = tries + (?2 = 'making'), updated = ?4 WHERE id = ?1 AND status NOT IN ('draft', 'sent')`
        ).bind(id, body.status, String(body.note || '').slice(0, 300), now()).run();
        return r.meta.changes ? json(request, { ok: true }) : json(request, { error: 'no such open order' }, 404);
    }
    return json(request, { error: 'Not found' }, 404);
}

export async function tidyUp(env) {
    await env.DB.prepare(`DELETE FROM orders WHERE status = 'draft' AND created < ?1`).bind(now() - 2 * DAY).run();
    await env.DB.prepare(
        `UPDATE orders SET to_name = NULL, from_name = NULL, message = NULL, photo = NULL, email = NULL, visitor = NULL
         WHERE status = 'sent' AND updated < ?1 AND email IS NOT NULL`
    ).bind(now() - 30 * DAY).run();
    // Orders a person stopped or refunded, and never made
    await env.DB.prepare(`DELETE FROM orders WHERE status IN ('held', 'failed') AND updated < ?1`).bind(now() - 60 * DAY).run();
}

export default {
    async fetch(request, env) {
        if (request.method === 'OPTIONS') return new Response(null, { headers: cors(request) });
        const [root, a, b] = new URL(request.url).pathname.split('/').filter(Boolean);
        try {
            if (root === 'orders' && !a && request.method === 'POST') return await createOrder(request, env);
            if (root === 'orders' && ID_RE.test(a || '') && !b && request.method === 'GET') {
                const row = await env.DB.prepare(`SELECT status FROM orders WHERE id = ?1`).bind(a).first();
                // The buyer only needs to know it's in hand; a hold or a retry is ours to sort out
                return row ? json(request, { status: { draft: 'unpaid', sent: 'sent' }[row.status] || 'making' }) : json(request, { error: 'Not found' }, 404);
            }
            if (root === 'stripe' && !a && request.method === 'POST') return await stripeEvent(request, env);
            if (root === 'pipeline' && a === 'orders' && (!b || ID_RE.test(b))) return await pipeline(request, env, b);
            return json(request, { error: 'Not found' }, 404);
        } catch (e) {
            console.error('video-orders', root, e && e.message);       // never the order itself
            return json(request, { error: 'Something went wrong. Please try again.' }, 500);    // Stripe retries on a 500
        }
    },
    async scheduled(_event, env) { await tidyUp(env); },
};
