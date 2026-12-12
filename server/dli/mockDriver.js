export class MockDriver {
  constructor({ cycleDurationMs = 3000 } = {}) {
    this.mode = 'mock';
    this.cycleDurationMs = cycleDurationMs;
    this.timers = new Map();
    this.outlets = [
      { id: 1, controllerName: 'Outlet 1', controllerLocked: false, critical: true, cycleDelay: null, state: true, cycling: false, cyclingUntil: null },
      { id: 2, controllerName: 'Outlet 2', controllerLocked: false, critical: true, cycleDelay: null, state: true, cycling: false, cyclingUntil: null },
      { id: 3, controllerName: 'Outlet 3', controllerLocked: false, critical: false, cycleDelay: null, state: true, cycling: false, cyclingUntil: null },
      { id: 4, controllerName: 'Outlet 4', controllerLocked: false, critical: false, cycleDelay: null, state: true, cycling: false, cyclingUntil: null },
      { id: 5, controllerName: 'Outlet 5', controllerLocked: false, critical: false, cycleDelay: 5, state: false, cycling: false, cyclingUntil: null },
      { id: 6, controllerName: 'Outlet 6', controllerLocked: false, critical: false, cycleDelay: null, state: true, cycling: false, cyclingUntil: null },
      { id: 7, controllerName: 'Outlet 7', controllerLocked: false, critical: false, cycleDelay: null, state: false, cycling: false, cyclingUntil: null },
      { id: 8, controllerName: 'Outlet 8', controllerLocked: false, critical: false, cycleDelay: null, state: false, cycling: false, cyclingUntil: null }
    ];

    this.relaySettings = {
      name: 'EPC7-SIMULATOR',
      model: 'EPCR7',
      version: '1.9.10.0-MOCK',
      online: true,
      sequence_delay: 3,
      min_sequence_delay: 1,
      cycle_delay: 5,
      relatch: 10,
      fuses_enabled: true,
      fuse_relatch: null,
      recovery_mode: 0,
      all_caps: false,
      keypad_enabled: true,
      min_relay_voltage: 8,
      lcd_columns: 16,
      lcd_rows: 2,
      user_lines: ['EPC7 NETRUNNER', 'ALL RAILS NOMINAL'],
      user_message_timeout: null,
      user_message_force_timeout: 0,
      backlight_sequence: '0',
      beep_sequence: '0'
    };

    this.autoPing = {
      enabled: true,
      resume_without_retrial: false,
      handle_failures_immediately: false,
      ping_interval: 30,
      ping_timeout: 150,
      pings_before_enabling: 5,
      post_reboot_delay: 120,
      max_reboot_count: 0,
      max_consecutive_reboot_count: 5,
      items: [
        {
          addresses: ['1.1.1.1', '8.8.8.8'],
          outlets: [0],
          script: '',
          enabled: true,
          pings_before_enabling: 3,
          status: { running: true, failures: 0, reboots: 0 }
        }
      ]
    };

    this.scriptEngine = {
      source: '--[[ EPC7 Mock Lua Script ]]\nfunction watchdog_reset()\n  log.info("Watchdog reset triggered")\n  outlet[5].cycle()\nend\n',
      boot_handler: '',
      boot_handler_legacy: false,
      step_delay: 1,
      step_time_limit: 10,
      traced: false,
      user_functions: ['watchdog_reset', 'staggered_reboot'],
      threads: {},
      variables: { last_run: 'never' },
      snippets: ['default.test_display_modern', 'default.event_demo', 'default.wait_until_demo']
    };

    this.systemConfig = {
      identity: {
        hostname: 'EPCR7-MOCK',
        serial: 'EPCR7MOCK0001',
        hardware_id: 'EPCR7',
        version: '1.9.10.0-MOCK',
        oid: '1.3.6.1.4.1.45770.1.12',
        location: 'Lab Rack A1',
        contact: 'ops@local.lan',
        outlet_label: 'Outlet',
        name_always_visible: false,
        refresh_enabled: true,
        refresh_delay_minutes: 1,
        image_format: 'png'
      },
      time: {
        timezone: 'UTC+7',
        ntp_server_enabled: false,
        ntp_peers: ['pool.ntp.org', 'time.nist.gov']
      },
      logging: {
        syslog_ip_address: '',
        syslog_minimal_severity: 8,
        upgrade_notify_blink: true,
        upgrade_notify_beep: true
      },
      security: {
        allow_restapi: true,
        allow_restapi_nonadmin: false,
        allow_restapi_origins: [],
        allow_plaintext_logins: false,
        allow_modifying_get: true,
        allow_jsonrpc: false,
        allow_jsonrpc_nonadmin: false,
        allow_coapws: false,
        allow_coapws_nonadmin: false,
        allow_coapws_origins: [],
        relax_nonhtml_methods: false,
        relax_nonhtml_content_types: false,
        ssh_enabled: false,
        ssh_port: 22,
        lockout_delay_minutes: 5,
        cookie_timeout: 1800,
        realm: 'DLI EPCR7MOCK0001',
        http_ports: [80],
        https_ports: [443]
      },
      protection: {
        protect_admin: false,
        protect_network: false,
        protect_firmware: false,
        protect_maintenance: true,
        protect_notification: false,
        protect_private_config: false,
        protect_restore: false
      },
      branding: {
        brand_name: 'Ethernet Power Controller',
        brand_company_name: 'Digital Loggers, Inc.',
        custom_brand_name: '',
        custom_brand_company_name: '',
        custom_brand_url: '',
        custom_brand_logo: '',
        custom_brand_logo_width: '',
        custom_brand_logo_height: '',
        custom_support_email: '',
        custom_support_url: '',
        custom_help_url: '',
        custom_update_url: '',
        custom_register_url: ''
      },
      users: [{ name: 'admin', is_admin: true, outlets: [0, 1, 2, 3, 4, 5, 6, 7] }]
    };

    this.network = {
      same_subnet_only: true,
      wired: {
        online: true,
        mac_address: '00:1A:2B:3C:4D:5E',
        protocol: 'dhcp',
        ip_address: '192.168.0.100',
        netmask: '255.255.255.0',
        gateway: '192.168.0.1',
        dns_servers: ['192.168.0.1'],
        metric: 10,
        serve_dns: false
      },
      wireless: {
        enabled: true,
        online: true,
        mac_address: '00:1A:2B:3C:4D:5F',
        mode: 'sta',
        ssid: 'LAB-NET',
        channel: 6,
        encryption: 'psk2',
        protocol: 'dhcp',
        ip_address: '192.168.1.220',
        netmask: '255.255.255.0',
        gateway: '192.168.1.1',
        dns_servers: ['192.168.1.1'],
        metric: 20,
        serve_dns: false,
        wac_enabled: false
      }
    };

    this.integrations = {
      mqtt: {
        enabled: false,
        broker_address: '0.0.0.0',
        broker_port: 1883,
        username: '',
        use_ssl: false,
        topic_root: 'epc7',
        lwt_topic: '',
        lwt_payload: '',
        lwt_qos: 2,
        lwt_retain: false,
        connect_topic: '',
        connect_payload: '',
        disconnect_topic: '',
        disconnect_payload: ''
      },
      snmp: {
        enabled: false,
        engine_id: '8000B2CA037CE1FF032752',
        users: ['powerAdmin', 'powerReader']
      },
      modbus: {
        enabled: false,
        port: 502
      },
      upnp: {
        enabled: false,
        profiles: ['belkin_wemo_socket']
      },
      notification: {
        known_sink_types: ['email', 'webhook', 'snmpv1', 'snmpv2c', 'snmpv3', 'xmpp'],
        sinks: [],
        rulesCount: 1
      }
    };
  }

  async probe() {
    return true;
  }

  async getStatus() {
    const now = Date.now();
    return {
      controllerName: this.relaySettings.name,
      firmware: this.relaySettings.version,
      outlets: this.outlets.map((o) => ({
        id: o.id,
        controllerName: o.controllerName,
        controllerLocked: o.controllerLocked,
        critical: o.critical,
        cycleDelay: o.cycleDelay,
        state: o.state,
        cycling: o.cycling && o.cyclingUntil !== null && o.cyclingUntil > now,
        cyclingUntil: o.cycling ? o.cyclingUntil : null
      }))
    };
  }

  async setOutlet(id, action) {
    const outlet = this.outlets.find((o) => o.id === Number(id));
    if (!outlet) {
      throw new Error(`Invalid outlet ID: ${id}`);
    }

    const existingTimer = this.timers.get(outlet.id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.timers.delete(outlet.id);
    }

    const normalized = String(action).toUpperCase();
    if (normalized === 'ON') {
      outlet.state = true;
      outlet.cycling = false;
      outlet.cyclingUntil = null;
    } else if (normalized === 'OFF') {
      outlet.state = false;
      outlet.cycling = false;
      outlet.cyclingUntil = null;
    } else if (normalized === 'CYCLE') {
      outlet.state = false;
      outlet.cycling = true;
      outlet.cyclingUntil = Date.now() + this.cycleDurationMs;
      const timer = setTimeout(() => {
        outlet.state = true;
        outlet.cycling = false;
        outlet.cyclingUntil = null;
        this.timers.delete(outlet.id);
      }, this.cycleDurationMs);
      timer.unref?.();
      this.timers.set(outlet.id, timer);
    } else {
      throw new Error(`Unsupported outlet action: ${action}`);
    }

    return { ...outlet };
  }

  async updateControllerOutlet(id, patch) {
    const outlet = this.outlets.find((o) => o.id === Number(id));
    if (!outlet) throw new Error(`Invalid outlet ID: ${id}`);
    if (patch.name !== undefined) outlet.controllerName = String(patch.name);
    if (patch.locked !== undefined) outlet.controllerLocked = Boolean(patch.locked);
    if (patch.critical !== undefined) outlet.critical = Boolean(patch.critical);
    if (patch.cycle_delay !== undefined) outlet.cycleDelay = patch.cycle_delay;
    return { ...outlet };
  }

  async setAll(action, skipIds = []) {
    const skipSet = new Set(skipIds.map(Number));
    const normalized = String(action).toUpperCase();
    if (normalized !== 'ON' && normalized !== 'OFF') {
      throw new Error(`Unsupported bulk action: ${action}`);
    }

    const affected = [];
    for (const outlet of this.outlets) {
      if (skipSet.has(outlet.id)) continue;
      await this.setOutlet(outlet.id, normalized);
      affected.push(outlet.id);
    }
    return { affected, skipped: [...skipSet] };
  }

  async runScript(scriptRef) {
    if (!scriptRef || !String(scriptRef).trim()) {
      throw new Error('Script reference is required');
    }
    this.scriptEngine.variables.last_run = String(scriptRef);
    return {
      ok: true,
      scriptRef: String(scriptRef),
      message: `Mock controller executed script "${scriptRef}"`
    };
  }

  async getRelaySettings() {
    return structuredClone(this.relaySettings);
  }

  async updateRelaySettings(patch) {
    Object.assign(this.relaySettings, patch);
    return structuredClone(this.relaySettings);
  }

  async getAutoPing() {
    return structuredClone(this.autoPing);
  }

  async updateAutoPing(patch) {
    const { items, ...rest } = patch;
    Object.assign(this.autoPing, rest);
    return structuredClone(this.autoPing);
  }

  async addAutoPingItem(item) {
    const entry = {
      addresses: Array.isArray(item.addresses) ? item.addresses : [],
      outlets: Array.isArray(item.outlets) ? item.outlets : [],
      script: item.script ?? '',
      enabled: Boolean(item.enabled ?? true),
      pings_before_enabling: Number(item.pings_before_enabling ?? 5),
      status: { running: Boolean(item.enabled ?? true), failures: 0, reboots: 0 }
    };
    this.autoPing.items.push(entry);
    return entry;
  }

  async updateAutoPingItem(index, item) {
    const idx = Number(index);
    if (!this.autoPing.items[idx]) throw new Error('AutoPing item not found');
    this.autoPing.items[idx] = { ...this.autoPing.items[idx], ...item };
    return this.autoPing.items[idx];
  }

  async deleteAutoPingItem(index) {
    const idx = Number(index);
    if (!this.autoPing.items[idx]) throw new Error('AutoPing item not found');
    this.autoPing.items.splice(idx, 1);
    return { ok: true };
  }

  async getScriptEngine() {
    return structuredClone(this.scriptEngine);
  }

  async updateScriptEngine(patch) {
    Object.assign(this.scriptEngine, patch);
    return structuredClone(this.scriptEngine);
  }

  async getScriptSnippet(name) {
    return {
      name,
      source: `-- Mock snippet: ${name}\nfunction demo_${name.replace(/[^a-z0-9]/gi, '_')}()\n  log.info("Running ${name}")\nend\n`
    };
  }

  async stopScriptThread(threadId) {
    delete this.scriptEngine.threads[threadId];
    return { ok: true };
  }

  async getMeters() {
    const activeCount = this.outlets.filter((o) => o.state).length;
    return {
      power_status: true,
      emergency_off_status: null,
      buses: [
        { name: 'Bus A (Outlets 1-4)', power_status: true, power_factor_percent: 96 },
        { name: 'Bus B (Outlets 5-8)', power_status: true, power_factor_percent: 94 }
      ],
      values: {
        'buses.0.voltage': { name: 'Bus A Voltage', value: 120.4, unit: 'V' },
        'buses.0.current': { name: 'Bus A Current', value: Number((0.85 * Math.min(4, activeCount)).toFixed(2)), unit: 'A' },
        'buses.0.total_energy': { name: 'Bus A Energy', value: 42.7, unit: 'kWh' },
        'buses.1.voltage': { name: 'Bus B Voltage', value: 120.2, unit: 'V' },
        'buses.1.current': { name: 'Bus B Current', value: Number((0.62 * Math.max(0, activeCount - 4)).toFixed(2)), unit: 'A' },
        'buses.1.total_energy': { name: 'Bus B Energy', value: 18.3, unit: 'kWh' },
        relay_voltage: { name: 'Relay Rail Voltage', value: 12.05, unit: 'V' },
        voltage_12v: { name: '12V Supply', value: 12.01, unit: 'V' },
        'environment.temperature': { name: 'Internal Temp', value: 31.4, unit: 'C' },
        'sensors.0.relative_humidity': { name: 'Rack Humidity', value: 44.2, unit: '%' }
      }
    };
  }

  async getSystemConfig() {
    return structuredClone(this.systemConfig);
  }

  async updateSystemConfig(patch) {
    const sections = ['identity', 'time', 'logging', 'security', 'branding'];
    for (const [key, val] of Object.entries(patch)) {
      for (const sec of sections) {
        if (key in this.systemConfig[sec]) {
          this.systemConfig[sec][key] = val;
        }
      }
    }
    return structuredClone(this.systemConfig);
  }

  async getNetwork() {
    return structuredClone(this.network);
  }

  async updateNetwork(patch) {
    if (patch.same_subnet_only !== undefined) {
      this.network.same_subnet_only = Boolean(patch.same_subnet_only);
    }
    if (patch.wired) Object.assign(this.network.wired, patch.wired);
    if (patch.wireless) {
      const { key, ...rest } = patch.wireless;
      Object.assign(this.network.wireless, rest);
    }
    return structuredClone(this.network);
  }

  async getIntegrations() {
    return structuredClone(this.integrations);
  }

  async updateIntegration(protocol, patch) {
    if (!this.integrations[protocol]) {
      throw new Error(`Unsupported protocol: ${protocol}`);
    }
    const { password, ...rest } = patch;
    Object.assign(this.integrations[protocol], rest);
    return structuredClone(this.integrations[protocol]);
  }

  cleanup() {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}
