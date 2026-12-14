import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DliAdapter } from '../server/dli/adapter.js';

function startMockHttpServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        host: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}

test('REST driver sends Digest Auth and X-CSRF header and formats outlet/script calls', async () => {
  const requests = [];
  const server = await startMockHttpServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');

    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Digest ')) {
      res.writeHead(401, {
        'WWW-Authenticate': 'Digest realm="EPC7", nonce="abc123", qop="auth", algorithm=MD5'
      });
      res.end();
      return;
    }

    requests.push({
      method: req.method,
      url: req.url,
      csrf: req.headers['x-csrf'],
      auth,
      body
    });

    if (req.url === '/restapi/relay/outlets/' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          { name: 'R1', physical_state: true },
          { name: 'R2', physical_state: false },
          { name: 'R3', physical_state: true },
          { name: 'R4', physical_state: false },
          { name: 'R5', physical_state: false },
          { name: 'R6', physical_state: false },
          { name: 'R7', physical_state: false },
          { name: 'R8', physical_state: true }
        ])
      );
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });

  try {
    const adapter = new DliAdapter({
      host: server.host,
      username: 'admin',
      password: 'password123',
      apiMode: 'auto',
      mockMode: false
    });

    const status = await adapter.getStatus();
    assert.equal(status.activeMode, 'rest');
    assert.equal(status.outlets[0].state, true);
    assert.equal(status.outlets[1].state, false);
    assert.equal(status.outlets[7].state, true);

    await adapter.setOutlet(3, 'OFF');
    await adapter.setOutlet(4, 'CYCLE');
    await adapter.runScript('reboot_router');

    const offReq = requests.find((r) => r.url === '/restapi/relay/outlets/=2/state/');
    assert.ok(offReq);
    assert.equal(offReq.method, 'PUT');
    assert.equal(offReq.csrf, 'x');
    assert.equal(offReq.body, 'false');

    const cycleReq = requests.find((r) => r.url === '/restapi/relay/outlets/=3/cycle/');
    assert.ok(cycleReq);
    assert.equal(cycleReq.method, 'POST');
    assert.equal(cycleReq.csrf, 'x');

    const scriptReq = requests.find((r) => r.url === '/restapi/script/start/');
    assert.ok(scriptReq);
    assert.equal(scriptReq.method, 'POST');
    assert.deepEqual(JSON.parse(scriptReq.body), { user_function: 'reboot_router' });
  } finally {
    await server.close();
  }
});

test('Auto-detect falls back to Legacy driver when /restapi/ returns 404', async () => {
  const requests = [];
  const expectedBasic = `Basic ${Buffer.from('admin:1234').toString('base64')}`;

  const server = await startMockHttpServer((req, res) => {
    requests.push({ method: req.method, url: req.url, auth: req.headers.authorization });

    if (req.url.startsWith('/restapi/')) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    if (req.headers.authorization !== expectedBasic) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="LegacyEPC"' });
      res.end('Unauthorized');
      return;
    }

    if (req.url === '/status') {
      // 0x05 = binary 00000101 -> outlets 1 and 3 are ON
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><div id="state">05</div></body></html>');
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('OK');
  });

  try {
    const adapter = new DliAdapter({
      host: server.host,
      username: 'admin',
      password: '1234',
      apiMode: 'auto',
      mockMode: false
    });

    const status = await adapter.getStatus();
    assert.equal(status.activeMode, 'legacy');
    assert.equal(status.outlets[0].state, true);
    assert.equal(status.outlets[1].state, false);
    assert.equal(status.outlets[2].state, true);
    assert.equal(status.outlets[3].state, false);

    await adapter.setOutlet(2, 'ON');
    await adapter.setOutlet(5, 'CYCLE');
    await adapter.setAll('OFF', []);
    await adapter.runScript('42');

    assert.ok(requests.some((r) => r.url === '/outlet?2=ON'));
    assert.ok(requests.some((r) => r.url === '/outlet?5=CCL'));
    assert.ok(requests.some((r) => r.url === '/outlet?a=OFF'));
    assert.ok(requests.some((r) => r.url === '/script?run042'));
  } finally {
    await server.close();
  }
});

test('Adapter enforces cooldown on HTTP 403 lockout and allows manual retry', async () => {
  let hitCount = 0;
  let lockedOut = true;

  const server = await startMockHttpServer((req, res) => {
    hitCount += 1;
    if (lockedOut) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: [403, 'Security lockout in place'] }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([{ name: 'R1', physical_state: true }]));
  });

  try {
    const adapter = new DliAdapter({
      host: server.host,
      username: 'admin',
      password: '123',
      apiMode: 'rest',
      mockMode: false,
      cooldownMs: 5000
    });

    await assert.rejects(() => adapter.getStatus(), /Security lockout in place/);
    assert.equal(hitCount, 1);

    // Second call during cooldown must not hit the controller
    await assert.rejects(() => adapter.getStatus(), /Controller cooldown active/);
    assert.equal(hitCount, 1);

    // Clearing cooldown lets manual retry connect once lockout ends
    lockedOut = false;
    adapter.clearCooldown();
    const status = await adapter.getStatus({ force: true });
    assert.equal(status.connected, true);
    assert.equal(hitCount, 2);
  } finally {
    await server.close();
  }
});

test('Adapter shares in-flight status calls and caches status briefly', async () => {
  let hitCount = 0;

  const server = await startMockHttpServer((req, res) => {
    hitCount += 1;
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ name: 'R1', physical_state: true }]));
    }, 30);
  });

  try {
    const adapter = new DliAdapter({
      host: server.host,
      username: 'admin',
      password: '123',
      apiMode: 'rest',
      mockMode: false,
      statusCacheMs: 1000
    });

    const [a, b, c] = await Promise.all([
      adapter.getStatus(),
      adapter.getStatus(),
      adapter.getStatus()
    ]);
    assert.equal(a.outlets[0].state, true);
    assert.equal(b.outlets[0].state, true);
    assert.equal(c.outlets[0].state, true);
    assert.equal(hitCount, 1);

    // Immediate next read uses the 1s cache
    await adapter.getStatus();
    assert.equal(hitCount, 1);
  } finally {
    await server.close();
  }
});

test('REST driver reuses HTTP keep-alive socket across consecutive status polls', async () => {
  let connections = 0;
  let requests = 0;
  const server = http.createServer((_req, res) => {
    requests += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([{ name: 'R1', physical_state: true }]));
  });
  server.on('connection', () => {
    connections += 1;
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const adapter = new DliAdapter({
      host: `http://127.0.0.1:${port}`,
      username: 'admin',
      password: '123',
      apiMode: 'rest',
      mockMode: false,
      statusCacheMs: 0
    });

    await adapter.getStatus();
    await adapter.getStatus();
    await adapter.getStatus();

    assert.equal(requests, 3);
    assert.equal(connections, 1);
  } finally {
    await new Promise((done) => server.close(done));
  }
});
