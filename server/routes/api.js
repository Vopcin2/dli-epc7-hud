import express from 'express';

function sleepWithAbort(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new Error('ABORTED'));
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();

    function onAbort() {
      clearTimeout(timer);
      reject(new Error('ABORTED'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class SequenceRunner {
  constructor({ adapter, store, stepDelayScaleMs = 1000 }) {
    this.adapter = adapter;
    this.store = store;
    this.stepDelayScaleMs = stepDelayScaleMs;
    this.abortController = null;
    this.activePromise = null;
    this.state = {
      running: false,
      sequenceId: null,
      sequenceName: null,
      currentStepIndex: -1,
      totalSteps: 0,
      status: 'idle',
      message: '',
      startedAt: null,
      completedAt: null
    };
  }

  getState() {
    return { ...this.state };
  }

  start(sequence) {
    if (this.state.running) {
      throw new Error('Another sequence is already running');
    }
    if (!sequence.steps || sequence.steps.length === 0) {
      throw new Error('Sequence has no steps');
    }

    this.abortController = new AbortController();
    const { signal } = this.abortController;

    this.state = {
      running: true,
      sequenceId: sequence.id,
      sequenceName: sequence.name,
      currentStepIndex: 0,
      totalSteps: sequence.steps.length,
      status: 'running',
      message: `Starting sequence "${sequence.name}"`,
      startedAt: new Date().toISOString(),
      completedAt: null
    };

    this.store.addEvent({
      category: 'sequence',
      level: 'info',
      message: `Sequence "${sequence.name}" started (${sequence.steps.length} steps)`
    });

    this.activePromise = (async () => {
      try {
        for (let i = 0; i < sequence.steps.length; i += 1) {
          if (signal.aborted) {
            throw new Error('ABORTED');
          }
          const step = sequence.steps[i];
          const meta = this.store.getOutletMeta(step.outlet);
          const outletLabel = meta ? `${step.outlet} (${meta.name})` : `Outlet ${step.outlet}`;

          this.state.currentStepIndex = i;
          this.state.message = `Step ${i + 1}/${sequence.steps.length}: ${step.action} -> ${outletLabel}`;

          if (meta?.locked && (step.action === 'OFF' || step.action === 'CYCLE')) {
            this.store.addEvent({
              category: 'sequence',
              level: 'warn',
              message: `Sequence "${sequence.name}" skipped locked ${outletLabel} (${step.action})`
            });
          } else {
            await this.adapter.setOutlet(step.outlet, step.action);
            this.store.addEvent({
              category: 'sequence',
              level: 'info',
              message: `Sequence "${sequence.name}" step ${i + 1}: ${step.action} on ${outletLabel}`
            });
          }

          if (step.delaySeconds > 0 && i < sequence.steps.length - 1) {
            this.state.message = `Step ${i + 1}/${sequence.steps.length} done. Waiting ${step.delaySeconds}s...`;
            await sleepWithAbort(step.delaySeconds * this.stepDelayScaleMs, signal);
          }
        }

        this.state.running = false;
        this.state.status = 'completed';
        this.state.currentStepIndex = sequence.steps.length;
        this.state.message = `Sequence "${sequence.name}" completed`;
        this.state.completedAt = new Date().toISOString();

        this.store.addEvent({
          category: 'sequence',
          level: 'info',
          message: `Sequence "${sequence.name}" completed`
        });
      } catch (err) {
        this.state.running = false;
        this.state.completedAt = new Date().toISOString();
        if (err.message === 'ABORTED' || signal.aborted) {
          this.state.status = 'aborted';
          this.state.message = `Sequence "${sequence.name}" aborted`;
          this.store.addEvent({
            category: 'sequence',
            level: 'warn',
            message: `Sequence "${sequence.name}" aborted by operator`
          });
        } else {
          this.state.status = 'error';
          this.state.message = `Sequence error: ${err.message}`;
          this.store.addEvent({
            category: 'sequence',
            level: 'error',
            message: `Sequence "${sequence.name}" failed: ${err.message}`
          });
        }
      } finally {
        this.abortController = null;
      }
    })();

    return this.getState();
  }

  abort() {
    if (!this.state.running || !this.abortController) {
      return { aborted: false, state: this.getState() };
    }
    this.abortController.abort();
    return { aborted: true, state: this.getState() };
  }
}

export function createApiRouter({ adapter, store, sequenceRunner }) {
  const router = express.Router();

  router.get('/status', async (req, res) => {
    try {
      const retry = req.query.retry === '1';
      if (retry) {
        adapter.clearCooldown();
      }
      const controllerStatus = await adapter.getStatus({ force: retry });
      const config = store.getConfig();
      const mergedOutlets = controllerStatus.outlets.map((outlet) => {
        const meta = config.outlets[String(outlet.id)] || {
          id: outlet.id,
          name: `OUTLET ${outlet.id}`,
          icon: 'zap',
          tag: 'AUX',
          wattage: '',
          notes: '',
          locked: false
        };
        return {
          ...meta,
          controllerName: outlet.controllerName ?? meta.name,
          controllerLocked: Boolean(outlet.controllerLocked),
          critical: Boolean(outlet.critical),
          cycleDelay: outlet.cycleDelay ?? null,
          state: outlet.state,
          cycling: outlet.cycling,
          cyclingUntil: outlet.cyclingUntil
        };
      });

      return res.json({
        controllerName: controllerStatus.controllerName,
        firmware: controllerStatus.firmware,
        host: controllerStatus.host,
        activeMode: controllerStatus.activeMode,
        configuredApiMode: controllerStatus.configuredApiMode,
        mockMode: controllerStatus.mockMode,
        latencyMs: controllerStatus.latencyMs,
        errorCount: controllerStatus.errorCount,
        connected: controllerStatus.connected,
        lastError: controllerStatus.lastError,
        outlets: mergedOutlets,
        sequenceState: sequenceRunner.getState()
      });
    } catch (err) {
      const isLockout = err.status === 403 || err.code === 'LOCKOUT_COOLDOWN';
      return res.status(isLockout ? 403 : 502).json({
        error: isLockout ? 'CONTROLLER_LOCKOUT' : 'CONTROLLER_UNREACHABLE',
        message: err.message,
        retryAfterMs: err.retryAfterMs || 0,
        diagnostics: adapter.getDiagnostics()
      });
    }
  });

  router.post('/outlets/:id/state', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 8) {
      return res.status(400).json({ error: 'INVALID_OUTLET', message: 'Outlet ID must be 1 through 8.' });
    }

    const action = String(req.body?.action || '').toUpperCase();
    const forceUnlock = Boolean(req.body?.forceUnlock);
    if (!['ON', 'OFF', 'CYCLE'].includes(action)) {
      return res.status(400).json({ error: 'INVALID_ACTION', message: 'Action must be ON, OFF, or CYCLE.' });
    }

    const meta = store.getOutletMeta(id);
    if (meta?.locked && (action === 'OFF' || action === 'CYCLE') && !forceUnlock) {
      store.addEvent({
        category: 'power',
        level: 'warn',
        message: `Blocked ${action} on locked Outlet ${id} (${meta.name})`
      });
      return res.status(423).json({
        error: 'OUTLET_LOCKED',
        message: `Outlet ${id} (${meta.name}) is safety-locked.`
      });
    }

    try {
      const result = await adapter.setOutlet(id, action);
      store.addEvent({
        category: 'power',
        level: 'info',
        message: `Outlet ${id} (${meta?.name || `Outlet ${id}`}) set to ${action}`
      });
      return res.json({ ok: true, id, action, result });
    } catch (err) {
      store.addEvent({
        category: 'power',
        level: 'error',
        message: `Failed to set Outlet ${id} to ${action}: ${err.message}`
      });
      return res.status(502).json({ error: 'CONTROLLER_ERROR', message: err.message });
    }
  });

  router.post('/outlets/all', async (req, res) => {
    const action = String(req.body?.action || '').toUpperCase();
    const includeLocked = Boolean(req.body?.includeLocked);
    if (action !== 'ON' && action !== 'OFF') {
      return res.status(400).json({ error: 'INVALID_ACTION', message: 'Bulk action must be ON or OFF.' });
    }

    const config = store.getConfig();
    const skipIds = [];
    if (!includeLocked) {
      for (let i = 1; i <= 8; i += 1) {
        if (config.outlets[String(i)]?.locked) {
          skipIds.push(i);
        }
      }
    }

    try {
      const result = await adapter.setAll(action, skipIds);
      store.addEvent({
        category: 'power',
        level: action === 'OFF' ? 'warn' : 'info',
        message: `Bulk ALL ${action} executed (affected: ${result.affected.length}, skipped locked: ${result.skipped.length})`
      });
      return res.json({ ok: true, action, ...result });
    } catch (err) {
      store.addEvent({
        category: 'power',
        level: 'error',
        message: `Bulk ALL ${action} failed: ${err.message}`
      });
      return res.status(502).json({ error: 'CONTROLLER_ERROR', message: err.message });
    }
  });

  router.get('/sequences', (req, res) => {
    return res.json({
      sequences: store.getSequences(),
      runner: sequenceRunner.getState()
    });
  });

  router.post('/sequences', (req, res) => {
    const { name, description, steps, id } = req.body || {};
    if (!name || !Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({
        error: 'INVALID_SEQUENCE',
        message: 'Sequence requires a name and at least one step.'
      });
    }
    const saved = store.saveSequence({ id, name, description, steps });
    store.addEvent({
      category: 'sequence',
      level: 'info',
      message: `Saved sequence "${saved.name}" (${saved.steps.length} steps)`
    });
    return res.status(201).json({ sequence: saved });
  });

  router.delete('/sequences/:id', (req, res) => {
    const deleted = store.deleteSequence(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'Sequence not found.' });
    }
    store.addEvent({
      category: 'sequence',
      level: 'info',
      message: `Deleted sequence ${req.params.id}`
    });
    return res.json({ ok: true });
  });

  router.post('/sequences/abort', (req, res) => {
    const result = sequenceRunner.abort();
    return res.json(result);
  });

  router.post('/sequences/:id/run', (req, res) => {
    const seq = store.getSequences().find((s) => s.id === req.params.id);
    if (!seq) {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'Sequence not found.' });
    }
    try {
      const runnerState = sequenceRunner.start(seq);
      return res.status(202).json({ ok: true, runner: runnerState });
    } catch (err) {
      return res.status(409).json({ error: 'SEQUENCE_CONFLICT', message: err.message });
    }
  });

  router.get('/scripts', (req, res) => {
    return res.json({ scripts: store.getScripts() });
  });

  router.post('/scripts', (req, res) => {
    const { id, label, scriptRef, description } = req.body || {};
    if (!label || !scriptRef) {
      return res.status(400).json({
        error: 'INVALID_SCRIPT',
        message: 'Script requires a label and script reference.'
      });
    }
    const saved = store.saveScript({ id, label, scriptRef, description });
    store.addEvent({
      category: 'script',
      level: 'info',
      message: `Saved script slot "${saved.label}" (${saved.scriptRef})`
    });
    return res.status(201).json({ script: saved });
  });

  router.delete('/scripts/:id', (req, res) => {
    const deleted = store.deleteScript(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'Script slot not found.' });
    }
    store.addEvent({
      category: 'script',
      level: 'info',
      message: `Removed script slot ${req.params.id}`
    });
    return res.json({ ok: true });
  });

  router.post('/scripts/:id/run', async (req, res) => {
    const script = store.getScripts().find((s) => s.id === req.params.id);
    if (!script) {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'Script slot not found.' });
    }
    try {
      const result = await adapter.runScript(script.scriptRef);
      store.addEvent({
        category: 'script',
        level: 'info',
        message: `Triggered script "${script.label}" (${script.scriptRef})`
      });
      return res.json({ ok: true, script, result });
    } catch (err) {
      store.addEvent({
        category: 'script',
        level: 'error',
        message: `Script "${script.label}" failed: ${err.message}`
      });
      return res.status(502).json({ error: 'SCRIPT_ERROR', message: err.message });
    }
  });

  router.get('/events', (req, res) => {
    const category = req.query.category ? String(req.query.category) : 'all';
    return res.json({ events: store.getEvents(category) });
  });

  router.delete('/events', (req, res) => {
    store.clearEvents();
    return res.json({ ok: true });
  });

  router.get('/config', (req, res) => {
    return res.json({
      config: store.getConfig(),
      diagnostics: adapter.getDiagnostics()
    });
  });

  router.put('/config/outlets/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 8) {
      return res.status(400).json({ error: 'INVALID_OUTLET', message: 'Outlet ID must be 1 through 8.' });
    }
    const updated = store.updateOutletMeta(id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'Outlet metadata not found.' });
    }
    store.addEvent({
      category: 'system',
      level: 'info',
      message: `Updated Outlet ${id} config (${updated.name}, lock=${updated.locked ? 'ON' : 'OFF'})`
    });
    return res.json({ outlet: updated });
  });

  // --- Full EPC7 Webserver Device Routes ---

  function handleDeviceError(res, err) {
    const status = err.status === 403 || err.code === 'LOCKOUT_COOLDOWN'
      ? 403
      : err.status === 501
        ? 501
        : 502;
    return res.status(status).json({
      error: status === 403 ? 'CONTROLLER_LOCKOUT' : 'DEVICE_ERROR',
      message: err.message
    });
  }

  router.put('/device/outlets/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 8) {
      return res.status(400).json({ error: 'INVALID_OUTLET', message: 'Outlet ID must be 1 through 8.' });
    }
    try {
      const result = await adapter.updateControllerOutlet(id, req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: `Synced Outlet ${id} hardware settings to EPC7`
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/relay', async (req, res) => {
    try {
      return res.json({ relay: await adapter.getRelaySettings() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/relay', async (req, res) => {
    try {
      const result = await adapter.updateRelaySettings(req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: 'Updated EPC7 relay, LCD, and hardware preferences'
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/autoping', async (req, res) => {
    try {
      return res.json({ autoping: await adapter.getAutoPing() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/autoping', async (req, res) => {
    try {
      const result = await adapter.updateAutoPing(req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: 'Updated EPC7 AutoPing global settings'
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.post('/device/autoping/items', async (req, res) => {
    try {
      const item = await adapter.addAutoPingItem(req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: 'Added EPC7 AutoPing target item'
      });
      return res.status(201).json({ ok: true, item });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/autoping/items/:idx', async (req, res) => {
    try {
      const item = await adapter.updateAutoPingItem(Number(req.params.idx), req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: `Updated EPC7 AutoPing target #${req.params.idx}`
      });
      return res.json({ ok: true, item });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.delete('/device/autoping/items/:idx', async (req, res) => {
    try {
      await adapter.deleteAutoPingItem(Number(req.params.idx));
      store.addEvent({
        category: 'system',
        level: 'warn',
        message: `Deleted EPC7 AutoPing target #${req.params.idx}`
      });
      return res.json({ ok: true });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/script-engine', async (req, res) => {
    try {
      return res.json({ engine: await adapter.getScriptEngine() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/script-engine', async (req, res) => {
    try {
      const result = await adapter.updateScriptEngine(req.body || {});
      store.addEvent({
        category: 'script',
        level: 'info',
        message: 'Updated EPC7 Lua script engine source or preferences'
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/script-engine/snippets/:name', async (req, res) => {
    try {
      const snippet = await adapter.getScriptSnippet(req.params.name);
      return res.json({ snippet });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.post('/device/script-engine/run', async (req, res) => {
    const fnName = String(req.body?.user_function || '').trim();
    if (!fnName) {
      return res.status(400).json({ error: 'INVALID_SCRIPT', message: 'Lua function name is required.' });
    }
    try {
      const result = await adapter.runScript(fnName);
      store.addEvent({
        category: 'script',
        level: 'info',
        message: `Started Lua function "${fnName}" on EPC7`
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.delete('/device/script-engine/threads/:id', async (req, res) => {
    try {
      await adapter.stopScriptThread(req.params.id);
      store.addEvent({
        category: 'script',
        level: 'warn',
        message: `Stopped Lua thread ${req.params.id}`
      });
      return res.json({ ok: true });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/meters', async (req, res) => {
    try {
      return res.json({ meters: await adapter.getMeters() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/system', async (req, res) => {
    try {
      return res.json({ system: await adapter.getSystemConfig() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/system', async (req, res) => {
    try {
      const result = await adapter.updateSystemConfig(req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: 'Updated EPC7 system, security, or branding settings'
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/network', async (req, res) => {
    try {
      return res.json({ network: await adapter.getNetwork() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/network', async (req, res) => {
    try {
      const result = await adapter.updateNetwork(req.body || {});
      store.addEvent({
        category: 'system',
        level: 'warn',
        message: 'Updated EPC7 network configuration'
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.get('/device/integrations', async (req, res) => {
    try {
      return res.json({ integrations: await adapter.getIntegrations() });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  router.put('/device/integrations/:protocol', async (req, res) => {
    try {
      const protocol = String(req.params.protocol).toLowerCase();
      const result = await adapter.updateIntegration(protocol, req.body || {});
      store.addEvent({
        category: 'system',
        level: 'info',
        message: `Updated EPC7 ${protocol.toUpperCase()} settings`
      });
      return res.json({ ok: true, result });
    } catch (err) {
      return handleDeviceError(res, err);
    }
  });

  return router;
}
