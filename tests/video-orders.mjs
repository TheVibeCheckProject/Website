// The order worker against a real SQLite database (what D1 is), with Stripe's signature made the way Stripe makes it.
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { readFileSync, copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url);
const copy = join(mkdtempSync(join(tmpdir(), 'orders-')), 'worker.mjs');       // package.json says commonjs
copyFileSync(new URL('workers/video-orders.js', root), copy);
const { default: worker, tidyUp } = await import(pathToFileURL(copy));

function d1() {
    const db = new DatabaseSync(':memory:');
    db.exec(readFileSync(new URL('workers/video-orders.sql', root), 'utf8'));
    const prepare = (sql, args = {}) => ({
        bind: (...v) => prepare(sql, Object.fromEntries(v.map((x, i) => ['?' + (i + 1), x]))),
        first: async () => db.prepare(sql).get(args) ?? null,
        all: async () => ({ results: db.prepare(sql).all(args) }),
        run: async () => ({ meta: { changes: Number(db.prepare(sql).run(args).changes) } }),
    });
    return { prepare, db };
}
const env = () => ({ DB: d1(), PIPELINE_TOKEN: 'pipeline-token', STRIPE_WEBHOOK_SECRET: 'whsec_x', STRIPE_PAYMENT_LINK_ID: 'plink_card' });
const good = { scene: 'birthday', to: ' Maya ', from: 'Jo', message: "You're\nthe best ❤️" };
const call = async (e, method, path, body, headers = {}) => {
    const r = await worker.fetch(new Request('https://w.test' + path, { method, headers: { 'CF-Connecting-IP': '1.2.3.4', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), e);
    return { status: r.status, body: await r.json() };
};
const auth = { Authorization: 'Bearer pipeline-token' };
const queue = async (e) => (await call(e, 'GET', '/pipeline/orders', undefined, auth)).body.orders;
const pay = (e, id, over = {}, { secret = 'whsec_x', age = 0, type = 'checkout.session.completed' } = {}) => {
    const body = JSON.stringify({ type, data: { object: { id: 'cs_1', payment_link: 'plink_card', payment_status: 'paid', client_reference_id: id, customer_details: { email: 'buyer@example.com' }, ...over } } });
    const t = Math.floor(Date.now() / 1000) - age;
    return call(e, 'POST', '/stripe', body, { 'Stripe-Signature': `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}` });
};
const newOrder = async (e, over) => (await call(e, 'POST', '/orders', { ...good, ...over })).body.id;

const tests = {
    async 'an order waits for payment, then reaches the pipeline once'() {
        const e = env(), id = await newOrder(e);
        assert.deepEqual(await queue(e), []);
        assert.equal((await call(e, 'GET', '/orders/' + id)).body.status, 'unpaid');
        assert.equal((await pay(e, id)).status, 200);
        await pay(e, id);                                                      // Stripe repeats itself
        const q = await queue(e);
        assert.equal(q.length, 1);
        assert.deepEqual([q[0].status, q[0].to_name, q[0].message, q[0].email], ['paid', 'Maya', "You're the best ❤️", 'buyer@example.com']);
    },
    async 'only Stripe can say an order is paid'() {
        const e = env(), id = await newOrder(e);
        assert.equal((await pay(e, id, {}, { secret: 'guess' })).status, 400);
        assert.equal((await pay(e, id, {}, { age: 900 })).status, 400);
        assert.equal((await call(e, 'POST', '/stripe', '{}')).status, 400);
        await pay(e, id, { payment_link: 'plink_premium' });
        await pay(e, id, { payment_status: 'unpaid' });
        assert.deepEqual(await queue(e), []);
    },
    async 'a slow bank payment counts when it clears'() {
        const e = env(), id = await newOrder(e);
        await pay(e, id, { payment_status: 'unpaid' });
        await pay(e, id, {}, { type: 'checkout.session.async_payment_succeeded' });
        assert.equal((await queue(e)).length, 1);
    },
    async 'money without an order is held for a person, not lost'() {
        const e = env(), id = await newOrder(e);
        await pay(e, null); await pay(e, null);
        await pay(e, id, { id: 'cs_2' }); await pay(e, id, { id: 'cs_3' });
        const q = await queue(e);
        assert.deepEqual(q.map((o) => o.status).sort(), ['held', 'held', 'paid']);
    },
    async 'the pipeline needs its token, and sent is final'() {
        const e = env(), id = await newOrder(e);
        await pay(e, id);
        for (const h of [{}, { Authorization: 'Bearer nope' }, { Authorization: 'Bearer pipeline-tokeX' }]) assert.equal((await call(e, 'GET', '/pipeline/orders', undefined, h)).status, 401);
        assert.equal((await call(e, 'POST', '/pipeline/orders/' + id, { status: 'sent' })).status, 401);
        assert.equal((await call(e, 'POST', '/pipeline/orders/' + id, { status: 'draft' }, auth)).status, 400);
        await call(e, 'POST', '/pipeline/orders/' + id, { status: 'making' }, auth);
        assert.equal((await queue(e))[0].tries, 1);
        await call(e, 'POST', '/pipeline/orders/' + id, { status: 'sent' }, auth);
        assert.equal((await call(e, 'POST', '/pipeline/orders/' + id, { status: 'making' }, auth)).status, 404);
        assert.deepEqual(await queue(e), []);
        assert.deepEqual((await call(e, 'GET', '/orders/' + id)).body, { status: 'sent' });
    },
    async 'bad orders are refused in plain words'() {
        const e = env();
        const bad = [{ scene: 'x' }, { to: ' ' }, { from: '' }, { message: '\n' }, { to: 'a'.repeat(41) }, { message: 'a'.repeat(256) }, { message: 5 },
            { photo: 'data:image/png;base64,AAAA' }, { photo: '/9j/<script>' }, { scene: 'chest', photo: '/9j/AAAA' }];
        for (const b of bad) { const r = await call(e, 'POST', '/orders', { ...good, ...b }); assert.equal(r.status, 400, JSON.stringify(b)); assert.ok(r.body.error); }
        assert.equal((await call(e, 'POST', '/orders', 'nonsense')).status, 400);
        assert.equal((await call(e, 'POST', '/orders', { ...good, photo: '/9j/' + 'A'.repeat(1_300_000) })).status, 413);
        assert.equal((await call(e, 'POST', '/orders', { ...good, message: '❤'.repeat(255), photo: '/9j/AAAA' })).status, 200);
    },
    async 'one visitor cannot flood it'() {
        const e = env(); let last;
        for (let i = 0; i < 13; i++) last = await call(e, 'POST', '/orders', good);
        assert.equal(last.status, 429);
        assert.equal((await call(e, 'POST', '/orders', good, { 'CF-Connecting-IP': '9.9.9.9' })).status, 200);
        assert.ok(!JSON.stringify(e.DB.db.prepare('SELECT * FROM orders').all()).includes('1.2.3.4'));
    },
    async 'private words are erased when the privacy page says'() {
        const e = env(), unpaid = await newOrder(e), id = await newOrder(e, { photo: '/9j/AAAA' });
        await pay(e, id); await call(e, 'POST', '/pipeline/orders/' + id, { status: 'sent' }, auth);
        await tidyUp(e);
        assert.equal(e.DB.db.prepare('SELECT COUNT(*) n FROM orders WHERE message IS NOT NULL').get().n, 2);
        e.DB.db.exec(`UPDATE orders SET created = created - ${3 * 86400}, updated = updated - ${31 * 86400}`);
        await tidyUp(e);
        assert.equal(e.DB.db.prepare('SELECT * FROM orders WHERE id = ?').get(unpaid), undefined);
        const row = e.DB.db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
        assert.deepEqual([row.to_name, row.from_name, row.message, row.photo, row.email, row.visitor], [null, null, null, null, null, null]);
    },
    async 'stuck orders never crowd out paid ones, and are erased after 60 days'() {
        const e = env();
        const add = (id, status, paid) => e.DB.db.prepare(`INSERT INTO orders (id, status, created, paid, updated) VALUES (?, ?, 1, ?, ?)`).run(id, status, paid, paid);
        for (let i = 0; i < 25; i++) add('held' + i, 'held', 100 + i);
        add('fresh', 'paid', Math.floor(Date.now() / 1000));
        const got = await call(e, 'GET', '/pipeline/orders', undefined, { Authorization: 'Bearer pipeline-token' });
        assert.equal(got.body.orders[0].id, 'fresh');
        await tidyUp(e);
        assert.deepEqual(e.DB.db.prepare('SELECT id FROM orders').all().map((r) => r.id), ['fresh']);
    },
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
    try { await run(); } catch (err) { failed++; console.log('  ✗', name, '\n   ', err.message.split('\n').slice(0, 6).join('\n    ')); }
}
console.log(`video-orders: ${Object.keys(tests).length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
