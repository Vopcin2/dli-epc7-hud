import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

const MAX_HEADER_SIZE = 131072; // 128 KB to handle large DLI Link headers
const sharedHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 4, keepAliveMsecs: 15000 });
const sharedHttpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 4,
  keepAliveMsecs: 15000,
  rejectUnauthorized: false
});

export function destroyRestAgents() {
  sharedHttpAgent.destroy();
  sharedHttpsAgent.destroy();
}

function normalizeBaseUrl(host) {
  const trimmed = String(host || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

function parseDigestChallenge(header) {
  const challenge = {};
  if (!header || !/^Digest\s+/i.test(header)) return null;
  const body = header.replace(/^Digest\s+/i, '');
  const regex = /([a-z0-9_-]+)=(?:"([^"]*)"|([^,\s]*))/gi;
  let match;
  while ((match = regex.exec(body)) !== null) {
    challenge[match[1].toLowerCase()] = match[2] ?? match[3] ?? '';
  }
  return challenge;
}

function hashValue(algo, input) {
  const normalized = String(algo || 'MD5').toUpperCase();
  const nodeAlgo = normalized.startsWith('SHA-256') ? 'sha256' : 'md5';
  return crypto.createHash(nodeAlgo).update(input).digest('hex');
}

function buildDigestHeader({ challenge, method, uri, username, password, nc = '00000001' }) {
  const algorithm = challenge.algorithm || 'MD5';
  const realm = challenge.realm || '';
  const nonce = challenge.nonce || '';
  const cnonce = crypto.randomBytes(8).toString('hex');
  const qopList = (challenge.qop || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const qop = qopList.includes('auth') ? 'auth' : qopList[0] || '';

  let ha1 = hashValue(algorithm, `${username}:${realm}:${password}`);
  if (algorithm.toUpperCase().endsWith('-SESS')) {
    ha1 = hashValue(algorithm, `${ha1}:${nonce}:${cnonce}`);
  }
  const ha2 = hashValue(algorithm, `${method.toUpperCase()}:${uri}`);

  const response = qop
    ? hashValue(algorithm, `${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : hashValue(algorithm, `${ha1}:${nonce}:${ha2}`);

  const parts = [
    `username="${username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${uri}"`,
    `response="${response}"`
  ];
  if (challenge.opaque) parts.push(`opaque="${challenge.opaque}"`);
  if (challenge.algorithm) parts.push(`algorithm=${challenge.algorithm}`);
  if (qop) {
    parts.push(`qop=${qop}`);
    parts.push(`nc=${nc}`);
    parts.push(`cnonce="${cnonce}"`);
  }
  return `Digest ${parts.join(', ')}`;
}

function httpRequest(urlString, { method = 'GET', headers = {}, body = undefined, timeoutMs = 8000 }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const transport = parsed.protocol === 'https:' ? https : http;
    const reqHeaders = { ...headers };
    const payload = body !== undefined ? Buffer.from(String(body), 'utf8') : null;
    if (payload !== null && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = String(payload.length);
    }

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
        agent: parsed.protocol === 'https:' ? sharedHttpsAgent : sharedHttpAgent,
        timeout: timeoutMs,
        maxHeaderSize: MAX_HEADER_SIZE,
        rejectUnauthorized: false
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const textBody = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode || 0;
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: {
              get: (name) => {
                const val = res.headers[String(name).toLowerCase()];
                return Array.isArray(val) ? val.join(', ') : val ?? null;
              }
            },
            text: async () => textBody,
            json: async () => JSON.parse(textBody)
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

function stripRefs(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripRefs);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && '$ref' in v && Object.keys(v).length === 1) {
      continue;
    }
    out[k] = stripRefs(v);
  }
  return out;
}

export class RestDriver {
  constructor({ host, username, password, timeoutMs = 8000 }) {
    this.mode = 'rest';
    this.baseUrl = normalizeBaseUrl(host);
    this.username = username || 'admin';
    this.password = password || '';
    this.timeoutMs = timeoutMs;
    this.ncCounter = 0;
    this.cachedChallenge = null;
  }

  async _request(path, { method = 'GET', body = undefined, headers = {} } = {}) {
    const url = `${this.baseUrl}${path}`;
    const baseHeaders = {
      'X-CSRF': 'x',
      Accept: 'application/json',
      ...headers
    };
    if (body !== undefined && !baseHeaders['Content-Type']) {
      baseHeaders['Content-Type'] = 'application/json';
    }

    const firstHeaders = { ...baseHeaders };
    if (this.cachedChallenge) {
      this.ncCounter += 1;
      const nc = this.ncCounter.toString(16).padStart(8, '0');
      firstHeaders.Authorization = buildDigestHeader({
        challenge: this.cachedChallenge,
        method,
        uri: path,
        username: this.username,
        password: this.password,
        nc
      });
    }

    const initialRes = await httpRequest(url, {
      method,
      headers: firstHeaders,
      body,
      timeoutMs: this.timeoutMs
    });

    if (initialRes.status !== 401) {
      return initialRes;
    }

    const wwwAuth = initialRes.headers.get('www-authenticate');
    const challenge = parseDigestChallenge(wwwAuth);
    if (!challenge) {
      this.cachedChallenge = null;
      return initialRes;
    }

    this.cachedChallenge = challenge;
    this.ncCounter += 1;
    const nc = this.ncCounter.toString(16).padStart(8, '0');
    const authHeader = buildDigestHeader({
      challenge,
      method,
      uri: path,
      username: this.username,
      password: this.password,
      nc
    });

    return httpRequest(url, {
      method,
      headers: {
        ...baseHeaders,
        Authorization: authHeader
      },
      body,
      timeoutMs: this.timeoutMs
    });
  }

  async _buildHttpError(prefix, res) {
    let detail = '';
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = await res.json().catch(() => null);
      if (Array.isArray(json?.error) && json.error[1]) {
        detail = `: ${json.error[1]}`;
      } else if (json?.message) {
        detail = `: ${json.message}`;
      }
    }
    const err = new Error(`${prefix} (HTTP ${res.status})${detail}`);
    err.status = res.status;
    err.isRestEndpoint = res.status === 403 || contentType.includes('application/json');
    return err;
  }

  async getResource(subpath, { depth = null } = {}) {
    const clean = subpath.startsWith('/') ? subpath : `/restapi/${subpath}`;
    const headers = depth ? { Range: `dli-depth=${depth}` } : {};
    const res = await this._request(clean, { method: 'GET', headers });
    if (!res.ok) {
      throw await this._buildHttpError(`REST GET ${clean} failed`, res);
    }
    return res.json();
  }

  async putResource(subpath, value) {
    const clean = subpath.startsWith('/') ? subpath : `/restapi/${subpath}`;
    const res = await this._request(clean, {
      method: 'PUT',
      body: JSON.stringify(value)
    });
    if (!res.ok) {
      throw await this._buildHttpError(`REST PUT ${clean} failed`, res);
    }
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : { ok: true };
    } catch {
      return { ok: true };
    }
  }

  async postResource(subpath, value) {
    const clean = subpath.startsWith('/') ? subpath : `/restapi/${subpath}`;
    const res = await this._request(clean, {
      method: 'POST',
      body: value !== undefined ? JSON.stringify(value) : undefined
    });
    if (!res.ok) {
      throw await this._buildHttpError(`REST POST ${clean} failed`, res);
    }
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : { ok: true };
    } catch {
      return { ok: true };
    }
  }

  async deleteResource(subpath) {
    const clean = subpath.startsWith('/') ? subpath : `/restapi/${subpath}`;
    const res = await this._request(clean, { method: 'DELETE' });
    if (!res.ok) {
      throw await this._buildHttpError(`REST DELETE ${clean} failed`, res);
    }
    return { ok: true };
  }

  async _applyLeafPatch(basePath, patch, allowedKeys) {
    const prefix = basePath.endsWith('/') ? basePath : `${basePath}/`;
    const applied = {};
    for (const key of allowedKeys) {
      if (patch[key] !== undefined) {
        await this.putResource(`${prefix}${key}/`, patch[key]);
        applied[key] = patch[key];
      }
    }
    return applied;
  }

  async probe() {
    const res = await this._request('/restapi/relay/outlets/', { method: 'GET' });
    if (!res.ok) {
      throw await this._buildHttpError('REST API error', res);
    }
    const data = await res.json();
    if (!Array.isArray(data)) {
      throw new Error('REST probe did not return an outlet array');
    }
    return true;
  }

  async getStatus() {
    const res = await this._request('/restapi/relay/outlets/', { method: 'GET' });
    if (!res.ok) {
      throw await this._buildHttpError('REST status failed', res);
    }
    const items = await res.json();
    const outlets = items.slice(0, 8).map((item, idx) => ({
      id: idx + 1,
      controllerName: item.name || `Outlet ${idx + 1}`,
      controllerLocked: Boolean(item.locked),
      critical: Boolean(item.critical),
      cycleDelay: item.cycle_delay ?? null,
      state: Boolean(item.physical_state ?? item.state),
      cycling: Boolean(item.transient_state === true && item.state === false),
      cyclingUntil: null
    }));
    return {
      controllerName: 'EPC7 (REST)',
      firmware: 'REST API',
      outlets
    };
  }

  async setOutlet(id, action) {
    const idx = Number(id) - 1;
    if (idx < 0 || idx > 7) {
      throw new Error(`Invalid outlet ID: ${id}`);
    }
    const normalized = String(action).toUpperCase();
    let res;
    if (normalized === 'ON' || normalized === 'OFF') {
      res = await this._request(`/restapi/relay/outlets/=${idx}/state/`, {
        method: 'PUT',
        body: JSON.stringify(normalized === 'ON')
      });
    } else if (normalized === 'CYCLE') {
      res = await this._request(`/restapi/relay/outlets/=${idx}/cycle/`, {
        method: 'POST'
      });
    } else {
      throw new Error(`Unsupported outlet action: ${action}`);
    }

    if (!res.ok) {
      throw await this._buildHttpError(`REST outlet ${id} ${normalized} failed`, res);
    }
    return { id: Number(id), action: normalized };
  }

  async updateControllerOutlet(id, patch) {
    const idx = Number(id) - 1;
    if (idx < 0 || idx > 7) {
      throw new Error(`Invalid outlet ID: ${id}`);
    }
    return this._applyLeafPatch(`/restapi/relay/outlets/=${idx}/`, patch, [
      'name',
      'locked',
      'critical',
      'cycle_delay'
    ]);
  }

  async setAll(action, skipIds = []) {
    const normalized = String(action).toUpperCase();
    if (normalized !== 'ON' && normalized !== 'OFF') {
      throw new Error(`Unsupported bulk action: ${action}`);
    }

    const skipSet = new Set(skipIds.map(Number));
    if (skipSet.size === 0) {
      const res = await this._request('/restapi/relay/outlets/all;/state/', {
        method: 'PUT',
        body: JSON.stringify(normalized === 'ON')
      });
      if (!res.ok) {
        throw await this._buildHttpError(`REST bulk ${normalized} failed`, res);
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
    const res = await this._request('/restapi/script/start/', {
      method: 'POST',
      body: JSON.stringify({ user_function: ref })
    });
    if (!res.ok) {
      throw await this._buildHttpError(`REST script "${ref}" failed`, res);
    }
    return { ok: true, scriptRef: ref, message: `REST script "${ref}" started` };
  }

  // --- Full EPC7 Webserver Subsystem Methods ---

  async getRelaySettings() {
    const relay = await this.getResource('/restapi/relay/', { depth: 2 });
    const userLines = await this.getResource('/restapi/relay/user_lines/').catch(() => ['', '']);
    return {
      name: relay.name ?? 'DLI Controller',
      model: relay.model ?? 'EPCR7',
      version: relay.version ?? '',
      online: Boolean(relay.online),
      sequence_delay: relay.sequence_delay ?? 0,
      min_sequence_delay: relay.min_sequence_delay ?? 1,
      cycle_delay: relay.cycle_delay ?? 0,
      relatch: relay.relatch ?? 10,
      fuses_enabled: Boolean(relay.fuses_enabled),
      fuse_relatch: relay.fuse_relatch ?? null,
      recovery_mode: relay.recovery_mode ?? 0,
      all_caps: Boolean(relay.all_caps),
      keypad_enabled: relay.keypad_enabled ?? true,
      min_relay_voltage: relay.min_relay_voltage ?? 8,
      lcd_columns: relay.lcd_columns ?? 16,
      lcd_rows: relay.lcd_rows ?? 2,
      user_lines: Array.isArray(userLines) ? userLines : ['', ''],
      user_message_timeout: relay.user_message_timeout ?? null,
      user_message_force_timeout: relay.user_message_force_timeout ?? 0,
      backlight_sequence: relay.backlight_sequence ?? '0',
      beep_sequence: relay.beep_sequence ?? '0'
    };
  }

  async updateRelaySettings(patch) {
    const applied = await this._applyLeafPatch('/restapi/relay/', patch, [
      'name',
      'sequence_delay',
      'cycle_delay',
      'relatch',
      'fuses_enabled',
      'fuse_relatch',
      'recovery_mode',
      'all_caps',
      'keypad_enabled',
      'user_message_timeout',
      'user_message_force_timeout',
      'backlight_sequence',
      'beep_sequence'
    ]);
    if (Array.isArray(patch.user_lines)) {
      for (let i = 0; i < Math.min(2, patch.user_lines.length); i += 1) {
        await this.putResource(`/restapi/relay/user_lines/=${i}/`, String(patch.user_lines[i] ?? ''));
      }
      applied.user_lines = patch.user_lines.slice(0, 2);
    }
    return applied;
  }

  async getAutoPing() {
    const data = await this.getResource('/restapi/autoping/', { depth: 3 });
    return {
      enabled: Boolean(data.enabled),
      resume_without_retrial: Boolean(data.resume_without_retrial),
      handle_failures_immediately: Boolean(data.handle_failures_immediately),
      ping_interval: data.ping_interval ?? 30,
      ping_timeout: data.ping_timeout ?? 150,
      pings_before_enabling: data.pings_before_enabling ?? 5,
      post_reboot_delay: data.post_reboot_delay ?? 120,
      max_reboot_count: data.max_reboot_count ?? 0,
      max_consecutive_reboot_count: data.max_consecutive_reboot_count ?? 5,
      items: Array.isArray(data.items) ? data.items : []
    };
  }

  async updateAutoPing(patch) {
    return this._applyLeafPatch('/restapi/autoping/', patch, [
      'enabled',
      'resume_without_retrial',
      'handle_failures_immediately',
      'ping_interval',
      'ping_timeout',
      'pings_before_enabling',
      'post_reboot_delay',
      'max_reboot_count',
      'max_consecutive_reboot_count'
    ]);
  }

  async addAutoPingItem(item) {
    return this.postResource('/restapi/autoping/items/', item);
  }

  async updateAutoPingItem(index, item) {
    return this.putResource(`/restapi/autoping/items/=${Number(index)}/`, item);
  }

  async deleteAutoPingItem(index) {
    return this.deleteResource(`/restapi/autoping/items/=${Number(index)}/`);
  }

  async getScriptEngine() {
    const data = await this.getResource('/restapi/script/', { depth: 2 });
    return {
      source: data.source ?? '',
      boot_handler: data.boot_handler ?? '',
      boot_handler_legacy: Boolean(data.boot_handler_legacy),
      step_delay: data.step_delay ?? 1,
      step_time_limit: data.step_time_limit ?? 10,
      traced: Boolean(data.traced),
      user_functions: data.user_functions ? Object.keys(data.user_functions) : [],
      threads: data.threads && typeof data.threads === 'object' ? data.threads : {},
      variables: data.variables && typeof data.variables === 'object' ? data.variables : {},
      snippets: data.snippets ? Object.keys(data.snippets) : []
    };
  }

  async updateScriptEngine(patch) {
    return this._applyLeafPatch('/restapi/script/', patch, [
      'source',
      'boot_handler',
      'boot_handler_legacy',
      'step_delay',
      'step_time_limit',
      'traced'
    ]);
  }

  async getScriptSnippet(name) {
    const encoded = encodeURIComponent(name);
    const data = await this.getResource(`/restapi/script/snippets/${encoded}/`);
    return { name, source: data?.source ?? (typeof data === 'string' ? data : '') };
  }

  async stopScriptThread(threadId) {
    const encoded = encodeURIComponent(threadId);
    return this.deleteResource(`/restapi/script/threads/${encoded}/`);
  }

  async getMeters() {
    const [meterRoot, buses, values] = await Promise.all([
      this.getResource('/restapi/meter/', { depth: 1 }),
      this.getResource('/restapi/meter/buses/', { depth: 2 }).catch(() => []),
      this.getResource('/restapi/meter/values/', { depth: 2 }).catch(() => ({}))
    ]);
    return {
      power_status: meterRoot.power_status ?? true,
      emergency_off_status: meterRoot.emergency_off_status ?? null,
      buses: Array.isArray(buses) ? buses : [],
      values: stripRefs(values)
    };
  }

  async getSystemConfig() {
    const [cfg, auth] = await Promise.all([
      this.getResource('/restapi/config/', { depth: 2 }),
      this.getResource('/restapi/auth/', { depth: 2 }).catch(() => ({}))
    ]);
    const users = await this.getResource('/restapi/auth/users/', { depth: 2 }).catch(() => []);
    const ntpPeers = await this.getResource('/restapi/config/ntp_peers/').catch(() => []);
    const httpPorts = await this.getResource('/restapi/config/http_ports/').catch(() => [80]);
    const httpsPorts = await this.getResource('/restapi/config/https_ports/').catch(() => [443]);

    return {
      identity: {
        hostname: cfg.hostname ?? '',
        serial: cfg.serial ?? '',
        hardware_id: cfg.hardware_id ?? '',
        version: cfg.version ?? '',
        oid: cfg.oid ?? '',
        location: cfg.location ?? '',
        contact: cfg.contact ?? '',
        outlet_label: cfg.outlet_label ?? 'Outlet',
        name_always_visible: Boolean(cfg.name_always_visible),
        refresh_enabled: Boolean(cfg.refresh_enabled),
        refresh_delay_minutes: cfg.refresh_delay_minutes ?? 1,
        image_format: cfg.image_format ?? 'png'
      },
      time: {
        timezone: cfg.timezone ?? 'UTC',
        ntp_server_enabled: Boolean(cfg.ntp_server_enabled),
        ntp_peers: Array.isArray(ntpPeers) ? ntpPeers : []
      },
      logging: {
        syslog_ip_address: cfg.syslog_ip_address ?? '',
        syslog_minimal_severity: cfg.syslog_minimal_severity ?? 8,
        upgrade_notify_blink: Boolean(cfg.upgrade_notify_blink),
        upgrade_notify_beep: Boolean(cfg.upgrade_notify_beep)
      },
      security: {
        allow_restapi: Boolean(cfg.allow_restapi),
        allow_restapi_nonadmin: Boolean(cfg.allow_restapi_nonadmin),
        allow_restapi_origins: Array.isArray(cfg.allow_restapi_origins) ? cfg.allow_restapi_origins : [],
        allow_plaintext_logins: Boolean(cfg.allow_plaintext_logins),
        allow_modifying_get: Boolean(cfg.allow_modifying_get),
        allow_jsonrpc: Boolean(cfg.allow_jsonrpc),
        allow_jsonrpc_nonadmin: Boolean(cfg.allow_jsonrpc_nonadmin),
        allow_coapws: Boolean(cfg.allow_coapws),
        allow_coapws_nonadmin: Boolean(cfg.allow_coapws_nonadmin),
        allow_coapws_origins: Array.isArray(cfg.allow_coapws_origins) ? cfg.allow_coapws_origins : [],
        relax_nonhtml_methods: Boolean(cfg.relax_nonhtml_methods),
        relax_nonhtml_content_types: Boolean(cfg.relax_nonhtml_content_types),
        ssh_enabled: Boolean(cfg.ssh_enabled),
        ssh_port: cfg.ssh_port ?? 22,
        lockout_delay_minutes: cfg.lockout_delay_minutes ?? 5,
        cookie_timeout: auth.cookie_timeout ?? 1800,
        realm: auth.realm ?? '',
        http_ports: Array.isArray(httpPorts) ? httpPorts : [80],
        https_ports: Array.isArray(httpsPorts) ? httpsPorts : [443]
      },
      protection: {
        protect_admin: Boolean(cfg.protect_admin),
        protect_network: Boolean(cfg.protect_network),
        protect_firmware: Boolean(cfg.protect_firmware),
        protect_maintenance: Boolean(cfg.protect_maintenance),
        protect_notification: Boolean(cfg.protect_notification),
        protect_private_config: Boolean(cfg.protect_private_config),
        protect_restore: Boolean(cfg.protect_restore)
      },
      branding: {
        brand_name: cfg.brand_name ?? '',
        brand_company_name: cfg.brand_company_name ?? '',
        custom_brand_name: cfg.custom_brand_name ?? '',
        custom_brand_company_name: cfg.custom_brand_company_name ?? '',
        custom_brand_url: cfg.custom_brand_url ?? '',
        custom_brand_logo: cfg.custom_brand_logo ?? '',
        custom_brand_logo_width: cfg.custom_brand_logo_width ?? '',
        custom_brand_logo_height: cfg.custom_brand_logo_height ?? '',
        custom_support_email: cfg.custom_support_email ?? '',
        custom_support_url: cfg.custom_support_url ?? '',
        custom_help_url: cfg.custom_help_url ?? '',
        custom_update_url: cfg.custom_update_url ?? '',
        custom_register_url: cfg.custom_register_url ?? ''
      },
      users: Array.isArray(users)
        ? users.map((u) => ({
            name: u.name,
            is_admin: Boolean(u.is_admin),
            outlets: u.outlets ?? []
          }))
        : []
    };
  }

  async updateSystemConfig(patch) {
    const configKeys = [
      'hostname',
      'location',
      'contact',
      'outlet_label',
      'name_always_visible',
      'refresh_enabled',
      'refresh_delay_minutes',
      'image_format',
      'timezone',
      'ntp_server_enabled',
      'ntp_peers',
      'syslog_ip_address',
      'syslog_minimal_severity',
      'upgrade_notify_blink',
      'upgrade_notify_beep',
      'allow_restapi',
      'allow_restapi_nonadmin',
      'allow_restapi_origins',
      'allow_plaintext_logins',
      'allow_modifying_get',
      'allow_jsonrpc',
      'allow_jsonrpc_nonadmin',
      'allow_coapws',
      'allow_coapws_nonadmin',
      'allow_coapws_origins',
      'relax_nonhtml_methods',
      'relax_nonhtml_content_types',
      'ssh_enabled',
      'ssh_port',
      'lockout_delay_minutes',
      'custom_brand_name',
      'custom_brand_company_name',
      'custom_brand_url',
      'custom_brand_logo',
      'custom_brand_logo_width',
      'custom_brand_logo_height',
      'custom_support_email',
      'custom_support_url',
      'custom_help_url',
      'custom_update_url',
      'custom_register_url'
    ];
    const applied = await this._applyLeafPatch('/restapi/config/', patch, configKeys);
    if (patch.cookie_timeout !== undefined) {
      await this.putResource('/restapi/auth/cookie_timeout/', Number(patch.cookie_timeout));
      applied.cookie_timeout = Number(patch.cookie_timeout);
    }
    return applied;
  }

  async getNetwork() {
    const [root, wired, wireless] = await Promise.all([
      this.getResource('/restapi/network/', { depth: 1 }),
      this.getResource('/restapi/network/wired/', { depth: 2 }).catch(() => ({})),
      this.getResource('/restapi/network/wireless/', { depth: 2 }).catch(() => ({}))
    ]);
    const safeWireless = { ...stripRefs(wireless) };
    delete safeWireless.key;
    return {
      same_subnet_only: Boolean(root.same_subnet_only),
      wired: stripRefs(wired),
      wireless: safeWireless
    };
  }

  async updateNetwork(patch) {
    const applied = {};
    if (patch.same_subnet_only !== undefined) {
      await this.putResource('/restapi/network/same_subnet_only/', Boolean(patch.same_subnet_only));
      applied.same_subnet_only = Boolean(patch.same_subnet_only);
    }
    if (patch.wired && typeof patch.wired === 'object') {
      applied.wired = await this._applyLeafPatch('/restapi/network/wired/', patch.wired, [
        'protocol',
        'ip_address',
        'netmask',
        'gateway',
        'dns_servers',
        'metric',
        'serve_dns'
      ]);
    }
    if (patch.wireless && typeof patch.wireless === 'object') {
      applied.wireless = await this._applyLeafPatch('/restapi/network/wireless/', patch.wireless, [
        'enabled',
        'mode',
        'ssid',
        'channel',
        'encryption',
        'key',
        'protocol',
        'ip_address',
        'netmask',
        'gateway',
        'dns_servers',
        'metric',
        'serve_dns',
        'wac_enabled'
      ]);
    }
    return applied;
  }

  async getIntegrations() {
    const [mqtt, snmp, modbus, upnp, notification] = await Promise.all([
      this.getResource('/restapi/mqtt/', { depth: 2 }).catch(() => ({})),
      this.getResource('/restapi/snmp/', { depth: 2 }).catch(() => ({})),
      this.getResource('/restapi/modbus/', { depth: 2 }).catch(() => ({})),
      this.getResource('/restapi/upnp/', { depth: 2 }).catch(() => ({})),
      this.getResource('/restapi/notification/', { depth: 2 }).catch(() => ({}))
    ]);
    const safeMqtt = { ...stripRefs(mqtt) };
    delete safeMqtt.password;
    return {
      mqtt: safeMqtt,
      snmp: {
        enabled: Boolean(snmp.enabled),
        engine_id: snmp.engine_id ?? '',
        users: snmp.users ? Object.keys(snmp.users) : []
      },
      modbus: {
        enabled: Boolean(modbus.enabled),
        port: modbus.port ?? 502
      },
      upnp: {
        enabled: Boolean(upnp.enabled),
        profiles: upnp.profiles ? Object.keys(upnp.profiles) : []
      },
      notification: {
        known_sink_types: notification.known_sink_types ? Object.keys(notification.known_sink_types) : [],
        sinks: Array.isArray(notification.sinks) ? notification.sinks : [],
        rulesCount: Array.isArray(notification.rules) ? notification.rules.length : 0
      }
    };
  }

  async updateIntegration(protocol, patch) {
    if (protocol === 'mqtt') {
      return this._applyLeafPatch('/restapi/mqtt/', patch, [
        'enabled',
        'broker_address',
        'broker_port',
        'username',
        'password',
        'use_ssl',
        'topic_root',
        'lwt_topic',
        'lwt_payload',
        'lwt_qos',
        'lwt_retain',
        'connect_topic',
        'connect_payload',
        'disconnect_topic',
        'disconnect_payload'
      ]);
    }
    if (protocol === 'snmp') {
      return this._applyLeafPatch('/restapi/snmp/', patch, ['enabled']);
    }
    if (protocol === 'modbus') {
      return this._applyLeafPatch('/restapi/modbus/', patch, ['enabled', 'port']);
    }
    if (protocol === 'upnp') {
      return this._applyLeafPatch('/restapi/upnp/', patch, ['enabled']);
    }
    throw new Error(`Unsupported protocol: ${protocol}`);
  }
}
