import React, { useEffect, useState } from 'react';
import { Code2, OctagonX, Play, Plus, RefreshCw, Save, TerminalSquare, Trash2 } from 'lucide-react';
import { api } from '../../api/client.js';
import { HoldButton } from '../HoldButton.jsx';

export function ScriptsTab() {
  const [subTab, setSubTab] = useState('engine');
  const [scripts, setScripts] = useState([]);
  const [engine, setEngine] = useState(null);
  const [selectedSnippet, setSelectedSnippet] = useState('');
  const [label, setLabel] = useState('');
  const [scriptRef, setScriptRef] = useState('');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [savingEngine, setSavingEngine] = useState(false);

  async function loadAll() {
    try {
      const [slotsRes, engRes] = await Promise.all([
        api.getScripts(),
        api.getDeviceScriptEngine().catch(() => ({ engine: null }))
      ]);
      setScripts(slotsRes.scripts || []);
      setEngine(engRes.engine || null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleSaveEngine(e) {
    e.preventDefault();
    if (!engine) return;
    setSavingEngine(true);
    setFeedback(null);
    try {
      await api.updateDeviceScriptEngine({
        source: engine.source,
        boot_handler: engine.boot_handler,
        boot_handler_legacy: Boolean(engine.boot_handler_legacy),
        step_delay: Number(engine.step_delay),
        step_time_limit: Number(engine.step_time_limit),
        traced: Boolean(engine.traced)
      });
      setFeedback({ type: 'info', text: 'Saved Lua script source and engine settings to EPC7.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingEngine(false);
    }
  }

  async function handleLoadSnippet() {
    if (!selectedSnippet) return;
    setFeedback(null);
    try {
      const res = await api.getDeviceScriptSnippet(selectedSnippet);
      setEngine((prev) =>
        prev
          ? { ...prev, source: `${prev.source}\n\n-- Loaded snippet: ${selectedSnippet}\n${res.snippet.source}` }
          : prev
      );
      setFeedback({ type: 'info', text: `Appended snippet "${selectedSnippet}" into editor.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleRunLuaFn(fnName) {
    setFeedback(null);
    try {
      const res = await api.runDeviceLuaFunction(fnName);
      setFeedback({ type: 'info', text: res.result?.message || `Started Lua function "${fnName}".` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleStopThread(tid) {
    setFeedback(null);
    try {
      await api.stopDeviceScriptThread(tid);
      setFeedback({ type: 'info', text: `Stopped thread ${tid}.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleAddSlot(e) {
    e.preventDefault();
    if (!label.trim() || !scriptRef.trim()) {
      setFeedback({ type: 'error', text: 'Script label and reference are required.' });
      return;
    }
    setFeedback(null);
    try {
      await api.saveScript({
        label: label.trim(),
        scriptRef: scriptRef.trim(),
        description: description.trim()
      });
      setLabel('');
      setScriptRef('');
      setDescription('');
      setFeedback({ type: 'info', text: 'Script slot added.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleDeleteSlot(id) {
    try {
      await api.deleteScript(id);
      setFeedback({ type: 'info', text: 'Script slot removed.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleRunSlot(script) {
    setRunningId(script.id);
    setFeedback(null);
    try {
      const res = await api.runScript(script.id);
      setFeedback({
        type: 'info',
        text: res.result?.message || `Executed script "${script.label}".`
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setRunningId(null);
    }
  }

  const threadEntries = engine?.threads ? Object.entries(engine.threads) : [];

  return (
    <section aria-label="Lua and Controller Scripts">
      <div className="subtab-bar">
        <button
          type="button"
          className={`cyber-btn ${subTab === 'engine' ? '' : 'secondary'}`}
          onClick={() => setSubTab('engine')}
        >
          <Code2 size={13} />
          LUA ENGINE &amp; THREADS
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'slots' ? '' : 'secondary'}`}
          onClick={() => setSubTab('slots')}
        >
          <TerminalSquare size={13} />
          QUICK-RUN SLOTS ({scripts.length})
        </button>
        <button type="button" className="cyber-btn secondary" onClick={loadAll}>
          <RefreshCw size={13} />
          REFRESH
        </button>
      </div>

      {feedback && (
        <div className={`cyber-banner ${feedback.type === 'error' ? 'error' : ''}`}>
          <span>{feedback.text}</span>
        </div>
      )}

      {subTab === 'engine' && engine && (
        <div className="split-layout">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">EPC7 LUA SOURCE EDITOR</h2>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <select
                  className="cyber-select"
                  style={{ width: 'auto', padding: '5px 8px', fontSize: '11px' }}
                  value={selectedSnippet}
                  onChange={(e) => setSelectedSnippet(e.target.value)}
                  aria-label="Select factory Lua snippet"
                >
                  <option value="">Load factory snippet...</option>
                  {(engine.snippets || []).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="cyber-btn secondary"
                  disabled={!selectedSnippet}
                  onClick={handleLoadSnippet}
                >
                  INSERT
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveEngine}>
              <div className="cyber-field">
                <textarea
                  className="lua-editor"
                  value={engine.source}
                  onChange={(e) => setEngine((prev) => ({ ...prev, source: e.target.value }))}
                  spellCheck={false}
                  aria-label="Lua source code"
                />
              </div>

              <div className="form-grid-2">
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="lua-boot">BOOT HANDLER FUNCTION</label>
                  <input
                    id="lua-boot"
                    className="cyber-input"
                    value={engine.boot_handler}
                    onChange={(e) => setEngine((prev) => ({ ...prev, boot_handler: e.target.value }))}
                    placeholder="Optional startup function"
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="lua-step-delay">STEP DELAY (s)</label>
                  <input
                    id="lua-step-delay"
                    type="number"
                    className="cyber-input"
                    value={engine.step_delay}
                    onChange={(e) => setEngine((prev) => ({ ...prev, step_delay: e.target.value }))}
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="lua-step-limit">STEP TIME LIMIT (s)</label>
                  <input
                    id="lua-step-limit"
                    type="number"
                    className="cyber-input"
                    value={engine.step_time_limit}
                    onChange={(e) => setEngine((prev) => ({ ...prev, step_time_limit: e.target.value }))}
                  />
                </div>
                <div className="cyber-field" style={{ justifyContent: 'flex-end' }}>
                  <div className="cyber-toggle-row" style={{ marginBottom: 0 }}>
                    <label htmlFor="lua-traced">Trace Execution</label>
                    <input
                      id="lua-traced"
                      type="checkbox"
                      checked={Boolean(engine.traced)}
                      onChange={(e) => setEngine((prev) => ({ ...prev, traced: e.target.checked }))}
                    />
                  </div>
                </div>
              </div>

              <button type="submit" className="cyber-btn" disabled={savingEngine} style={{ width: '100%' }}>
                <Save size={14} />
                {savingEngine ? 'SAVING TO EPC7...' : 'SAVE LUA SOURCE & PREFERENCES'}
              </button>
            </form>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">USER FUNCTIONS ({engine.user_functions?.length || 0})</h2>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(engine.user_functions || []).map((fn) => (
                  <div
                    key={fn}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      background: 'var(--bg-input)',
                      border: '1px solid rgba(0, 240, 255, 0.18)'
                    }}
                  >
                    <strong>{fn}()</strong>
                    <HoldButton className="cyber-btn warning" onConfirm={() => handleRunLuaFn(fn)}>
                      <Play size={12} />
                      HOLD: START
                    </HoldButton>
                  </div>
                ))}
                {(engine.user_functions || []).length === 0 && (
                  <p style={{ color: 'var(--text-muted)' }}>No Lua user functions defined on controller.</p>
                )}
              </div>
            </div>

            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">ACTIVE THREADS ({threadEntries.length})</h2>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {threadEntries.map(([tid, info]) => (
                  <div
                    key={tid}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      background: 'var(--bg-input)',
                      border: '1px solid rgba(255, 184, 0, 0.3)'
                    }}
                  >
                    <div>
                      <strong>Thread #{tid}</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {typeof info === 'object' ? JSON.stringify(info) : String(info)}
                      </div>
                    </div>
                    <button type="button" className="cyber-btn danger" onClick={() => handleStopThread(tid)}>
                      <OctagonX size={12} />
                      KILL
                    </button>
                  </div>
                ))}
                {threadEntries.length === 0 && (
                  <p style={{ color: 'var(--text-muted)' }}>No active Lua threads.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'slots' && (
        <div className="split-layout">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">QUICK-RUN SCRIPT SLOTS</h2>
              <span className="meta-chip">{scripts.length} SLOTS</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {scripts.map((script) => (
                <div
                  key={script.id}
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid rgba(0, 240, 255, 0.18)',
                    padding: '12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <TerminalSquare size={15} color="var(--cyan)" />
                      <strong>{script.label}</strong>
                      <span className="meta-chip">REF: {script.scriptRef}</span>
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '11px', marginTop: '4px' }}>
                      {script.description || 'No description'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <HoldButton
                      className="cyber-btn warning"
                      disabled={runningId === script.id}
                      onConfirm={() => handleRunSlot(script)}
                      title="Hold to execute controller script"
                    >
                      <Play size={12} />
                      {runningId === script.id ? 'RUNNING...' : 'HOLD: RUN SCRIPT'}
                    </HoldButton>

                    <button
                      type="button"
                      className="cyber-btn danger"
                      onClick={() => handleDeleteSlot(script.id)}
                      title="Delete script slot"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
              {scripts.length === 0 && (
                <p style={{ color: 'var(--text-muted)' }}>No script slots configured.</p>
              )}
            </div>
          </div>

          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">ADD SCRIPT SLOT</h2>
            </div>

            <form onSubmit={handleAddSlot}>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="script-label">LABEL</label>
                <input
                  id="script-label"
                  className="cyber-input"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. MODEM WATCHDOG"
                />
              </div>

              <div className="cyber-field">
                <label className="cyber-label" htmlFor="script-ref">SCRIPT NAME OR LINE NUMBER</label>
                <input
                  id="script-ref"
                  className="cyber-input"
                  value={scriptRef}
                  onChange={(e) => setScriptRef(e.target.value)}
                  placeholder="e.g. 100 or reset_modem"
                />
              </div>

              <div className="cyber-field">
                <label className="cyber-label" htmlFor="script-desc">DESCRIPTION</label>
                <input
                  id="script-desc"
                  className="cyber-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What this Digital Loggers script does"
                />
              </div>

              <button type="submit" className="cyber-btn" style={{ width: '100%' }}>
                <Plus size={14} />
                ADD SCRIPT SLOT
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
