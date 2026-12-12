import React, { useEffect, useState } from 'react';
import { Bell, Cpu, Network, Radio, RefreshCw, Save, Wifi } from 'lucide-react';
import { api } from '../../api/client.js';

export function ProtocolsTab() {
  const [subTab, setSubTab] = useState('network');
  const [net, setNet] = useState(null);
  const [wifiKey, setWifiKey] = useState('');
  const [integrations, setIntegrations] = useState(null);
  const [mqttPassword, setMqttPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function loadAll() {
    try {
      const [netRes, intRes] = await Promise.all([
        api.getDeviceNetwork(),
        api.getDeviceIntegrations()
      ]);
      setNet(netRes.network);
      setIntegrations(intRes.integrations);
      setFeedback(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveNetwork(e) {
    e.preventDefault();
    if (!net) return;
    setSaving(true);
    setFeedback(null);
    try {
      const wirelessPatch = {
        enabled: Boolean(net.wireless?.enabled),
        mode: net.wireless?.mode,
        ssid: net.wireless?.ssid,
        channel: Number(net.wireless?.channel || 1),
        encryption: net.wireless?.encryption,
        protocol: net.wireless?.protocol,
        ip_address: net.wireless?.ip_address,
        netmask: net.wireless?.netmask,
        gateway: net.wireless?.gateway,
        wac_enabled: Boolean(net.wireless?.wac_enabled)
      };
      if (wifiKey) wirelessPatch.key = wifiKey;

      await api.updateDeviceNetwork({
        same_subnet_only: Boolean(net.same_subnet_only),
        wired: {
          protocol: net.wired?.protocol,
          ip_address: net.wired?.ip_address,
          netmask: net.wired?.netmask,
          gateway: net.wired?.gateway,
          serve_dns: Boolean(net.wired?.serve_dns)
        },
        wireless: wirelessPatch
      });
      setWifiKey('');
      setFeedback({ type: 'info', text: 'Saved network settings to EPC7.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function saveProtocol(protocol, payload) {
    setSaving(true);
    setFeedback(null);
    try {
      await api.updateDeviceIntegration(protocol, payload);
      setMqttPassword('');
      setFeedback({ type: 'info', text: `Saved ${protocol.toUpperCase()} settings to EPC7.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Network and Protocols">
      <div className="subtab-bar">
        <button
          type="button"
          className={`cyber-btn ${subTab === 'network' ? '' : 'secondary'}`}
          onClick={() => setSubTab('network')}
        >
          <Network size={13} />
          WIRED &amp; WI-FI
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'mqtt' ? '' : 'secondary'}`}
          onClick={() => setSubTab('mqtt')}
        >
          <Radio size={13} />
          MQTT
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'industrial' ? '' : 'secondary'}`}
          onClick={() => setSubTab('industrial')}
        >
          <Cpu size={13} />
          SNMP / MODBUS / UPNP
        </button>
        <button
          type="button"
          className={`cyber-btn ${subTab === 'notifications' ? '' : 'secondary'}`}
          onClick={() => setSubTab('notifications')}
        >
          <Bell size={13} />
          NOTIFICATIONS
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

      {subTab === 'network' && net && (
        <form onSubmit={saveNetwork}>
          <div className="cyber-panel" style={{ marginBottom: '16px' }}>
            <div className="cyber-toggle-row" style={{ marginBottom: 0 }}>
              <label htmlFor="net-subnet">Restrict Access to Same Subnet Only</label>
              <input
                id="net-subnet"
                type="checkbox"
                checked={Boolean(net.same_subnet_only)}
                onChange={(e) => setNet((n) => ({ ...n, same_subnet_only: e.target.checked }))}
              />
            </div>
          </div>

          <div className="split-layout">
            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">WIRED ETHERNET</h2>
                <span className="meta-chip">{net.wired?.online ? 'LINK UP' : 'DOWN'}</span>
              </div>
              <div className="cyber-field">
                <label className="cyber-label">MAC ADDRESS</label>
                <input className="cyber-input" value={net.wired?.mac_address || ''} readOnly />
              </div>
              <div className="form-grid-2">
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="w-proto">PROTOCOL</label>
                  <select
                    id="w-proto"
                    className="cyber-select"
                    value={net.wired?.protocol || 'dhcp'}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wired: { ...n.wired, protocol: e.target.value } }))
                    }
                  >
                    <option value="dhcp">DHCP</option>
                    <option value="static">STATIC</option>
                  </select>
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="w-ip">IP ADDRESS</label>
                  <input
                    id="w-ip"
                    className="cyber-input"
                    value={net.wired?.ip_address || ''}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wired: { ...n.wired, ip_address: e.target.value } }))
                    }
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="w-mask">NETMASK</label>
                  <input
                    id="w-mask"
                    className="cyber-input"
                    value={net.wired?.netmask || ''}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wired: { ...n.wired, netmask: e.target.value } }))
                    }
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="w-gw">GATEWAY</label>
                  <input
                    id="w-gw"
                    className="cyber-input"
                    value={net.wired?.gateway || ''}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wired: { ...n.wired, gateway: e.target.value } }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="cyber-panel">
              <div className="cyber-panel-header">
                <h2 className="cyber-title">
                  <Wifi size={14} style={{ verticalAlign: 'middle', marginRight: '8px' }} />
                  WIRELESS WI-FI (wlan0)
                </h2>
                <span className="meta-chip">{net.wireless?.online ? 'LINK UP' : 'DOWN'}</span>
              </div>

              <div className="cyber-toggle-row">
                <label htmlFor="wl-en">Enable Wi-Fi Interface</label>
                <input
                  id="wl-en"
                  type="checkbox"
                  checked={Boolean(net.wireless?.enabled)}
                  onChange={(e) =>
                    setNet((n) => ({ ...n, wireless: { ...n.wireless, enabled: e.target.checked } }))
                  }
                />
              </div>

              <div className="form-grid-2">
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="wl-ssid">SSID</label>
                  <input
                    id="wl-ssid"
                    className="cyber-input"
                    value={net.wireless?.ssid || ''}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wireless: { ...n.wireless, ssid: e.target.value } }))
                    }
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="wl-key">NEW WI-FI KEY (OPTIONAL)</label>
                  <input
                    id="wl-key"
                    type="password"
                    className="cyber-input"
                    value={wifiKey}
                    onChange={(e) => setWifiKey(e.target.value)}
                    placeholder="Leave blank to keep current"
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="wl-proto">PROTOCOL</label>
                  <select
                    id="wl-proto"
                    className="cyber-select"
                    value={net.wireless?.protocol || 'dhcp'}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wireless: { ...n.wireless, protocol: e.target.value } }))
                    }
                  >
                    <option value="dhcp">DHCP</option>
                    <option value="static">STATIC</option>
                  </select>
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="wl-ip">IP ADDRESS</label>
                  <input
                    id="wl-ip"
                    className="cyber-input"
                    value={net.wireless?.ip_address || ''}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wireless: { ...n.wireless, ip_address: e.target.value } }))
                    }
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="wl-ch">CHANNEL</label>
                  <input
                    id="wl-ch"
                    type="number"
                    className="cyber-input"
                    value={net.wireless?.channel ?? 1}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wireless: { ...n.wireless, channel: e.target.value } }))
                    }
                  />
                </div>
                <div className="cyber-field">
                  <label className="cyber-label" htmlFor="wl-enc">ENCRYPTION</label>
                  <input
                    id="wl-enc"
                    className="cyber-input"
                    value={net.wireless?.encryption || ''}
                    onChange={(e) =>
                      setNet((n) => ({ ...n, wireless: { ...n.wireless, encryption: e.target.value } }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <button type="submit" className="cyber-btn warning" disabled={saving} style={{ marginTop: '16px' }}>
            <Save size={14} />
            {saving ? 'SAVING...' : 'SAVE NETWORK SETTINGS'}
          </button>
        </form>
      )}

      {subTab === 'mqtt' && integrations?.mqtt && (
        <div className="cyber-panel">
          <div className="cyber-panel-header">
            <h2 className="cyber-title">MQTT BROKER INTEGRATION</h2>
          </div>
          <div className="cyber-toggle-row">
            <label htmlFor="mqtt-en">Enable MQTT Client</label>
            <input
              id="mqtt-en"
              type="checkbox"
              checked={Boolean(integrations.mqtt.enabled)}
              onChange={(e) =>
                setIntegrations((prev) => ({ ...prev, mqtt: { ...prev.mqtt, enabled: e.target.checked } }))
              }
            />
          </div>
          <div className="cyber-toggle-row">
            <label htmlFor="mqtt-ssl">Use TLS / SSL</label>
            <input
              id="mqtt-ssl"
              type="checkbox"
              checked={Boolean(integrations.mqtt.use_ssl)}
              onChange={(e) =>
                setIntegrations((prev) => ({ ...prev, mqtt: { ...prev.mqtt, use_ssl: e.target.checked } }))
              }
            />
          </div>
          <div className="form-grid-2" style={{ marginTop: '12px' }}>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mqtt-host">BROKER ADDRESS</label>
              <input
                id="mqtt-host"
                className="cyber-input"
                value={integrations.mqtt.broker_address || ''}
                onChange={(e) =>
                  setIntegrations((prev) => ({
                    ...prev,
                    mqtt: { ...prev.mqtt, broker_address: e.target.value }
                  }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mqtt-port">BROKER PORT</label>
              <input
                id="mqtt-port"
                type="number"
                className="cyber-input"
                value={integrations.mqtt.broker_port ?? ''}
                onChange={(e) =>
                  setIntegrations((prev) => ({
                    ...prev,
                    mqtt: { ...prev.mqtt, broker_port: e.target.value ? Number(e.target.value) : null }
                  }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mqtt-user">USERNAME</label>
              <input
                id="mqtt-user"
                className="cyber-input"
                value={integrations.mqtt.username || ''}
                onChange={(e) =>
                  setIntegrations((prev) => ({ ...prev, mqtt: { ...prev.mqtt, username: e.target.value } }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mqtt-pass">PASSWORD (OPTIONAL)</label>
              <input
                id="mqtt-pass"
                type="password"
                className="cyber-input"
                value={mqttPassword}
                onChange={(e) => setMqttPassword(e.target.value)}
                placeholder="Leave blank to keep current"
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mqtt-root">TOPIC ROOT</label>
              <input
                id="mqtt-root"
                className="cyber-input"
                value={integrations.mqtt.topic_root || ''}
                onChange={(e) =>
                  setIntegrations((prev) => ({ ...prev, mqtt: { ...prev.mqtt, topic_root: e.target.value } }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mqtt-lwt">LWT TOPIC</label>
              <input
                id="mqtt-lwt"
                className="cyber-input"
                value={integrations.mqtt.lwt_topic || ''}
                onChange={(e) =>
                  setIntegrations((prev) => ({ ...prev, mqtt: { ...prev.mqtt, lwt_topic: e.target.value } }))
                }
              />
            </div>
          </div>
          <button
            type="button"
            className="cyber-btn"
            disabled={saving}
            onClick={() =>
              saveProtocol('mqtt', {
                enabled: Boolean(integrations.mqtt.enabled),
                use_ssl: Boolean(integrations.mqtt.use_ssl),
                broker_address: integrations.mqtt.broker_address,
                broker_port: integrations.mqtt.broker_port,
                username: integrations.mqtt.username,
                ...(mqttPassword ? { password: mqttPassword } : {}),
                topic_root: integrations.mqtt.topic_root,
                lwt_topic: integrations.mqtt.lwt_topic
              })
            }
          >
            <Save size={14} />
            SAVE MQTT SETTINGS
          </button>
        </div>
      )}

      {subTab === 'industrial' && integrations && (
        <div className="config-grid">
          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">SNMP AGENT</h2>
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="snmp-en">Enable SNMP</label>
              <input
                id="snmp-en"
                type="checkbox"
                checked={Boolean(integrations.snmp?.enabled)}
                onChange={(e) =>
                  setIntegrations((prev) => ({ ...prev, snmp: { ...prev.snmp, enabled: e.target.checked } }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label">ENGINE ID</label>
              <input className="cyber-input" value={integrations.snmp?.engine_id || ''} readOnly />
            </div>
            <div style={{ marginBottom: '12px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {(integrations.snmp?.users || []).map((u) => (
                <span key={u} className="meta-chip">USER: {u}</span>
              ))}
            </div>
            <button
              type="button"
              className="cyber-btn"
              disabled={saving}
              onClick={() => saveProtocol('snmp', { enabled: Boolean(integrations.snmp.enabled) })}
            >
              <Save size={13} />
              SAVE SNMP
            </button>
          </div>

          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">MODBUS TCP</h2>
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="mb-en">Enable Modbus TCP</label>
              <input
                id="mb-en"
                type="checkbox"
                checked={Boolean(integrations.modbus?.enabled)}
                onChange={(e) =>
                  setIntegrations((prev) => ({ ...prev, modbus: { ...prev.modbus, enabled: e.target.checked } }))
                }
              />
            </div>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="mb-port">TCP PORT</label>
              <input
                id="mb-port"
                type="number"
                className="cyber-input"
                value={integrations.modbus?.port ?? 502}
                onChange={(e) =>
                  setIntegrations((prev) => ({
                    ...prev,
                    modbus: { ...prev.modbus, port: Number(e.target.value) }
                  }))
                }
              />
            </div>
            <button
              type="button"
              className="cyber-btn"
              disabled={saving}
              onClick={() =>
                saveProtocol('modbus', {
                  enabled: Boolean(integrations.modbus.enabled),
                  port: Number(integrations.modbus.port || 502)
                })
              }
            >
              <Save size={13} />
              SAVE MODBUS
            </button>
          </div>

          <div className="cyber-panel">
            <div className="cyber-panel-header">
              <h2 className="cyber-title">UPNP / WEMO EMULATION</h2>
            </div>
            <div className="cyber-toggle-row">
              <label htmlFor="upnp-en">Enable UPnP Discovery</label>
              <input
                id="upnp-en"
                type="checkbox"
                checked={Boolean(integrations.upnp?.enabled)}
                onChange={(e) =>
                  setIntegrations((prev) => ({ ...prev, upnp: { ...prev.upnp, enabled: e.target.checked } }))
                }
              />
            </div>
            <div style={{ marginBottom: '12px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {(integrations.upnp?.profiles || []).map((p) => (
                <span key={p} className="meta-chip">PROFILE: {p}</span>
              ))}
            </div>
            <button
              type="button"
              className="cyber-btn"
              disabled={saving}
              onClick={() => saveProtocol('upnp', { enabled: Boolean(integrations.upnp.enabled) })}
            >
              <Save size={13} />
              SAVE UPNP
            </button>
          </div>
        </div>
      )}

      {subTab === 'notifications' && integrations?.notification && (
        <div className="cyber-panel">
          <div className="cyber-panel-header">
            <h2 className="cyber-title">EVENT NOTIFICATIONS &amp; SINKS</h2>
            <span className="meta-chip">{integrations.notification.rulesCount} RULES</span>
          </div>
          <div style={{ marginBottom: '14px' }}>
            <div className="cyber-label" style={{ marginBottom: '6px' }}>SUPPORTED SINK TYPES</div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {(integrations.notification.known_sink_types || []).map((t) => (
                <span key={t} className="meta-chip">{t.toUpperCase()}</span>
              ))}
            </div>
          </div>
          <div className="cyber-label" style={{ marginBottom: '6px' }}>
            CONFIGURED SINKS ({integrations.notification.sinks?.length || 0})
          </div>
          {(integrations.notification.sinks || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No notification sinks configured on the EPC7.</p>
          ) : (
            integrations.notification.sinks.map((s, idx) => (
              <div key={idx} className="metric-tile" style={{ marginBottom: '8px' }}>
                <code>{JSON.stringify(s)}</code>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
