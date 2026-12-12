import React, { useEffect, useRef, useState } from 'react';

export function HoldButton({
  children,
  onConfirm,
  durationMs = 700,
  className = 'cyber-btn danger',
  disabled = false,
  title = 'Hold to confirm',
  ariaLabel
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef(null);
  const startRef = useRef(0);
  const triggeredRef = useRef(false);

  function cancelHold() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  }

  useEffect(() => cancelHold, []);

  function startHold(e) {
    if (disabled) return;
    if (e.type === 'pointerdown' && e.button !== 0) return;
    triggeredRef.current = false;
    startRef.current = performance.now();
    setHolding(true);

    const tick = (now) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (elapsed >= durationMs) {
        triggeredRef.current = true;
        cancelHold();
        onConfirm?.();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }

  function handleKeyDown(e) {
    if (disabled) return;
    if ((e.key === ' ' || e.key === 'Enter') && !holding && !e.repeat) {
      e.preventDefault();
      startHold(e);
    }
  }

  function handleKeyUp(e) {
    if (e.key === ' ' || e.key === 'Enter') {
      cancelHold();
    }
  }

  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      style={{ '--hold-progress': `${progress}%` }}
    >
      <span className="hold-btn-fill" />
      <span className="hold-btn-content">{children}</span>
    </button>
  );
}
