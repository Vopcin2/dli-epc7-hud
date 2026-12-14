import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

async function startTestServer(extraOptions = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'epc7-test-'));
  const instance = createApp({
    dataDir: tempDir,
    cycleDurationMs: 120,
    stepDelayScaleMs: 80,
    env: {
      DLI_HOST: '192.168.0.100',
      DLI_USERNAME: 'admin',
      DLI_PASSWORD: 'secret',
      DLI_API_MODE: 'auto',
      DLI_MOCK_MODE: 'true',
      DASHBOARD_PIN: '0451',
      SESSION_SECRET: 'unit-test-secret'
    },
    ...extraOptions
  });

  const server = await new Promise((resolve) => {
    const s = instance.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    ...instance,
    async close() {
      instance.adapter.cleanup();
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  };
}

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

test('PIN authentication blocks unauthenticated calls, rejects wrong PIN, unlocks, and logs out', async () => {
  const srv = await startTestServer();
  try {
    // 1. Unauthenticated status check
    const auth0 = await fetch(`${srv.baseUrl}/api/auth/status`);
    assert.equal(auth0.status, 200);
    assert.deepEqual(await auth0.json(), { authenticated: false });

    // 2. Protected route rejected without cookie
    const unauthStatus = await fetch(`${srv.baseUrl}/api/status`);
    assert.equal(unauthStatus.status, 401);

    // 3. Wrong PIN rejected
    const badLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '9999' })
    });
    assert.equal(badLogin.status, 401);

    // 4. Valid PIN accepted and sets HttpOnly cookie
    const goodLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0451' })
    });
    assert.equal(goodLogin.status, 200);
    const rawSetCookie = goodLogin.headers.get('set-cookie') || '';
    assert.match(rawSetCookie, /HttpOnly/i);
    const cookie = extractCookie(goodLogin);
    assert.ok(cookie.startsWith('epc7_session='));

    // 5. Protected route works with session cookie
    const authedStatus = await fetch(`${srv.baseUrl}/api/status`, {
      headers: { Cookie: cookie }
    });
    assert.equal(authedStatus.status, 200);
    const statusJson = await authedStatus.json();
    assert.equal(statusJson.activeMode, 'mock');
    assert.equal(statusJson.outlets.length, 8);

    // 6. Logout clears cookie
    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie }
    });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') || '', /epc7_session=;/);
  } finally {
    await srv.close();
  }
});

test('Mock driver controls outlets, runs cycles, and enforces safety locks', async () => {
  const srv = await startTestServer();
  try {
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0451' })
    });
    const cookie = extractCookie(loginRes);
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    // Outlet 1 is locked by default -> OFF and CYCLE must be blocked with 423
    const lockedOff = await fetch(`${srv.baseUrl}/api/outlets/1/state`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'OFF' })
    });
    assert.equal(lockedOff.status, 423);

    const lockedCycle = await fetch(`${srv.baseUrl}/api/outlets/1/state`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'CYCLE' })
    });
    assert.equal(lockedCycle.status, 423);

    // Outlet 5 is unlocked and OFF -> turn ON
    const turnOn = await fetch(`${srv.baseUrl}/api/outlets/5/state`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'ON' })
    });
    assert.equal(turnOn.status, 200);

    let status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    assert.equal(status.outlets.find((o) => o.id === 5).state, true);

    // Cycle Outlet 5 -> temporarily OFF/cycling, then back ON
    const cycleRes = await fetch(`${srv.baseUrl}/api/outlets/5/state`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'CYCLE' })
    });
    assert.equal(cycleRes.status, 200);

    status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    const cyclingOutlet = status.outlets.find((o) => o.id === 5);
    assert.equal(cyclingOutlet.cycling, true);
    assert.equal(cyclingOutlet.state, false);

    await new Promise((r) => setTimeout(r, 180));
    status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    assert.equal(status.outlets.find((o) => o.id === 5).state, true);
    assert.equal(status.outlets.find((o) => o.id === 5).cycling, false);

    // ALL OFF skips locked outlets (1 and 2)
    const allOffRes = await fetch(`${srv.baseUrl}/api/outlets/all`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'OFF' })
    });
    assert.equal(allOffRes.status, 200);
    const allOffJson = await allOffRes.json();
    assert.deepEqual(allOffJson.skipped.sort(), [1, 2]);

    status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    assert.equal(status.outlets.find((o) => o.id === 1).state, true);
    assert.equal(status.outlets.find((o) => o.id === 2).state, true);
    assert.equal(status.outlets.find((o) => o.id === 3).state, false);
    assert.equal(status.outlets.find((o) => o.id === 5).state, false);

    // ALL ON powers unlocked outlets back ON
    const allOnRes = await fetch(`${srv.baseUrl}/api/outlets/all`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'ON' })
    });
    assert.equal(allOnRes.status, 200);
    status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    assert.equal(status.outlets.find((o) => o.id === 8).state, true);
  } finally {
    await srv.close();
  }
});

