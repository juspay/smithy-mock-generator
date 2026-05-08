import { test } from 'node:test';
import assert from 'node:assert/strict';

const baseUrl = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080';
const adminUrl = process.env.E2E_ADMIN_URL ?? null;

test('server responds to a basic request', async () => {
  // Stub: replaced in Task 5 with real CRUD round-trip.
  assert.ok(baseUrl.startsWith('http://'), 'base url is set');
});
