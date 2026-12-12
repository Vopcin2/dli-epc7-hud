import React, { useEffect, useRef, useState } from 'react';
import {
  HelpCircle,
  Lock,
  Monitor,
  Power,
  PowerOff,
  RotateCw,
  Unlock,
  X
} from 'lucide-react';
import { api } from '../../api/client.js';
import { HoldButton } from '../HoldButton.jsx';
import { OutletIcon } from '../OutletIcon.jsx';

export function ControlGridTab({
  outlets = [],
  onRefresh,
  scanlines,
  onToggleScanlines,
  showShortcuts,
  onToggleShortcuts,
  focusedOutlet,
  onClearFocus
}) {
  const [busyId, setBusyId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const cardRefs = useRef({});

  const hasCycling = outlets.some((o) => o.cycling && o.cyclingUntil);

  useEffect(() => {
    if (!hasCycling) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(timer);
  }, [hasCycling]);

  useEffect(() => {
    if (focusedOutlet && cardRefs.current[focusedOutlet]) {
      cardRefs.current[focusedOutlet].focus();
      onClearFocus?.();
    }
  }, [focusedOutlet, onClearFocus]);

  async function handleAction(outlet, action) {
    setBusyId(outlet.id);
    setFeedback(null);
    try {
      await api.setOutletState(outlet.id, action);
      setFeedback({
        type: 'info',
        text: `Outlet ${outlet.id} (${outlet.name}) -> ${action}`
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleLock(outlet) {
    setBusyId(outlet.id);
    setFeedback(null);
    try {
      await api.updateOutletConfig(outlet.id, { locked: !outlet.locked });
      setFeedback({
        type: 'info',
        text: `Outlet ${outlet.id} (${outlet.name}) safety lock ${!outlet.locked ? 'ENABLED' : 'DISABLED'}`
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulk(action) {
    setBulkBusy(true);
    setFeedback(null);
    try {
      const res = await api.setAllOutlets(action, false);
      setFeedback({
        type: action === 'OFF' ? 'warning' : 'info',
        text: `ALL ${action} complete: ${res.affected.length} changed, ${res.skipped.length} locked skipped.`
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <section aria-label="Control Grid">
      <div className="quick-actions-bar">
        <div className="quick-actions-group">
          <button
            type="button"
            className="cyber-btn"
            disabled={bulkBusy}
            onClick={() => handleBulk('ON')}
          >
            <Power size={13} />
            ALL ON
          </button>

          <HoldButton
            className="cyber-btn danger"
            disabled={bulkBusy}
            onConfirm={() => handleBulk('OFF')}
            title="Hold to power off all unlocked outlets"
          >
            <PowerOff size={13} />
            HOLD: ALL OFF
          </HoldButton>
        </div>

        <div className="quick-actions-group">
          <button
            type="button"
            className={`cyber-btn ${scanlines ? '' : 'secondary'}`}
            onClick={onToggleScanlines}
          >
            <Monitor size={13} />
            SCANLINES: {scanlines ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            className="cyber-btn secondary"
            onClick={onToggleShortcuts}
            title="Keyboard shortcuts (?)"
          >
            <HelpCircle size={13} />
            SHORTCUTS (?)
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`cyber-banner ${feedback.type === 'error' ? 'error' : feedback.type === 'warning' ? 'warning' : ''}`}>
          <span>{feedback.text}</span>
          <button
            type="button"
            className="cyber-btn secondary"
            style={{ padding: '3px 7px' }}
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <div className="outlet-grid">
        {outlets.map((outlet) => {
          const isCycling = Boolean(outlet.cycling);
          const remainingSec =
            isCycling && outlet.cyclingUntil
              ? Math.max(0, Math.ceil((outlet.cyclingUntil - nowMs) / 1000))
              : 0;
          const cardStateClass = isCycling
            ? 'state-cycling'
            : outlet.state
              ? 'state-on'
              : 'state-off';
          const isBusy = busyId === outlet.id;

          return (
            <article
              key={outlet.id}
              ref={(el) => {
                cardRefs.current[outlet.id] = el;
              }}
              tabIndex={0}
              className={`outlet-card ${cardStateClass} ${outlet.locked ? 'is-locked' : ''}`}
              aria-label={`Outlet ${outlet.id} ${outlet.name}`}
            >
              <div className="outlet-card-top">
                <div className="outlet-id-wrap">
                  <div className="outlet-icon-box">
                    <OutletIcon name={outlet.icon} size={18} />
                  </div>
                  <div>
                    <div className="outlet-num">PORT 0{outlet.id}</div>
                    <h2 className="outlet-name">{outlet.name}</h2>
                  </div>
                </div>

                <span
                  className={`outlet-state-badge ${
                    isCycling ? 'cycling' : outlet.state ? 'on' : 'off'
                  }`}
                >
                  {isCycling ? `CYCLING ${remainingSec}s` : outlet.state ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>

              <div className="outlet-meta-row">
                <div className="outlet-tags">
                  {outlet.tag && <span className="meta-chip">{outlet.tag}</span>}
                  {outlet.wattage && <span className="meta-chip">{outlet.wattage}</span>}
                </div>

                <button
                  type="button"
                  className={`lock-toggle-btn ${outlet.locked ? 'locked' : ''}`}
                  onClick={() => handleToggleLock(outlet)}
                  disabled={isBusy}
                  title={outlet.locked ? 'Unlock outlet safety guard' : 'Lock outlet against OFF/CYCLE'}
                >
                  {outlet.locked ? <Lock size={11} /> : <Unlock size={11} />}
                  {outlet.locked ? 'LOCKED' : 'UNLOCKED'}
                </button>
              </div>

              <p className="outlet-notes" title={outlet.notes || ''}>
                {outlet.notes || 'No operator notes'}
              </p>

              <div className="outlet-controls">
                <button
                  type="button"
                  className="cyber-btn"
                  disabled={isBusy || (outlet.state && !isCycling)}
                  onClick={() => handleAction(outlet, 'ON')}
                >
                  <Power size={12} />
                  ON
                </button>

                <HoldButton
                  className="cyber-btn danger"
                  disabled={isBusy || outlet.locked || (!outlet.state && !isCycling)}
                  onConfirm={() => handleAction(outlet, 'OFF')}
                  title={outlet.locked ? 'Outlet is safety-locked' : 'Hold to power OFF'}
                  ariaLabel={`Hold to turn off outlet ${outlet.id}`}
                >
                  <PowerOff size={12} />
                  OFF
                </HoldButton>

                <HoldButton
                  className="cyber-btn warning"
                  disabled={isBusy || outlet.locked}
                  onConfirm={() => handleAction(outlet, 'CYCLE')}
                  title={outlet.locked ? 'Outlet is safety-locked' : 'Hold to power CYCLE'}
                  ariaLabel={`Hold to cycle outlet ${outlet.id}`}
                >
                  <RotateCw size={12} />
                  CYCLE
                </HoldButton>
              </div>
            </article>
          );
        })}
      </div>

      {showShortcuts && (
        <div className="modal-backdrop" onClick={onToggleShortcuts}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard shortcuts">
            <div className="cyber-panel-header">
              <h3 className="cyber-title">KEYBOARD SHORTCUTS</h3>
              <button type="button" className="cyber-btn secondary" onClick={onToggleShortcuts}>
                <X size={13} />
                CLOSE
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Focus Outlet Card 1 - 8</span>
                <span>
                  <span className="kbd-key">1</span> - <span className="kbd-key">8</span>
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Lock Console Immediately</span>
                <span className="kbd-key">L</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Toggle Shortcut Overlay</span>
                <span className="kbd-key">?</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Hold-to-Confirm Guarded Action</span>
                <span>Hold Click or <span className="kbd-key">SPACE</span></span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
