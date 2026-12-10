import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

// No target URL is accepted: this runner can only exercise its own loopback server.
const directory = await mkdtemp(path.join(tmpdir(), 'sts-load-'));
process.env.NODE_ENV = 'test';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.SUPABASE_SECRET_KEY = '';
process.env.STS_DB_FILE = path.join(directory, 'database.json');
process.env.ADMIN_PASSWORD = 'isolated-load-test-password';
const { app } = await import('../src/server/app');
const { store } = await import('../src/server/store');
const server = app.listen(0, '127.0.0.1');
try {
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const login = await store.loginUser('admin', process.env.ADMIN_PASSWORD);
  assert.ok(login);
  const headers = { Authorization: `Bearer ${login.token}` };
  const before = await readFile(process.env.STS_DB_FILE, 'utf8');
  const routes = ['/api/health', '/api/schools', '/api/departments-programmes', `/api/auth/me/${login.user.id}`];
  const results = [];
  for (const concurrency of [10, 50, 100, 200]) {
    const latencies: number[] = [];
    let next = 0;
    let failures = 0;
    const started = performance.now();
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (true) {
        const index = next++;
        if (index >= 2000) break;
        const start = performance.now();
        try {
          const response = await fetch(base + routes[index % routes.length], { headers, signal: AbortSignal.timeout(15000) });
          const body = await response.json();
          if (response.status !== 200 || !body) failures++;
        } catch { failures++; }
        latencies.push(performance.now() - start);
      }
    }));
    latencies.sort((a, b) => a - b);
    const percentile = (p: number) => Math.round(latencies[Math.ceil(latencies.length * p) - 1]);
    const result = { concurrency, requests: 2000, failures, requestsPerSecond: Math.round(2000000 / (performance.now() - started)), p50ms: percentile(.5), p95ms: percentile(.95), p99ms: percentile(.99) };
    results.push(result);
    console.log(JSON.stringify(result));
  }
  assert.equal(await readFile(process.env.STS_DB_FILE, 'utf8'), before, 'read traffic changed persisted data');
  const forged = await fetch(`${base}/api/auth/me/${login.user.id}`, { headers: { Authorization: `Bearer jwt_token_${login.user.id}_${Date.now()}` } });
  assert.ok([401, 403].includes(forged.status));
  const malformed = await fetch(`${base}/api/attendance/check-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(malformed.status, 400);
  const burst = await Promise.all(Array.from({ length: 40 }, () => fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': Math.random().toString() }, body: '{}'
  })));
  assert.ok(burst.some(response => response.status === 429), 'auth burst was not throttled');
  const report = { date: new Date().toISOString(), storage: 'isolated LOCAL_JSON', results, integrity: 'passed', forgedToken: 'blocked', malformedJson: 'blocked', authenticationBurst: 'throttled', limitations: 'Small local fixture; does not measure Supabase, distributed traffic, browser rendering or production capacity.' };
  await writeFile('load-test-results.json', JSON.stringify(report, null, 2) + '\n');
  assert.ok(results.every(result => result.failures === 0), 'load requests failed; inspect load-test-results.json');
} finally {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await rm(directory, { recursive: true, force: true });
}
