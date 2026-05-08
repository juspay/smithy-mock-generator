import { test } from 'node:test';
import assert from 'node:assert/strict';

const baseUrl = process.env.E2E_BASE_URL;
if (!baseUrl) throw new Error('E2E_BASE_URL not set; run via run-e2e.sh');

async function postJson(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: res.status !== 204 ? await res.json() : null };
}

async function getJson(path, init = {}) {
  const res = await fetch(`${baseUrl}${path}`, init);
  return { status: res.status, body: res.status !== 204 ? await res.json() : null };
}

test('CRUD round-trip on User resource', async () => {
  const create = await postJson('/users', { name: 'Alice', age: 30, status: 'ACTIVE' });
  assert.equal(create.status, 200, `expected 200, got ${create.status}`);
  const userId = create.body.user.userId;
  assert.ok(userId, 'created user has a userId');

  const got = await getJson(`/users/${userId}`);
  assert.equal(got.status, 200);
  assert.equal(got.body.user.name, 'Alice');

  const patch = await fetch(`${baseUrl}/users/${userId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ age: 31 }),
  });
  assert.equal(patch.status, 200);

  const list = await getJson('/users');
  assert.equal(list.status, 200);
  assert.equal(list.body.users.length, 1);

  const del = await fetch(`${baseUrl}/users/${userId}`, { method: 'DELETE' });
  assert.ok([200, 204].includes(del.status));

  const after = await getJson(`/users/${userId}`);
  assert.equal(after.status, 404);
  assert.match(after.body.message ?? '', /not found/i);
});

test('validation error returns 400 with field list', async () => {
  const res = await postJson('/users', {});  // missing required name
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'ValidationException');
  assert.ok(res.body.fieldList.some(f => f.path === 'name'));
});

const adminUrl = process.env.E2E_ADMIN_URL;

test('admin: install scenario, then X-Mock-Scenario header drives behavior', async (t) => {
  if (!adminUrl) {
    t.skip('admin port not provided; skipping admin scenario test');
    return;
  }

  // Install a scenario via the admin override API so the test does not depend
  // on whether the generated server is reading a yaml config.
  const installFlaky = await fetch(`${adminUrl}/admin/operations/example%23GetUser/override?scenario=flaky`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      failureRate: 1.0,
      onFailure: { status: 503, body: { code: 'Unavailable' } },
    }),
  });
  assert.equal(installFlaky.status, 204, 'install flaky override');

  const installNotFound = await fetch(`${adminUrl}/admin/operations/example%23GetUser/override?scenario=user-not-found`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ error: 'example#NotFound' }),
  });
  assert.equal(installNotFound.status, 204, 'install user-not-found override');

  // Seed a user for the tests below.
  const create = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Bob', age: 22, status: 'ACTIVE' }),
  });
  assert.equal(create.status, 200);
  const seeded = await create.json();
  const userId = seeded.user.userId;

  // Default flow returns 200.
  const baseline = await fetch(`${baseUrl}/users/${userId}`);
  assert.equal(baseline.status, 200);

  // Flaky scenario forces 503.
  const flaky = await fetch(`${baseUrl}/users/${userId}`, {
    headers: { 'x-mock-scenario': 'flaky' },
  });
  assert.equal(flaky.status, 503);
  const flakyBody = await flaky.json();
  assert.equal(flakyBody.code, 'Unavailable');

  // user-not-found scenario routes through the modeled NotFound error.
  const missing = await fetch(`${baseUrl}/users/${userId}`, {
    headers: { 'x-mock-scenario': 'user-not-found' },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('x-amzn-errortype'), 'NotFound');
});
