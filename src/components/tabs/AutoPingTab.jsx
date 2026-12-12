import React, { useEffect, useState } from 'react';
import { Plus, Radio, RefreshCw, Save, Trash2 } from 'lucide-react';
import { api } from '../../api/client.js';

export function AutoPingTab({ outlets = [] }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [newAddresses, setNewAddresses] = useState('');
  const [newOutlet, setNewOutlet] = useState(1);
  const [newScript, setNewScript] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await api.getDeviceAutoPing();
      setData(res.autoping);
      setFeedback(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function saveGlobal(e) {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateDeviceAutoPing({
        enabled: Boolean(data.enabled),
        resume_without_retrial: Boolean(data.resume_without_retrial),
        handle_failures_immediately: Boolean(data.handle_failures_immediately),
        ping_interval: Number(data.ping_interval),
        ping_timeout: Number(data.ping_timeout),
        pings_before_enabling: Number(data.pings_before_enabling),
        post_reboot_delay: Number(data.post_reboot_delay),
        max_reboot_count: Number(data.max_reboot_count),
        max_consecutive_reboot_count: Number(data.max_consecutive_reboot_count)
      });
      setFeedback({ type: 'info', text: 'Saved AutoPing global preferences to EPC7.' });
      await load();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddItem(e) {
    e.preventDefault();
    const addresses = newAddresses
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (addresses.length === 0) {
      setFeedback({ type: 'error', text: 'Enter at least one IP address or hostname.' });
      return;
    }
    setFeedback(null);
    try {
      await api.addAutoPingItem({
        addresses,
        outlets: [Number(newOutlet) - 1],
        script: newScript.trim(),
        enabled: Boolean(newEnabled),
        pings_before_enabling: Number(data?.pings_before_enabling ?? 5)
      });
      setNewAddresses('');
      setNewScript('');
      setFeedback({ type: 'info', text: 'Added AutoPing target.' });
      await load();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleToggleItem(idx, item) {
    try {
      await api.updateAutoPingItem(idx, { ...item, enabled: !item.enabled });
      await load();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleDeleteItem(idx) {
    try {
      await api.deleteAutoPingItem(idx);
      setFeedback({ type: 'info', text: `Deleted AutoPing target #${idx + 1}.` });
      await load();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  if (loading && !data) {
    return <div className="cyber-panel">Loading EPC7 AutoPing settings...</div>;
  }

  return (
    <section aria-label="AutoPing Watchdog">
      {feedback && (
        <div className={`cyber-banner ${feedback.type === 'error' ? 'error' : ''}`}>
          <span>{feedback.text}</span>
        </div>
      )}

      {data && (
        <div className="split-layout">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">
                <Radio size={14} style={{ verticalAlign: 'middle', marginRight: '8px' }} />
                AUTOPING GLOBAL ENGINE
              </h2>
              <button type="button" className="cyber-btn secondary" onClick={load}>
                <RefreshCw size={12} />
                REFRESH
              </button>
            </div>

            <form onSubmit={saveGlobal}>
              <div className="cyber-toggle-row">
                <label htmlFor="ap-enabled">Enable AutoPing Watchdog</label>
                <input
                  id="ap-enabled"
                  type="checkbox"
                  checked={Boolean(data.enabled)}
                  onChange={(e) => setData((d) => ({ ...d, enabled: e.target.checked }))}
                />
              </div>

              <div className="cyber-toggle-row">
                <label htmlFor="ap-resume">Resume Without Retrial</label>
                <input
                  id="ap-resume"
                  type="checkbox"
                  checked={Boolean(data.resume_without_retrial)}
                  onChange={(e) => setData((d) => ({ ...d, resume_without_retrial: e.target.checked }))}
                />
              </div>

              <div className="cyber-toggle-row">
                <label htmlFor="ap-immediate">Handle Failures Immediately</label>
                <input
                  id="ap-immediate"
                  type="checkbox"
                  checked={Boolean(data.handle_failures_immediately)}
                  onChange={(e) => setData((d) => ({ ...d, handle_failures_immediately: e.target.checked }))}
                />
              </div>

              <div className="form-grid-2" style={{ marginTop: '12px' }}>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-interval">PING INTERVAL (s)</label>
                  <input
                    id="ap-interval"
                    type="number"
                    className="cyber-input"
                    value={data.ping_interval}
                    onChange={(e) => setData((d) => ({ ...d, ping_interval: e.target.value }))}
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-timeout">PING TIMEOUT (s)</label>
                  <input
                    id="ap-timeout"
                    type="number"
                    className="cyber-input"
                    value={data.ping_timeout}
                    onChange={(e) => setData((d) => ({ ...d, ping_timeout: e.target.value }))}
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-pbe">PINGS BEFORE ENABLING</label>
                  <input
                    id="ap-pbe"
                    type="number"
                    className="cyber-input"
                    value={data.pings_before_enabling}
                    onChange={(e) => setData((d) => ({ ...d, pings_before_enabling: e.target.value }))}
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-delay">POST-REBOOT DELAY (s)</label>
                  <input
                    id="ap-delay"
                    type="number"
                    className="cyber-input"
                    value={data.post_reboot_delay}
                    onChange={(e) => setData((d) => ({ ...d, post_reboot_delay: e.target.value }))}
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-max">MAX REBOOT COUNT (0=INF)</label>
                  <input
                    id="ap-max"
                    type="number"
                    className="cyber-input"
                    value={data.max_reboot_count}
                    onChange={(e) => setData((d) => ({ ...d, max_reboot_count: e.target.value }))}
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-maxc">MAX CONSECUTIVE REBOOTS</label>
                  <input
                    id="ap-maxc"
                    type="number"
                    className="cyber-input"
                    value={data.max_consecutive_reboot_count}
                    onChange={(e) => setData((d) => ({ ...d, max_consecutive_reboot_count: e.target.value }))}
                  />
                </div>
              </div>

              <button type="submit" className="cyber-btn" disabled={saving} style={{ width: '100%' }}>
                <Save size={14} />
                {saving ? 'SAVING...' : 'SAVE AUTOPING SETTINGS'}
              </button>
            </form>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">MONITORED TARGETS ({data.items?.length || 0})</h2>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {(data.items || []).map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--bg-input)',
                      border: '1px solid rgba(0, 240, 255, 0.18)',
                      padding: '10px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      flexWrap: 'wrap'
                    }}
                  >
                    <div>
                      <strong>{(item.addresses || []).join(', ')}</strong>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        Outlets:{' '}
                        {(item.outlets || []).map((o) => `P${Number(o) + 1}`).join(', ') || 'None'}
                        {item.script ? ` | Script: ${item.script}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className={`cyber-btn ${item.enabled ? '' : 'secondary'}`}
                        onClick={() => handleToggleItem(idx, item)}
                      >
                        {item.enabled ? 'ENABLED' : 'PAUSED'}
                      </button>
                      <button
                        type="button"
                        className="cyber-btn danger"
                        onClick={() => handleDeleteItem(idx)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
                {(data.items || []).length === 0 && (
                  <p style={{ color: 'var(--text-muted)' }}>No AutoPing targets configured.</p>
                )}
              </div>
            </div>

            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">ADD AUTOPING TARGET</h2>
              </div>
              <form onSubmit={handleAddItem}>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="ap-new-addr">TARGET IP(S) OR HOSTNAME(S)</label>
                  <input
                    id="ap-new-addr"
                    className="cyber-input"
                    value={newAddresses}
                    onChange={(e) => setNewAddresses(e.target.value)}
                    placeholder="e.g. 1.1.1.1, 8.8.8.8"
                  />
                </div>
                <div className="form-grid-2">
                  <div className="cyber-field">
                    <label className="cyber-label" htmlFor="ap-new-outlet">OUTLET TO CYCLE</label>
                    <select
                      id="ap-new-outlet"
                      className="cyber-select"
                      value={newOutlet}
                      onChange={(e) => setNewOutlet(e.target.value)}
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => {
                        const meta = outlets.find((o) => o.id === id);
                        return (
                          <option key={id} value={id}>
                            P{id} {meta ? meta.name : `Outlet ${id}`}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="cyber-field">
                    <label className="cyber-label" htmlFor="ap-new-script">OPTIONAL LUA SCRIPT</label>
                    <input
                      id="ap-new-script"
                      className="cyber-input"
                      value={newScript}
                      onChange={(e) => setNewScript(e.target.value)}
                      placeholder="Optional function name"
                    />
                  </div>
                </div>
                <div className="cyber-toggle-row">
                  <label htmlFor="ap-new-en">Start Enabled</label>
                  <input
                    id="ap-new-en"
                    type="checkbox"
                    checked={newEnabled}
                    onChange={(e) => setNewEnabled(e.target.checked)}
                  />
                </div>
                <button type="submit" className="cyber-btn" style={{ width: '100%' }}>
                  <Plus size={14} />
                  ADD TARGET
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
