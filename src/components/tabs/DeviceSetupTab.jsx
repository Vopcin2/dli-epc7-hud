import React, { useEffect, useState } from 'react';
import { Monitor, Palette, RefreshCw, Save, Shield, Sliders } from 'lucide-react';
import { api } from '../../api/client.js';

export function DeviceSetupTab({ onRefresh }) {
  const [subTab, setSubTab] = useState('relay');
  const [relay, setRelay] = useState(null);
  const [sys, setSys] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function loadAll() {
    try {
      const [rRes, sRes] = await Promise.all([api.getDeviceRelay(), api.getDeviceSystem()]);
      setRelay(rRes.relay);
      setSys(sRes.system);
      setFeedback(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveRelay(e) {
    e.preventDefault();
    if (!relay) return;
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateDeviceRelay({
        name: relay.name,
        sequence_delay: Number(relay.sequence_delay),
        cycle_delay: Number(relay.cycle_delay),
        relatch: Number(relay.relatch),
        fuses_enabled: Boolean(relay.fuses_enabled),
        recovery_mode: Number(relay.recovery_mode),
        all_caps: Boolean(relay.all_caps),
        keypad_enabled: Boolean(relay.keypad_enabled),
        backlight_sequence: relay.backlight_sequence,
        beep_sequence: relay.beep_sequence,
        user_message_timeout:
          relay.user_message_timeout === '' || relay.user_message_timeout === null
            ? null
            : Number(relay.user_message_timeout),
        user_message_force_timeout: Number(relay.user_message_force_timeout || 0),
        user_lines: [relay.user_lines?.[0] || '', relay.user_lines?.[1] || '']
      });
      setFeedback({ type: 'info', text: 'Saved Relay, LCD, and hardware preferences to EPC7.' });
      await loadAll();
      onRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function saveSystemPatch(patch, label) {
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateDeviceSystem(patch);
      setFeedback({ type: 'info', text: `Saved ${label} to EPC7.` });
      await loadAll();
      onRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function updateSysSection(section, key, val) {
    setSys((prev) => ({
      ...prev,
      [section]: { ...prev[section], [key]: val }
    }));
  }

  return (
    <section aria-label="Device Setup and Preferences">
      <div className="subtab-bar">
        <button
          type="button"
          className={`cyber-btn ${subTab === 'relay' ? '' : 'secondary'}`}
          onClick={() => setSubTab('relay')}
        >
          <Monitor size={13} />
          RELAY &amp; 2x16 LCD
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'system' ? '' : 'secondary'}`}
          onClick={() => setSubTab('system')}
        >
          <Sliders size={13} />
          SYSTEM, TIME &amp; SYSLOG
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'security' ? '' : 'secondary'}`}
          onClick={() => setSubTab('security')}
        >
          <Shield size={13} />
          SECURITY, APIS &amp; SSH
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'branding' ? '' : 'secondary'}`}
          onClick={() => setSubTab('branding')}
        >
          <Palette size={13} />
          BRANDING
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

      {subTab === 'relay' && relay && (
        <form onSubmit={saveRelay} className="split-layout">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">RELAY HARDWARE &amp; TIMING</h2>
              <span className="meta-chip">{relay.model} v{relay.version}</span>
            </div>

            <div className="cyber-field">
              <label className="cyber-label" htmlFor="r-name">CONTROLLER NAME</label>
              <input
                id="r-name"
                className="cyber-input"
                value={relay.name || ''}
                onChange={(e) => setRelay((r) => ({ ...r, name: e.target.value }))}
              />
            </div>

            <div className="form-grid-2">
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="r-seq">SEQUENCE DELAY (s)</label>
                <input
                  id="r-seq"
                  type="number"
                  min={relay.min_sequence_delay ?? 1}
                  className="cyber-input"
                  value={relay.sequence_delay}
                  onChange={(e) => setRelay((r) => ({ ...r, sequence_delay: e.target.value }))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="r-cyc">DEFAULT CYCLE DELAY (s)</label>
                <input
                  id="r-cyc"
                  type="number"
                  min="0"
                  className="cyber-input"
                  value={relay.cycle_delay}
                  onChange={(e) => setRelay((r) => ({ ...r, cycle_delay: e.target.value }))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="r-relatch">RELATCH INTERVAL (s)</label>
                <input
                  id="r-relatch"
                  type="number"
                  min="0"
                  className="cyber-input"
                  value={relay.relatch}
                  onChange={(e) => setRelay((r) => ({ ...r, relatch: e.target.value }))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="r-rec">POWER RECOVERY MODE</label>
                <select
                  id="r-rec"
                  className="cyber-select"
                  value={relay.recovery_mode}
                  onChange={(e) => setRelay((r) => ({ ...r, recovery_mode: Number(e.target.value) }))}
                >
                  <option value={0}>0 - Restore Previous State</option>
                  <option value={1}>1 - Keep All Off</option>
                  <option value={2}>2 - Turn All On</option>
                </select>
              </div>
            </div>

            <div className="cyber-toggle-row">
              <label htmlFor="r-fuses">Electronic Fuses Enabled</label>
              <input
                id="r-fuses"
                type="checkbox"
                checked={Boolean(relay.fuses_enabled)}
                onChange={(e) => setRelay((r) => ({ ...r, fuses_enabled: e.target.checked }))}
              />
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="r-keypad">Front-Panel Keypad Enabled</label>
              <input
                id="r-keypad"
                type="checkbox"
                checked={Boolean(relay.keypad_enabled)}
                onChange={(e) => setRelay((r) => ({ ...r, keypad_enabled: e.target.checked }))}
              />
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="r-caps">LCD All Caps Mode</label>
              <input
                id="r-caps"
                type="checkbox"
                checked={Boolean(relay.all_caps)}
                onChange={(e) => setRelay((r) => ({ ...r, all_caps: e.target.checked }))}
              />
            </div>
          </div>

          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">2x16 FRONT-PANEL LCD &amp; BEEPER</h2>
            </div>

            <div className="lcd-preview" aria-label="LCD Preview">
              <div>{(relay.user_lines?.[0] || '').slice(0, 16).padEnd(16, ' ')}</div>
              <div>{(relay.user_lines?.[1] || '').slice(0, 16).padEnd(16, ' ')}</div>
            </div>

            <div className="cyber-field">
              <label className="cyber-label" htmlFor="lcd-l1">LCD LINE 1 (MAX 16 CHARS)</label>
              <input
                id="lcd-l1"
                maxLength={16}
                className="cyber-input"
                value={relay.user_lines?.[0] || ''}
                onChange={(e) =>
                  setRelay((r) => ({ ...r, user_lines: [e.target.value, r.user_lines?.[1] || ''] }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="lcd-l2">LCD LINE 2 (MAX 16 CHARS)</label>
              <input
                id="lcd-l2"
                maxLength={16}
                className="cyber-input"
                value={relay.user_lines?.[1] || ''}
                onChange={(e) =>
                  setRelay((r) => ({ ...r, user_lines: [r.user_lines?.[0] || '', e.target.value] }))
                }
              />
            </div>

            <div className="form-grid-2">
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="lcd-bl">BACKLIGHT SEQUENCE</label>
                <input
                  id="lcd-bl"
                  className="cyber-input"
                  value={relay.backlight_sequence || ''}
                  onChange={(e) => setRelay((r) => ({ ...r, backlight_sequence: e.target.value }))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="lcd-bp">BEEP SEQUENCE</label>
                <input
                  id="lcd-bp"
                  className="cyber-input"
                  value={relay.beep_sequence || ''}
                  onChange={(e) => setRelay((r) => ({ ...r, beep_sequence: e.target.value }))}
                />
              </div>
            </div>

            <button type="submit" className="cyber-btn" disabled={saving} style={{ width: '100%' }}>
              <Save size={14} />
              {saving ? 'SAVING...' : 'SAVE RELAY & LCD PREFERENCES'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'system' && sys && (
        <div className="split-layout">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">SYSTEM IDENTITY &amp; UI PREFS</h2>
              <span className="meta-chip">SN: {sys.identity.serial}</span>
            </div>
            <div className="form-grid-2">
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-host">HOSTNAME</label>
                <input
                  id="sys-host"
                  className="cyber-input"
                  value={sys.identity.hostname}
                  onChange={(e) => updateSysSection('identity', 'hostname', e.target.value)}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-lbl">OUTLET LABEL</label>
                <input
                  id="sys-lbl"
                  className="cyber-input"
                  value={sys.identity.outlet_label}
                  onChange={(e) => updateSysSection('identity', 'outlet_label', e.target.value)}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-loc">LOCATION</label>
                <input
                  id="sys-loc"
                  className="cyber-input"
                  value={sys.identity.location}
                  onChange={(e) => updateSysSection('identity', 'location', e.target.value)}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-contact">CONTACT</label>
                <input
                  id="sys-contact"
                  className="cyber-input"
                  value={sys.identity.contact}
                  onChange={(e) => updateSysSection('identity', 'contact', e.target.value)}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-refmin">STOCK UI REFRESH (MIN)</label>
                <input
                  id="sys-refmin"
                  type="number"
                  className="cyber-input"
                  value={sys.identity.refresh_delay_minutes}
                  onChange={(e) => updateSysSection('identity', 'refresh_delay_minutes', Number(e.target.value))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-img">PLOT IMAGE FORMAT</label>
                <select
                  id="sys-img"
                  className="cyber-select"
                  value={sys.identity.image_format}
                  onChange={(e) => updateSysSection('identity', 'image_format', e.target.value)}
                >
                  <option value="png">PNG</option>
                  <option value="svg">SVG</option>
                  <option value="jpeg">JPEG</option>
                  <option value="gif">GIF</option>
                </select>
              </div>
            </div>

            <div className="cyber-toggle-row">
              <label htmlFor="sys-ref">Stock UI Auto-Refresh Enabled</label>
              <input
                id="sys-ref"
                type="checkbox"
                checked={Boolean(sys.identity.refresh_enabled)}
                onChange={(e) => updateSysSection('identity', 'refresh_enabled', e.target.checked)}
              />
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="sys-vis">Controller Name Always Visible</label>
              <input
                id="sys-vis"
                type="checkbox"
                checked={Boolean(sys.identity.name_always_visible)}
                onChange={(e) => updateSysSection('identity', 'name_always_visible', e.target.checked)}
              />
            </div>
          </div>

          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">TIME, NTP &amp; SYSLOG</h2>
            </div>
            <div className="form-grid-2">
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-tz">TIMEZONE</label>
                <input
                  id="sys-tz"
                  className="cyber-input"
                  value={sys.time.timezone}
                  onChange={(e) => updateSysSection('time', 'timezone', e.target.value)}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-logip">SYSLOG SERVER IP</label>
                <input
                  id="sys-logip"
                  className="cyber-input"
                  value={sys.logging.syslog_ip_address || ''}
                  onChange={(e) => updateSysSection('logging', 'syslog_ip_address', e.target.value || null)}
                  placeholder="Optional remote syslog IP"
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sys-logsev">SYSLOG MIN SEVERITY (0-8)</label>
                <input
                  id="sys-logsev"
                  type="number"
                  min="0"
                  max="8"
                  className="cyber-input"
                  value={sys.logging.syslog_minimal_severity}
                  onChange={(e) => updateSysSection('logging', 'syslog_minimal_severity', Number(e.target.value))}
                />
              </div>
            </div>

            <div className="cyber-toggle-row">
              <label htmlFor="sys-ntp">Local NTP Server Enabled</label>
              <input
                id="sys-ntp"
                type="checkbox"
                checked={Boolean(sys.time.ntp_server_enabled)}
                onChange={(e) => updateSysSection('time', 'ntp_server_enabled', e.target.checked)}
              />
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="sys-blink">Upgrade Notification Blink</label>
              <input
                id="sys-blink"
                type="checkbox"
                checked={Boolean(sys.logging.upgrade_notify_blink)}
                onChange={(e) => updateSysSection('logging', 'upgrade_notify_blink', e.target.checked)}
              />
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="sys-beep">Upgrade Notification Beep</label>
              <input
                id="sys-beep"
                type="checkbox"
                checked={Boolean(sys.logging.upgrade_notify_beep)}
                onChange={(e) => updateSysSection('logging', 'upgrade_notify_beep', e.target.checked)}
              />
            </div>

            <button
              type="button"
              className="cyber-btn"
              disabled={saving}
              style={{ width: '100%', marginTop: '10px' }}
              onClick={() =>
                saveSystemPatch(
                  {
                    hostname: sys.identity.hostname,
                    outlet_label: sys.identity.outlet_label,
                    location: sys.identity.location,
                    contact: sys.identity.contact,
                    refresh_enabled: sys.identity.refresh_enabled,
                    refresh_delay_minutes: sys.identity.refresh_delay_minutes,
                    name_always_visible: sys.identity.name_always_visible,
                    image_format: sys.identity.image_format,
                    timezone: sys.time.timezone,
                    ntp_server_enabled: sys.time.ntp_server_enabled,
                    syslog_ip_address: sys.logging.syslog_ip_address || null,
                    syslog_minimal_severity: sys.logging.syslog_minimal_severity,
                    upgrade_notify_blink: sys.logging.upgrade_notify_blink,
                    upgrade_notify_beep: sys.logging.upgrade_notify_beep
                  },
                  'system, time, and syslog preferences'
                )
              }
            >
              <Save size={14} />
              SAVE SYSTEM &amp; TIME SETTINGS
            </button>
          </div>
        </div>
      )}

      {subTab === 'security' && sys && (
        <div className="split-layout">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">EXTERNAL APIS &amp; ACCESS CONTROL</h2>
            </div>

            {[
              ['allow_restapi', 'Allow REST-style API (/restapi/)'],
              ['allow_restapi_nonadmin', 'Allow Non-Admin REST API'],
              ['allow_plaintext_logins', 'Allow Legacy Plaintext Basic Logins'],
              ['allow_modifying_get', 'Allow Modifying GET Requests'],
              ['allow_jsonrpc', 'Allow JSON-RPC API'],
              ['allow_jsonrpc_nonadmin', 'Allow Non-Admin JSON-RPC'],
              ['allow_coapws', 'Allow CoAP over WebSockets'],
              ['allow_coapws_nonadmin', 'Allow Non-Admin CoAP/WS'],
              ['relax_nonhtml_methods', 'Relax Non-HTML HTTP Methods'],
              ['relax_nonhtml_content_types', 'Relax Non-HTML Content-Types'],
              ['ssh_enabled', 'Enable SSH Shell Access (admin)']
            ].map(([key, label]) => (
              <div key={key} className="cyber-toggle-row">
                <label htmlFor={`sec-${key}`}>{label}</label>
                <input
                  id={`sec-${key}`}
                  type="checkbox"
                  checked={Boolean(sys.security[key])}
                  onChange={(e) => updateSysSection('security', key, e.target.checked)}
                />
              </div>
            ))}

            <div className="form-grid-2" style={{ marginTop: '12px' }}>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sec-sshport">SSH PORT</label>
                <input
                  id="sec-sshport"
                  type="number"
                  className="cyber-input"
                  value={sys.security.ssh_port}
                  onChange={(e) => updateSysSection('security', 'ssh_port', Number(e.target.value))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sec-lockout">LOCKOUT DELAY (MIN)</label>
                <input
                  id="sec-lockout"
                  type="number"
                  className="cyber-input"
                  value={sys.security.lockout_delay_minutes}
                  onChange={(e) => updateSysSection('security', 'lockout_delay_minutes', Number(e.target.value))}
                />
              </div>
              <div className="cyber-field">
                <label className="cyber-label" htmlFor="sec-cookie">WEB SESSION TIMEOUT (s)</label>
                <input
                  id="sec-cookie"
                  type="number"
                  className="cyber-input"
                  value={sys.security.cookie_timeout}
                  onChange={(e) => updateSysSection('security', 'cookie_timeout', Number(e.target.value))}
                />
              </div>
            </div>

            <button
              type="button"
              className="cyber-btn warning"
              disabled={saving}
              style={{ width: '100%' }}
              onClick={() =>
                saveSystemPatch(
                  {
                    allow_restapi: sys.security.allow_restapi,
                    allow_restapi_nonadmin: sys.security.allow_restapi_nonadmin,
                    allow_plaintext_logins: sys.security.allow_plaintext_logins,
                    allow_modifying_get: sys.security.allow_modifying_get,
                    allow_jsonrpc: sys.security.allow_jsonrpc,
                    allow_jsonrpc_nonadmin: sys.security.allow_jsonrpc_nonadmin,
                    allow_coapws: sys.security.allow_coapws,
                    allow_coapws_nonadmin: sys.security.allow_coapws_nonadmin,
                    relax_nonhtml_methods: sys.security.relax_nonhtml_methods,
                    relax_nonhtml_content_types: sys.security.relax_nonhtml_content_types,
                    ssh_enabled: sys.security.ssh_enabled,
                    ssh_port: sys.security.ssh_port,
                    lockout_delay_minutes: sys.security.lockout_delay_minutes,
                    cookie_timeout: sys.security.cookie_timeout
                  },
                  'security and API access settings'
                )
              }
            >
              <Save size={14} />
              SAVE SECURITY &amp; API SETTINGS
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">HARDWARE PROTECTION BITS (READ-ONLY)</h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {Object.entries(sys.protection || {}).map(([bit, val]) => (
                  <span
                    key={bit}
                    className="meta-chip"
                    style={{
                      borderColor: val ? 'var(--magenta)' : 'rgba(142, 163, 199, 0.25)',
                      color: val ? '#ff4da6' : 'var(--text-secondary)'
                    }}
                  >
                    {bit.replace('protect_', '').toUpperCase()}: {val ? 'PROTECTED' : 'OPEN'}
                  </span>
                ))}
              </div>
            </div>

            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">CONTROLLER USERS ({sys.users?.length || 0})</h2>
                <span className="meta-chip">REALM: {sys.security.realm}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(sys.users || []).map((u) => (
                  <div key={u.name} className="metric-tile" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{u.name}</strong>
                    <span className="meta-chip">{u.is_admin ? 'ADMIN' : 'OPERATOR'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'branding' && sys && (
        <div className="cyber-panel">
          <div className="cyber-panel-header">
            <h2 className="cyber-title">STOCK WEB UI CUSTOM BRANDING</h2>
          </div>
          <div className="form-grid-2">
            {[
              ['custom_brand_name', 'CUSTOM PRODUCT NAME'],
              ['custom_brand_company_name', 'CUSTOM COMPANY NAME'],
              ['custom_brand_url', 'CUSTOM BRAND URL'],
              ['custom_brand_logo', 'CUSTOM LOGO PATH (e.g. /static/logo.png)'],
              ['custom_brand_logo_width', 'LOGO WIDTH (PX)'],
              ['custom_brand_logo_height', 'LOGO HEIGHT (PX)'],
              ['custom_support_email', 'SUPPORT EMAIL'],
              ['custom_support_url', 'SUPPORT URL'],
              ['custom_help_url', 'HELP URL'],
              ['custom_update_url', 'FIRMWARE UPDATE URL']
            ].map(([key, label]) => (
              <div key={key} className="cyber-field">
                <label className="cyber-label" htmlFor={`br-${key}`}>{label}</label>
                <input
                  id={`br-${key}`}
                  className="cyber-input"
                  value={sys.branding[key] || ''}
                  onChange={(e) => updateSysSection('branding', key, e.target.value)}
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            className="cyber-btn"
            disabled={saving}
            onClick={() =>
              saveSystemPatch(
                {
                  custom_brand_name: sys.branding.custom_brand_name || null,
                  custom_brand_company_name: sys.branding.custom_brand_company_name || null,
                  custom_brand_url: sys.branding.custom_brand_url || null,
                  custom_brand_logo: sys.branding.custom_brand_logo || null,
                  custom_brand_logo_width: sys.branding.custom_brand_logo_width
                    ? Number(sys.branding.custom_brand_logo_width)
                    : null,
                  custom_brand_logo_height: sys.branding.custom_brand_logo_height
                    ? Number(sys.branding.custom_brand_logo_height)
                    : null,
                  custom_support_email: sys.branding.custom_support_email || null,
                  custom_support_url: sys.branding.custom_support_url || null,
                  custom_help_url: sys.branding.custom_help_url || null,
                  custom_update_url: sys.branding.custom_update_url || null
                },
                'custom branding preferences'
              )
            }
          >
            <Save size={14} />
            SAVE BRANDING PREFERENCES
          </button>
        </div>
      )}
    </section>
  );
}
