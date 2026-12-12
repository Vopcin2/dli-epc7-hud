import { MockDriver } from './mockDriver.js';
import { RestDriver } from './restDriver.js';
import { LegacyDriver } from './legacyDriver.js';

export class DliAdapter {
  constructor({
    host = '192.168.0.100',
    username = 'admin',
    password = '',
    apiMode = 'auto',
    mockMode = true,
    cycleDurationMs = 3000,
    timeoutMs = 5000,
    cooldownMs = 30000,
    statusCacheMs = 1000
  } = {}) {
    this.host = host;
    this.username = username;
    this.password = password;
    this.configuredApiMode = String(apiMode || 'auto').toLowerCase();
    this.mockMode = Boolean(mockMode);
    this.cycleDurationMs = cycleDurationMs;
    this.timeoutMs = timeoutMs;
    this.cooldownMs = cooldownMs;
    this.statusCacheMs = statusCacheMs;

    this.driver = null;
    this.activeMode = this.mockMode ? 'mock' : this.configuredApiMode;
    this.lastLatencyMs = 0;
    this.errorCount = 0;
    this.connected = false;
    this.lastError = null;

    this.cooldownUntil = 0;
    this.cooldownReason = null;
    this.cachedStatus = null;
    this.cachedStatusAt = 0;
    this.inFlightStatus = null;
  }

  clearCooldown() {
    this.cooldownUntil = 0;
    this.cooldownReason = null;
    this.cachedStatus = null;
    this.cachedStatusAt = 0;
  }

  invalidateCache() {
    this.cachedStatus = null;
    this.cachedStatusAt = 0;
  }

  async _resolveDriver() {
    if (this.driver) return this.driver;

    if (this.mockMode) {
      this.driver = new MockDriver({ cycleDurationMs: this.cycleDurationMs });
      this.activeMode = 'mock';
      return this.driver;
    }

    const opts = {
      host: this.host,
      username: this.username,
      password: this.password,
      timeoutMs: this.timeoutMs
    };

    if (this.configuredApiMode === 'rest') {
      this.driver = new RestDriver(opts);
      this.activeMode = 'rest';
      return this.driver;
    }

    if (this.configuredApiMode === 'legacy') {
      this.driver = new LegacyDriver(opts);
      this.activeMode = 'legacy';
      return this.driver;
    }

    // Auto-detect: probe REST first, fall back to Legacy only if REST is absent (e.g. 404/405)
    const rest = new RestDriver(opts);
    try {
      await rest.probe();
      this.driver = rest;
      this.activeMode = 'rest';
      return this.driver;
    } catch (restErr) {
      if (restErr.status === 403 || restErr.isRestEndpoint) {
        throw restErr;
      }
      const legacy = new LegacyDriver(opts);
      try {
        await legacy.probe();
        this.driver = legacy;
        this.activeMode = 'legacy';
        return this.driver;
      } catch (legacyErr) {
        if (restErr.status === 401) {
          const authErr = new Error(
            'Controller authentication failed (REST HTTP 401). Check DLI_USERNAME and DLI_PASSWORD in .env.'
          );
          authErr.status = 401;
          throw authErr;
        }
        throw legacyErr;
      }
    }
  }

  async _timed(fn) {
    const now = Date.now();
    if (now < this.cooldownUntil) {
      const retryAfterMs = this.cooldownUntil - now;
      const err = new Error(
        `Controller cooldown active (${Math.ceil(retryAfterMs / 1000)}s left): ${this.cooldownReason}`
      );
      err.status = 403;
      err.code = 'LOCKOUT_COOLDOWN';
      err.retryAfterMs = retryAfterMs;
      throw err;
    }

    const start = Date.now();
    try {
      const driver = await this._resolveDriver();
      const result = await fn(driver);
      this.lastLatencyMs = Math.max(1, Date.now() - start);
      this.connected = true;
      this.lastError = null;
      this.cooldownUntil = 0;
      this.cooldownReason = null;
      return result;
    } catch (err) {
      this.lastLatencyMs = Math.max(1, Date.now() - start);
      this.errorCount += 1;
      this.connected = false;
      this.lastError = err.message;

      if (err.status === 403 || err.status === 401) {
        this.cooldownUntil = Date.now() + this.cooldownMs;
        this.cooldownReason = err.message;
        err.retryAfterMs = this.cooldownMs;
      } else if (!this.mockMode && this.configuredApiMode === 'auto') {
        this.driver = null;
      }
      throw err;
    }
  }

