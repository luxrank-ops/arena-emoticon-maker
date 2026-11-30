// Disposable CI fixture only. Run against a new scripts/kv-stub.mjs instance BEFORE starting the app.
// New users no longer receive credits; this models a preserved historical 12-credit balance.
import assert from 'node:assert/strict';

const url = new URL(process.env.SMOKE_STORAGE_URL || 'http://127.0.0.1:4588');
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'Smoke fixtures are local-only');
const id = process.env.SMOKE_SESSION_ID || 'smoke_ci_legacy';
assert.match(id, /^smoke_[a-zA-Z0-9_-]+$/);
async function command(...args) {
  const response = await fetch(url, { method: 'POST', body: JSON.stringify(args) });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.error, undefined);
  return data.result;
}
assert.equal(await command('GET', 'emotime:store'), null, 'Refusing to replace an existing database; start a NEW disposable stub');
const createdAt = '2026-11-01T00:00:00.000Z';
const fixture = {
  version: 1,
  users: [{ id, name: 'Synthetic historical balance', credits: 12, role: 'user', plan: 'FREE', createdAt, lastGrantAt: createdAt }],
  credits: [{ id: 'cr_smoke_historical', userId: id, delta: 12, reason: 'SUBSCRIPTION_GRANT', refType: 'historical-fixture', refId: '2026-11', balanceAfter: 12, createdAt }],
};
assert.equal(await command('SET', 'emotime:store', JSON.stringify(fixture)), 'OK');
console.log(`Disposable smoke fixture ready for ${id}; no application grant or production data was used.`);
