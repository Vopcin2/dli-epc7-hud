import React, { useEffect, useState } from 'react';
import { Lock, Save, Server, Unlock, UploadCloud } from 'lucide-react';
import { api } from '../../api/client.js';
import { ICON_OPTIONS } from '../OutletIcon.jsx';

export function ConfigTab({ statusOutlets = [], onRefresh }) {
  const [outlets, setOutlets] = useState([]);
  const [diagnostics, setDiagnostics] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [syncingId, setSyncingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  async function loadConfig() {
    try {
      const data = await api.getConfig();
      const list = Object.values(data.config.outlets || {})
        .sort((a, b) => a.id - b.id)
        .map((item) => {
          const live = statusOutlets.find((o) => o.id === item.id);
          return {
            ...item,
            critical: live?.critical ?? false,
            cycleDelay: live?.cycleDelay ?? ''
          };
        });
      setOutlets(list);
      setDiagnostics(data.diagnostics || null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  function updateField(id, field, value) {
    setOutlets((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  }

  async function handleSave(outlet) {
    setSavingId(outlet.id);
    setFeedback(null);
    try {
      await api.updateOutletConfig(outlet.id, {
        name: outlet.name,
        icon: outlet.icon,
        tag: outlet.tag,
        wattage: outlet.wattage,
        notes: outlet.notes,
        locked: outlet.locked
      });
      setFeedback({ type: 'info', text: `Saved local HUD config for Outlet ${outlet.id} (${outlet.name}).` });
      await onRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSavingId(null);
    }
  }

  async function handleSyncHardware(outlet) {
    setSyncingId(outlet.id);
    setFeedback(null);
    try {
      await api.syncDeviceOutlet(outlet.id, {
        name: outlet.name,
        locked: Boolean(outlet.locked),
        critical: Boolean(outlet.critical),
        cycle_delay: outlet.cycleDelay === '' ? null : Number(outlet.cycleDelay)
      });
      setFeedback({ type: 'info', text: `Synced Outlet ${outlet.id} name, lock, critical flag, and cycle delay to EPC7 hardware.` });
      await onRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSyncingId(null);
    }
  }

  return (
    <section aria-label="Configuration">
      {diagnostics && (
        <div className="cyber-panel" style={{ marginBottom: '18px' }}>
          <div className="cyber-panel-header">
            <h2 className="cyber-title">
              <Server size={14} style={{ verticalAlign: 'middle', marginRight: '8px' }} />
              CONTROLLER CONNECTION DIAGNOSTICS (READ-ONLY)
            </h2>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <span className="telemetry-pill">
              TARGET HOST: <strong>{diagnostics.host}</strong>
            </span>
            <span className="telemetry-pill">
              CONFIGURED API MODE: <strong>{diagnostics.configuredApiMode.toUpperCase()}</strong>
            </span>
            <span className="telemetry-pill">
              ACTIVE DRIVER: <strong>{diagnostics.activeMode.toUpperCase()}</strong>
            </span>
            <span className="telemetry-pill">
              MOCK MODE: <strong>{diagnostics.mockMode ? 'ENABLED' : 'DISABLED'}</strong>
            </span>
          </div>
          <p style={{ margin: '10px 0 0', color: 'var(--text-muted)', fontSize: '11px' }}>
            Credentials are stored only in server-side .env and are never exposed to the browser.
          </p>
        </div>
      )}

      {feedback && (
        <div className={`cyber-banner ${feedback.type === 'error' ? 'error' : ''}`}>
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="config-grid">
        {outlets.map((outlet) => (
          <div key={outlet.id} className="cyber-panel">
            <div className="cyber-panel-header">
              <h3 className="cyber-title">OUTLET 0{outlet.id}</h3>
              <button
                type="button"
                className={`lock-toggle-btn ${outlet.locked ? 'locked' : ''}`}
                onClick={() => updateField(outlet.id, 'locked', !outlet.locked)}
              >
                {outlet.locked ? <Lock size={11} /> : <Unlock size={11} />}
                LOCK: {outlet.locked ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="cyber-field">
              <label className="cyber-label" htmlFor={`cfg-name-${outlet.id}`}>CUSTOM NAME</label>
              <input
                id={`cfg-name-${outlet.id}`}
                className="cyber-input"
                value={outlet.name}
                onChange={(e) => updateField(outlet.id, 'name', e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor={`cfg-icon-${outlet.id}`}>ICON</label>
                <select
                  id={`cfg-icon-${outlet.id}`}
                  className="cyber-select"
                  value={outlet.icon}
                  onChange={(e) => updateField(outlet.id, 'icon', e.target.value)}
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cyber-field">
                <label className="cyber-label" htmlFor={`cfg-tag-${outlet.id}`}>TAG</label>
                <input
                  id={`cfg-tag-${outlet.id}`}
                  className="cyber-input"
                  value={outlet.tag}
                  onChange={(e) => updateField(outlet.id, 'tag', e.target.value)}
                />
              </div>

              <div className="cyber-field">
                <label className="cyber-label" htmlFor={`cfg-watt-${outlet.id}`}>WATTAGE</label>
                <input
                  id={`cfg-watt-${outlet.id}`}
                  className="cyber-input"
                  value={outlet.wattage}
                  onChange={(e) => updateField(outlet.id, 'wattage', e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="cyber-field">
                <label className="cyber-label" htmlFor={`cfg-cyc-${outlet.id}`}>HW CYCLE DELAY (s)</label>
                <input
                  id={`cfg-cyc-${outlet.id}`}
                  type="number"
                  min="0"
                  className="cyber-input"
                  value={outlet.cycleDelay}
                  placeholder="Default"
                  onChange={(e) => updateField(outlet.id, 'cycleDelay', e.target.value)}
                />
              </div>
              <div className="cyber-field" style={{ justifyContent: 'flex-end' }}>
                <div className="cyber-toggle-row" style={{ marginBottom: 0 }}>
                  <label htmlFor={`cfg-crit-${outlet.id}`}>HW Critical</label>
                  <input
                    id={`cfg-crit-${outlet.id}`}
                    type="checkbox"
                    checked={Boolean(outlet.critical)}
                    onChange={(e) => updateField(outlet.id, 'critical', e.target.checked)}
                  />
                </div>
              </div>
            </div>

            <div className="cyber-field">
              <label className="cyber-label" htmlFor={`cfg-notes-${outlet.id}`}>NOTES</label>
              <input
                id={`cfg-notes-${outlet.id}`}
                className="cyber-input"
                value={outlet.notes}
                onChange={(e) => updateField(outlet.id, 'notes', e.target.value)}
              />
            </div>

            <div className="form-grid-2">
              <button
                type="button"
                className="cyber-btn"
                disabled={savingId === outlet.id}
                onClick={() => handleSave(outlet)}
              >
                <Save size={13} />
                {savingId === outlet.id ? 'SAVING...' : `SAVE OUTLET 0${outlet.id}`}
              </button>
              <button
                type="button"
                className="cyber-btn warning"
                disabled={syncingId === outlet.id}
                onClick={() => handleSyncHardware(outlet)}
              >
                <UploadCloud size={13} />
                {syncingId === outlet.id ? 'SYNCING...' : 'SYNC TO EPC7'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
