import React, { useState } from 'react';
import { Lock, ShieldAlert, Terminal } from 'lucide-react';
import { api } from '../api/client.js';

export function LockScreen({ onUnlocked }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!pin.trim()) {
      setError('Enter operator PIN to unlock console.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.login(pin.trim());
      setPin('');
      onUnlocked();
    } catch (err) {
      setError(err.message || 'Access denied.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="lock-header">
          <div className="lock-emblem">
            <Lock size={26} />
          </div>
          <h1 className="cyber-title" style={{ fontSize: '16px' }}>
            EPC7 // CONSOLE LOCKED
          </h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '12px' }}>
            DIGITAL LOGGERS POWER CONTROLLER GATEWAY
          </p>
        </div>

        {error && (
          <div className="cyber-banner error" role="alert">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <ShieldAlert size={16} />
              {error}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="cyber-field">
            <label className="cyber-label" htmlFor="hud-pin-input">
              OPERATOR PIN / PASSCODE
            </label>
            <input
              id="hud-pin-input"
              type="password"
              className="cyber-input"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="ENTER PIN"
              autoFocus
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            className="cyber-btn"
            style={{ width: '100%', padding: '11px' }}
            disabled={submitting}
          >
            <Terminal size={15} />
            {submitting ? 'VERIFYING...' : 'UNLOCK CONSOLE'}
          </button>
        </form>
      </div>
    </div>
  );
}