  async getStatus({ force = false } = {}) {
    if (force) {
      this.invalidateCache();
    }

    if (
      !this.mockMode &&
      !force &&
      this.cachedStatus &&
      Date.now() - this.cachedStatusAt < this.statusCacheMs
    ) {
      return this.cachedStatus;
    }

    if (!this.mockMode && this.inFlightStatus) {
      return this.inFlightStatus;
    }

    const run = (async () => {
      const data = await this._timed((driver) => driver.getStatus());
      const payload = {
        ...data,
        host: this.host,
        activeMode: this.activeMode,
        configuredApiMode: this.configuredApiMode,
        mockMode: this.mockMode,
        latencyMs: this.lastLatencyMs,
        errorCount: this.errorCount,
        connected: this.connected,
        lastError: this.lastError
      };
      this.cachedStatus = payload;
      this.cachedStatusAt = Date.now();
      return payload;
    })();

    if (!this.mockMode) {
      this.inFlightStatus = run;
    }

    try {
      return await run;
    } finally {
      if (this.inFlightStatus === run) {
        this.inFlightStatus = null;
      }
    }
  }

  async setOutlet(id, action) {
    this.invalidateCache();
    return this._timed((driver) => driver.setOutlet(id, action));
  }

  async setAll(action, skipIds = []) {
    this.invalidateCache();
    return this._timed((driver) => driver.setAll(action, skipIds));
  }

  async runScript(scriptRef) {
    return this._timed((driver) => driver.runScript(scriptRef));
  }

  _requireRestCapability(driver, methodName) {
    if (typeof driver[methodName] !== 'function') {
      const err = new Error(`Feature "${methodName}" requires REST API or Mock mode (not supported on Legacy firmware).`);
      err.status = 501;
      throw err;
    }
  }

  async updateControllerOutlet(id, patch) {
    this.invalidateCache();
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateControllerOutlet');
      return driver.updateControllerOutlet(id, patch);
    });
  }

  async getRelaySettings() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getRelaySettings');
      return driver.getRelaySettings();
    });
  }

  async updateRelaySettings(patch) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateRelaySettings');
      return driver.updateRelaySettings(patch);
    });
  }

  async getAutoPing() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getAutoPing');
      return driver.getAutoPing();
    });
  }

  async updateAutoPing(patch) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateAutoPing');
      return driver.updateAutoPing(patch);
    });
  }

  async addAutoPingItem(item) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'addAutoPingItem');
      return driver.addAutoPingItem(item);
    });
  }

  async updateAutoPingItem(index, item) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateAutoPingItem');
      return driver.updateAutoPingItem(index, item);
    });
  }

  async deleteAutoPingItem(index) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'deleteAutoPingItem');
      return driver.deleteAutoPingItem(index);
    });
  }

  async getScriptEngine() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getScriptEngine');
      return driver.getScriptEngine();
    });
  }

  async updateScriptEngine(patch) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateScriptEngine');
      return driver.updateScriptEngine(patch);
    });
  }

  async getScriptSnippet(name) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getScriptSnippet');
      return driver.getScriptSnippet(name);
    });
  }

  async stopScriptThread(threadId) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'stopScriptThread');
      return driver.stopScriptThread(threadId);
    });
  }

  async getMeters() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getMeters');
      return driver.getMeters();
    });
  }

  async getSystemConfig() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getSystemConfig');
      return driver.getSystemConfig();
    });
  }

  async updateSystemConfig(patch) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateSystemConfig');
      return driver.updateSystemConfig(patch);
    });
  }

  async getNetwork() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getNetwork');
      return driver.getNetwork();
    });
  }

  async updateNetwork(patch) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateNetwork');
      return driver.updateNetwork(patch);
    });
  }

  async getIntegrations() {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'getIntegrations');
      return driver.getIntegrations();
    });
  }

  async updateIntegration(protocol, patch) {
    return this._timed((driver) => {
      this._requireRestCapability(driver, 'updateIntegration');
      return driver.updateIntegration(protocol, patch);
    });
  }

  getDiagnostics() {
    return {
      host: this.host,
      configuredApiMode: this.configuredApiMode,
      activeMode: this.activeMode,
      mockMode: this.mockMode,
      latencyMs: this.lastLatencyMs,
      errorCount: this.errorCount,
      connected: this.connected,
      lastError: this.lastError,
      cooldownRemainingMs: Math.max(0, this.cooldownUntil - Date.now())
    };
  }

  cleanup() {
    this.driver?.cleanup?.();
  }
}