test('Sequence runner executes steps in order and supports emergency abort', async () => {
  const srv = await startTestServer({ stepDelayScaleMs: 100 });
  try {
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0451' })
    });
    const cookie = extractCookie(loginRes);
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    // Create a 2-step sequence
    const createRes = await fetch(`${srv.baseUrl}/api/sequences`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'TEST BOOT',
        description: 'Turn on 7 then 8',
        steps: [
          { outlet: 7, action: 'ON', delaySeconds: 1 },
          { outlet: 8, action: 'ON', delaySeconds: 0 }
        ]
      })
    });
    assert.equal(createRes.status, 201);
    const { sequence } = await createRes.json();

    // Run sequence and wait for completion
    const runRes = await fetch(`${srv.baseUrl}/api/sequences/${sequence.id}/run`, {
      method: 'POST',
      headers
    });
    assert.equal(runRes.status, 202);

    await new Promise((r) => setTimeout(r, 250));
    let status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    assert.equal(status.sequenceState.status, 'completed');
    assert.equal(status.outlets.find((o) => o.id === 7).state, true);
    assert.equal(status.outlets.find((o) => o.id === 8).state, true);

    // Create a longer sequence and abort mid-run
    const slowRes = await fetch(`${srv.baseUrl}/api/sequences`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'SLOW SHUTDOWN',
        steps: [
          { outlet: 7, action: 'OFF', delaySeconds: 5 },
          { outlet: 8, action: 'OFF', delaySeconds: 0 }
        ]
      })
    });
    const { sequence: slowSeq } = await slowRes.json();

    await fetch(`${srv.baseUrl}/api/sequences/${slowSeq.id}/run`, { method: 'POST', headers });
    await new Promise((r) => setTimeout(r, 40));

    const abortRes = await fetch(`${srv.baseUrl}/api/sequences/abort`, { method: 'POST', headers });
    assert.equal(abortRes.status, 200);
    const abortJson = await abortRes.json();
    assert.equal(abortJson.aborted, true);

    await new Promise((r) => setTimeout(r, 60));
    status = await (await fetch(`${srv.baseUrl}/api/status`, { headers })).json();
    assert.equal(status.sequenceState.status, 'aborted');
    assert.equal(status.outlets.find((o) => o.id === 7).state, false);
    assert.equal(status.outlets.find((o) => o.id === 8).state, true);
  } finally {
    await srv.close();
  }
});

test('Device subsystem routes expose and update relay, autoping, lua, meters, system, network, and protocols', async () => {
  const srv = await startTestServer();
  try {
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0451' })
    });
    const cookie = extractCookie(loginRes);
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    // Relay & LCD
    const relayRes = await fetch(`${srv.baseUrl}/api/device/relay`, { headers });
    assert.equal(relayRes.status, 200);
    const { relay } = await relayRes.json();
    assert.equal(relay.lcd_columns, 16);

    const updRelay = await fetch(`${srv.baseUrl}/api/device/relay`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ sequence_delay: 5, user_lines: ['LINE ONE', 'LINE TWO'] })
    });
    assert.equal(updRelay.status, 200);

    // AutoPing
    const apAdd = await fetch(`${srv.baseUrl}/api/device/autoping/items`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ addresses: ['9.9.9.9'], outlets: [2], enabled: true })
    });
    assert.equal(apAdd.status, 201);
    const apGet = await (await fetch(`${srv.baseUrl}/api/device/autoping`, { headers })).json();
    assert.equal(apGet.autoping.items.length, 2);

    // Lua Script Engine
    const engRes = await (await fetch(`${srv.baseUrl}/api/device/script-engine`, { headers })).json();
    assert.ok(Array.isArray(engRes.engine.snippets));
    const snipRes = await (
      await fetch(`${srv.baseUrl}/api/device/script-engine/snippets/${encodeURIComponent(engRes.engine.snippets[0])}`, {
        headers
      })
    ).json();
    assert.ok(snipRes.snippet.source.includes('Mock snippet'));

    // Meters
    const metersRes = await (await fetch(`${srv.baseUrl}/api/device/meters`, { headers })).json();
    assert.ok(metersRes.meters.buses.length >= 2);
    assert.ok(metersRes.meters.values['buses.0.voltage']);

    // System, Network, Integrations
    const sysRes = await (await fetch(`${srv.baseUrl}/api/device/system`, { headers })).json();
    assert.equal(sysRes.system.security.allow_restapi, true);

    const netRes = await (await fetch(`${srv.baseUrl}/api/device/network`, { headers })).json();
    assert.equal(netRes.network.same_subnet_only, true);

    const intRes = await (await fetch(`${srv.baseUrl}/api/device/integrations`, { headers })).json();
    assert.equal(intRes.integrations.modbus.port, 502);

    const updModbus = await fetch(`${srv.baseUrl}/api/device/integrations/modbus`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ enabled: true, port: 1502 })
    });
    assert.equal(updModbus.status, 200);
    const intAfter = await (await fetch(`${srv.baseUrl}/api/device/integrations`, { headers })).json();
    assert.equal(intAfter.integrations.modbus.enabled, true);
    assert.equal(intAfter.integrations.modbus.port, 1502);
  } finally {
    await srv.close();
  }
});

test('Server emits security headers and disables x-powered-by', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/auth/status`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('referrer-policy'), 'same-origin');
  } finally {
    await srv.close();
  }
});
