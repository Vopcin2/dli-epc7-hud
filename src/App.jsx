import React, { useCallback, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api/client.js';
import { LockScreen } from './components/LockScreen.jsx';
import { HudHeader } from './components/HudHeader.jsx';
import { ControlGridTab } from './components/tabs/ControlGridTab.jsx';
import { AutoPingTab } from './components/tabs/AutoPingTab.jsx';
import { SequencesTab } from './components/tabs/SequencesTab.jsx';
import { ScriptsTab } from './components/tabs/ScriptsTab.jsx';
import { TelemetryTab } from './components/tabs/TelemetryTab.jsx';
import { ProtocolsTab } from './components/tabs/ProtocolsTab.jsx';
import { DeviceSetupTab } from './components/tabs/DeviceSetupTab.jsx';
import { ConfigTab } from './components/tabs/ConfigTab.jsx';

export function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState('control');
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [lockoutPaused, setLockoutPaused] = useState(false);
  const [pollMs, setPollMs] = useState(2000);
  const [scanlines, setScanlines] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [focusedOutlet, setFocusedOutlet] = useState(null);

  const handleLock = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout transport errors and still lock local UI
    }
    setAuthenticated(false);
    setStatus(null);
  }, []);

  const refreshStatus = useCallback(async (retry = false) => {
    try {
      const data = await api.getStatus(retry);
      setStatus(data);
      setStatusError('');
      if (retry) {
        setLockoutPaused(false);
        setPollMs((prev) => (prev === 0 ? 2000 : prev));
      }
    } catch (err) {
      if (err.status === 403 || err.code === 'CONTROLLER_LOCKOUT') {
        setPollMs(0);
        setLockoutPaused(true);
        setStatusError(err.message || 'Controller lockout active. Polling paused.');
      } else if (err.status !== 401) {
        setStatusError(err.message || 'Controller unreachable');
      }
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthenticated(false);
      setStatus(null);
    });
  }, []);

  useEffect(() => {
    api
      .authStatus()
      .then((res) => {
        setAuthenticated(Boolean(res.authenticated));
      })
      .catch(() => {
        setAuthenticated(false);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (!authenticated) return undefined;
    refreshStatus();
    if (!pollMs || pollMs <= 0) return undefined;
    const timer = setInterval(refreshStatus, pollMs);
    return () => clearInterval(timer);
  }, [authenticated, pollMs, refreshStatus]);

  useEffect(() => {
    if (!authenticated) return undefined;
    function onKeyDown(e) {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key >= '1' && e.key <= '8') {
        setActiveTab('control');
        setFocusedOutlet(Number(e.key));
      } else if (e.key === 'l' || e.key === 'L') {
        handleLock();
      } else if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (e.key === 'Escape' && showShortcuts) {
        setShowShortcuts(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticated, handleLock, showShortcuts]);

  if (!authChecked) {
    return (
      <div className="lock-screen">
        <div className="telemetry-pill">INITIALIZING HUD TELEMETRY...</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className={`hud-shell ${scanlines ? 'scanlines-enabled' : ''}`}>
        <LockScreen onUnlocked={() => setAuthenticated(true)} />
      </div>
    );
  }

  return (
    <div className={`hud-shell ${scanlines ? 'scanlines-enabled' : ''}`}>
      <HudHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        status={status}
        onLock={handleLock}
      />

      <main className="hud-main">
        {statusError && (
          <div className="cyber-banner error" role="alert">
            <span>
              {lockoutPaused ? 'POLLING PAUSED // ' : 'CONTROLLER LINK ERROR: '}
              {statusError}
            </span>
            <button
              type="button"
              className="cyber-btn warning"
              onClick={() => refreshStatus(true)}
            >
              RETRY
            </button>
          </div>
        )}

        {activeTab === 'control' && (
          <ControlGridTab
            outlets={status?.outlets || []}
            onRefresh={refreshStatus}
            scanlines={scanlines}
            onToggleScanlines={() => setScanlines((prev) => !prev)}
            showShortcuts={showShortcuts}
            onToggleShortcuts={() => setShowShortcuts((prev) => !prev)}
            focusedOutlet={focusedOutlet}
            onClearFocus={() => setFocusedOutlet(null)}
          />
        )}

        {activeTab === 'autoping' && <AutoPingTab outlets={status?.outlets || []} />}

        {activeTab === 'sequences' && (
          <SequencesTab
            outlets={status?.outlets || []}
            sequenceState={status?.sequenceState}
            onRefresh={refreshStatus}
          />
        )}

        {activeTab === 'scripts' && <ScriptsTab />}

        {activeTab === 'telemetry' && (
          <TelemetryTab
            status={status}
            pollMs={pollMs}
            onChangePollMs={setPollMs}
            onManualRefresh={refreshStatus}
          />
        )}

        {activeTab === 'protocols' && <ProtocolsTab />}

        {activeTab === 'device' && <DeviceSetupTab onRefresh={refreshStatus} />}

        {activeTab === 'config' && (
          <ConfigTab statusOutlets={status?.outlets || []} onRefresh={refreshStatus} />
        )}
      </main>
    </div>
  );
}
