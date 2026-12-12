import React from 'react';
import {
  Activity,
  Cpu,
  Grid,
  ListOrdered,
  Lock,
  Network,
  Radio,
  Settings,
  Sliders,
  TerminalSquare,
  Zap
} from 'lucide-react';

const TABS = [
  { id: 'control', label: 'Control Grid', icon: Grid },
  { id: 'autoping', label: 'AutoPing', icon: Radio },
  { id: 'sequences', label: 'Sequences', icon: ListOrdered },
  { id: 'scripts', label: 'Lua & Scripts', icon: TerminalSquare },
  { id: 'telemetry', label: 'Meters & Log', icon: Activity },
  { id: 'protocols', label: 'Network & Protocols', icon: Network },
  { id: 'device', label: 'Device Setup', icon: Sliders },
  { id: 'config', label: 'HUD Config', icon: Settings }
];

export function HudHeader({ activeTab, onSelectTab, status, onLock }) {
  const onlineCount = status?.outlets?.filter((o) => o.state).length ?? 0;
  const totalCount = status?.outlets?.length ?? 8;
  const activeMode = status?.activeMode || 'mock';
  const connected = status?.connected ?? false;

  return (
    <header className="hud-header">
      <div className="hud-header-top">
        <div className="hud-brand">
          <div className="hud-brand-mark">
            <Zap size={18} />
          </div>
          <div className="hud-brand-text">
            <h1>EPC7 // NETRUNNER HUD</h1>
            <div className="hud-brand-sub">
              {status?.controllerName || 'DIGITAL LOGGERS POWER MATRIX'}
            </div>
          </div>
        </div>

        <div className="hud-telemetry-strip">
          <div className="telemetry-pill" title="Target controller host">
            <span className={`pulse-dot ${connected ? '' : 'offline'}`} />
            <span>HOST</span>
            <strong>{status?.host || '---'}</strong>
            <span className={`mode-badge ${activeMode}`}>{activeMode}</span>
          </div>

          <div className="telemetry-pill" title="Last controller poll latency">
            <Cpu size={13} />
            <span>PING</span>
            <strong>{status?.latencyMs != null ? `${status.latencyMs}ms` : '--'}</strong>
          </div>

          <div className="telemetry-pill" title="Powered-on outlets">
            <Zap size={13} color="var(--cyan)" />
            <strong>
              {onlineCount} / {totalCount} ONLINE
            </strong>
          </div>

          <button
            type="button"
            className="cyber-btn danger"
            onClick={onLock}
            title="Lock console (Shortcut: L)"
          >
            <Lock size={13} />
            LOCK CONSOLE
          </button>
        </div>
      </div>

      <nav className="hud-nav" aria-label="HUD sections">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`hud-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => onSelectTab(tab.id)}
            >
              <Icon size={14} />
              {tab.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
