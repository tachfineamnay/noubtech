import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './app';
import { config } from './config';
import { migrate } from './db';
import { testDatabase } from './testing';

test('OTP à usage unique, origine stricte et révocation de session', async t => {
  const settings = config({ NODE_ENV: 'test', DATABASE_URL: 'unused', APP_SECRET: 'test secret used only in the test process' });
  const {owner, appDb, close} = await testDatabase();
  await migrate(owner);
  await migrate(owner);
  let code = '';
  const server = createApp(appDb, settings, async (_to, sent) => { code = sent; }).listen(0, '127.0.0.1');
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await close(); });
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api/auth`;
  const number = '0612345678';
  const post = (path: string, body: object, headers?: Record<string, string>) =>
    fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  assert.equal((await post('/request', { phone: number }, { Origin: 'https://other.test' })).status, 403);
  const requested = await post('/request', { phone: number });
  assert.equal(requested.status, 202);
  assert.deepEqual(await requested.json(), { expiresIn: 300 });
  assert.match(code, /^\d{6}$/);
  assert.equal((await post('/request', { phone: number })).status, 429);
  assert.equal((await post('/verify', { phone: number, code: code === '000000' ? '000001' : '000000' })).status, 401);
  const signed = await post('/verify', { phone: number, code });
  assert.equal(signed.status, 200);
  assert.equal((await signed.json()).phone, '+212612345678');
  const setCookie = signed.headers.get('set-cookie')!;
  assert.match(setCookie, /HttpOnly/);
  const cookie = setCookie.split(';')[0];
  assert.equal((await post('/verify', { phone: number, code })).status, 401);
  assert.equal((await fetch(base + '/session', { headers: { cookie } })).status, 200);
  assert.equal((await post('/logout', {}, { cookie })).status, 204);
  assert.equal((await fetch(base + '/session', { headers: { cookie } })).status, 401);
});
test('le démarrage production nécessite les réglages du fournisseur OTP', () => {
  assert.throws(() => config({ NODE_ENV: 'production', DATABASE_URL: 'unused', APP_SECRET: 'test secret used only in the test process',
    DATA_KEY: '0123456789abcdef'.repeat(4) }), /fournisseur OTP/);
});
