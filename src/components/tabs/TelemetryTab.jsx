import React, { useEffect, useState } from 'react';
import { Gauge, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../api/client.js';

const POLL_OPTIONS = [
  { label: '2s', value: 2000 },
  { label: '5s', value: 5000 },
  { label: '10s', value: 10000 },
  { label: 'PAUSED', value: 0 }
];

const CATEGORIES = ['all', 'power', 'sequence', 'script', 'auth', 'system'];

function formatMeterValue(item) {
  if (item === null || item === undefined) return '--';
  if (typeof item === 'object') {
    const val = item.value ?? item.reading ?? item.raw;
    const unit = item.unit || '';
    if (val === null || val === undefined) return '--';
    return `${typeof val === 'number' ? Number(val.toFixed(2)) : val}${unit ? ` ${unit}` : ''}`;
  }
  return String(item);
}

export function TelemetryTab({ status, pollMs, onChangePollMs, onManualRefresh }) {
  const [events, setEvents] = useState([]);
  const [meters, setMeters] = useState(null);
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(false);

  async function loadEvents(cat = category) {
    setLoading(true);
    try {
      const data = await api.getEvents(cat);
      setEvents(data.events || []);
    } finally {
      setLoading(false);
    }
  }

  async function loadMeters() {
    try {
      const data = await api.getDeviceMeters();
      setMeters(data.meters || null);
    } catch {
      setMeters(null);
    }
  }

  useEffect(() => {
    loadEvents(category);
  }, [category, status?.latencyMs]);

  useEffect(() => {
    loadMeters();
  }, []);

  async function handleClear() {
    await api.clearEvents();
    await loadEvents(category);
  }

  const meterEntries = meters?.values ? Object.entries(meters.values) : [];

  return (
    <section aria-label="Meters, Telemetry, and Audit Log">
      <div className="metrics-grid">
        <div className="metric-tile">
          <div className="metric-label">DETECTED DRIVER</div>
          <div className="metric-value">{(status?.activeMode || 'unknown').toUpperCase()}</div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">LAST RESPONSE TIME</div>
          <div className="metric-value">{status?.latencyMs != null ? `${status.latencyMs} ms` : '--'}</div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">ERROR COUNT</div>
          <div className="metric-value" style={{ color: (status?.errorCount || 0) > 0 ? 'var(--magenta)' : 'var(--cyan)' }}>
            {status?.errorCount ?? 0}
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">LINK STATE</div>
          <div className="metric-value" style={{ color: status?.connected ? 'var(--green)' : 'var(--magenta)' }}>
            {status?.connected ? 'LINKED' : 'OFFLINE'}
          </div>
        </div>
      </div>

      {meters && (
        <div className="cyber-panel" style={{ marginBottom: '18px' }}>
          <div className="cyber-panel-header">
            <h2 className="cyber-title">
              <Gauge size={14} style={{ verticalAlign: 'middle', marginRight: '8px' }} />
              POWER BUSES &amp; ENVIRONMENTAL METERS
            </h2>
            <button type="button" className="cyber-btn secondary" onClick={loadMeters}>
              <RefreshCw size={12} />
              REFRESH METERS
            </button>
          </div>

          {Array.isArray(meters.buses) && meters.buses.length > 0 && (
            <div className="form-grid-2" style={{ marginBottom: '12px' }}>
              {meters.buses.map((bus, idx) => (
                <div key={idx} className="metric-tile">
                  <div className="metric-label">{bus.name || `BUS ${idx}`}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
                    <span style={{ color: bus.power_status ? 'var(--green)' : 'var(--magenta)', fontWeight: 700 }}>
                      {bus.power_status ? 'POWER OK' : 'NO POWER'}
                    </span>
                    <span className="meta-chip">PF: {bus.power_factor_percent ?? '--'}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="meter-grid">
            {meterEntries.map(([key, item]) => (
              <div key={key} className="metric-tile">
                <div className="metric-label">{item?.name || key}</div>
                <div className="metric-value" style={{ fontSize: '15px' }}>
                  {formatMeterValue(item)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="cyber-panel" style={{ marginBottom: '18px' }}>
        <div className="cyber-panel-header" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="cyber-label" style={{ marginRight: '6px' }}>POLL RATE:</span>
            {POLL_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={`cyber-btn ${pollMs === opt.value ? '' : 'secondary'}`}
                onClick={() => onChangePollMs(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="cyber-btn"
            onClick={() => {
              onManualRefresh?.();
              loadEvents(category);
              loadMeters();
            }}
          >
            <RefreshCw size={13} />
            MANUAL REFRESH
          </button>
        </div>
      </div>

      <div className="cyber-panel">
        <div className="cyber-panel-header" style={{ flexWrap: 'wrap' }}>
          <h2 className="cyber-title">AUDIT EVENT LOG ({events.length})</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`cyber-btn ${category === cat ? '' : 'secondary'}`}
                onClick={() => setCategory(cat)}
              >
                {cat.toUpperCase()}
              </button>
            ))}
            <button type="button" className="cyber-btn danger" onClick={handleClear}>
              <Trash2 size={12} />
              CLEAR LOG
            </button>
          </div>
        </div>

        <div className="event-log-list">
          {events.map((evt) => (
            <div key={evt.id} className={`event-row level-${evt.level || 'info'}`}>
              <span className="event-time">{new Date(evt.timestamp).toLocaleString()}</span>
              <span className="event-cat">{evt.category}</span>
              <span>{evt.message}</span>
            </div>
          ))}
          {!loading && events.length === 0 && (
            <p style={{ color: 'var(--text-muted)' }}>No events logged for this filter.</p>
          )}
        </div>
      </div>
    </section>
  );
}
