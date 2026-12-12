function normalizeBaseUrl(host) {
  const trimmed = String(host || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

export function parseLegacyStateHex(html) {
  const match = /<div\s+id=["']state["'][^>]*>([0-9a-fA-F]{1,2})<\/div>/i.exec(html);
  if (!match) return null;
  const mask = Number.parseInt(match[1], 16);
  if (Number.isNaN(mask)) return null;
  const outlets = [];
  for (let i = 0; i < 8; i += 1) {
    outlets.push({
      id: i + 1,
      state: Boolean((mask >> i) & 1),
      cycling: false,
      cyclingUntil: null
    });
  }
  return outlets;
}

export function parseLegacyIndexHtml(html) {
  const outlets = [];
  for (let i = 1; i <= 8; i += 1) {
    const rowRegex = new RegExp(`outlet\\?${i}=(OFF|ON)`, 'i');
    const match = rowRegex.exec(html);
    if (!match) return null;
    // If the toggle link offers OFF, the outlet is currently ON
    const currentlyOn = match[1].toUpperCase() === 'OFF';
    outlets.push({
      id: i,
      state: currentlyOn,
      cycling: false,
      cyclingUntil: null
    });
  }
  return outlets;
}

export class LegacyDriver {
  constructor({ host, username, password, timeoutMs = 5000 }) {
    this.mode = 'legacy';
    this.baseUrl = normalizeBaseUrl(host);
    this.username = username || 'admin';
    this.password = password || '';
    this.timeoutMs = timeoutMs;
  }

  _authHeaders() {
    const token = Buffer.from(`${this.username}:${this.password}`).toString('base64');
    return {
      Authorization: `Basic ${token}`
    };
  }

  async _request(path) {
    const url = `${this.baseUrl}${path}`;
    return fetch(url, {
      method: 'GET',
      headers: this._authHeaders(),
      signal: AbortSignal.timeout(this.timeoutMs)
    });
  }

  async probe() {
    const res = await this._request('/status');
    if (!res.ok) {
      const err = new Error(`Legacy probe failed with status ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const text = await res.text();
    if (!parseLegacyStateHex(text)) {
      throw new Error('Legacy /status did not contain an outlet state bitmask');
    }
    return true;
  }

  async getStatus() {
    const statusRes = await this._request('/status');
    if (statusRes.ok) {
      const html = await statusRes.text();
      const outlets = parseLegacyStateHex(html);
      if (outlets) {
        return {
          controllerName: 'EPC7 (LEGACY)',
          firmware: 'Legacy HTTP',
          outlets
        };
      }
    }

    const indexRes = await this._request('/index.htm');
    if (!indexRes.ok) {
      throw new Error(`Legacy status failed: HTTP ${indexRes.status}`);
    }
    const indexHtml = await indexRes.text();
    const fallbackOutlets = parseLegacyIndexHtml(indexHtml);
    if (!fallbackOutlets) {
      throw new Error('Could not parse outlet states from legacy controller');
    }
    return {
      controllerName: 'EPC7 (LEGACY)',
      firmware: 'Legacy HTTP',
      outlets: fallbackOutlets
    };
  }

  async setOutlet(id, action) {
    const num = Number(id);
    if (num < 1 || num > 8) {
      throw new Error(`Invalid outlet ID: ${id}`);
    }
    const normalized = String(action).toUpperCase();
    const cmd = normalized === 'CYCLE' ? 'CCL' : normalized;
    if (!['ON', 'OFF', 'CCL'].includes(cmd)) {
      throw new Error(`Unsupported outlet action: ${action}`);
    }
    const res = await this._request(`/outlet?${num}=${cmd}`);
    if (!res.ok) {
      throw new Error(`Legacy outlet ${num} ${cmd} failed: HTTP ${res.status}`);
    }
    return { id: num, action: normalized };
  }

  async setAll(action, skipIds = []) {
    const normalized = String(action).toUpperCase();
    if (normalized !== 'ON' && normalized !== 'OFF') {
      throw new Error(`Unsupported bulk action: ${action}`);
    }
    const skipSet = new Set(skipIds.map(Number));
    if (skipSet.size === 0) {
      const res = await this._request(`/outlet?a=${normalized}`);
      if (!res.ok) {
        throw new Error(`Legacy bulk ${normalized} failed: HTTP ${res.status}`);
      }
      return { affected: [1, 2, 3, 4, 5, 6, 7, 8], skipped: [] };
    }

    const affected = [];
    for (let id = 1; id <= 8; id += 1) {
      if (skipSet.has(id)) continue;
      await this.setOutlet(id, normalized);
      affected.push(id);
    }
    return { affected, skipped: [...skipSet] };
  }

  async runScript(scriptRef) {
    const ref = String(scriptRef || '').trim();
    if (!ref) {
      throw new Error('Script reference is required');
    }
    const lineArg = /^\d+$/.test(ref) ? ref.padStart(3, '0') : ref;
    const res = await this._request(`/script?run${lineArg}`);
    if (!res.ok) {
      throw new Error(`Legacy script "${ref}" failed: HTTP ${res.status}`);
    }
    return { ok: true, scriptRef: ref, message: `Legacy script "run${lineArg}" triggered` };
  }
}
