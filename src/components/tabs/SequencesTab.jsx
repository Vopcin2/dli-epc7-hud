import React, { useEffect, useState } from 'react';
import { OctagonX, Play, Plus, Save, Trash2, Edit3 } from 'lucide-react';
import { api } from '../../api/client.js';

function createEmptyDraft() {
  return {
    id: '',
    name: '',
    description: '',
    steps: [{ outlet: 1, action: 'ON', delaySeconds: 1 }]
  };
}

export function SequencesTab({ outlets = [], sequenceState, onRefresh }) {
  const [sequences, setSequences] = useState([]);
  const [runner, setRunner] = useState(sequenceState || null);
  const [draft, setDraft] = useState(createEmptyDraft());
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);

  async function loadSequences() {
    try {
      const data = await api.getSequences();
      setSequences(data.sequences || []);
      setRunner(data.runner || null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadSequences();
  }, []);

  useEffect(() => {
    if (sequenceState) {
      setRunner(sequenceState);
    }
  }, [sequenceState]);

  useEffect(() => {
    if (!runner?.running) return undefined;
    const timer = setInterval(() => {
      loadSequences();
      onRefresh?.();
    }, 500);
    return () => clearInterval(timer);
  }, [runner?.running, onRefresh]);

  function addStep() {
    setDraft((prev) => ({
      ...prev,
      steps: [...prev.steps, { outlet: 1, action: 'ON', delaySeconds: 1 }]
    }));
  }

  function updateStep(index, field, value) {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((step, i) =>
        i === index
          ? { ...step, [field]: field === 'outlet' || field === 'delaySeconds' ? Number(value) : value }
          : step
      )
    }));
  }

  function removeStep(index) {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== index)
    }));
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!draft.name.trim() || draft.steps.length === 0) {
      setFeedback({ type: 'error', text: 'Enter a sequence name and at least one step.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await api.saveSequence({
        id: draft.id || undefined,
        name: draft.name.trim(),
        description: draft.description.trim(),
        steps: draft.steps
      });
      setDraft(createEmptyDraft());
      setFeedback({ type: 'info', text: 'Sequence saved.' });
      await loadSequences();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    try {
      await api.deleteSequence(id);
      setFeedback({ type: 'info', text: 'Sequence deleted.' });
      await loadSequences();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleRun(id) {
    setFeedback(null);
    try {
      const res = await api.runSequence(id);
      setRunner(res.runner);
      onRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  async function handleAbort() {
    try {
      const res = await api.abortSequence();
      setRunner(res.state);
      await loadSequences();
      onRefresh?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }

  const progressPct =
    runner && runner.totalSteps > 0
      ? Math.min(100, Math.round(((runner.running ? runner.currentStepIndex + 1 : runner.currentStepIndex) / runner.totalSteps) * 100))
      : 0;

  return (
    <section aria-label="Power Sequences">
      {runner && runner.status !== 'idle' && (
        <div className="cyber-panel" style={{ marginBottom: '18px', borderColor: runner.running ? 'var(--amber)' : 'var(--border-subtle)' }}>
          <div className="cyber-panel-header" style={{ marginBottom: '10px' }}>
            <h2 className="cyber-title" style={{ color: runner.running ? 'var(--amber)' : 'var(--cyan)' }}>
              SEQUENCE RUNNER // {runner.status.toUpperCase()}
            </h2>
            {runner.running && (
              <button type="button" className="cyber-btn danger" onClick={handleAbort}>
                <OctagonX size={14} />
                EMERGENCY ABORT
              </button>
            )}
          </div>
          <div style={{ marginBottom: '8px', color: 'var(--text-primary)' }}>
            <strong>{runner.sequenceName}</strong>: {runner.message}
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}

      {feedback && (
        <div className={`cyber-banner ${feedback.type === 'error' ? 'error' : ''}`}>
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="split-layout">
        <div className="cyber-panel">
          <div className="cyber-panel-header">
            <h2 className="cyber-title">SAVED SEQUENCES</h2>
            <span className="meta-chip">{sequences.length} TOTAL</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {sequences.map((seq) => (
              <div
                key={seq.id}
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid rgba(0, 240, 255, 0.18)',
                  padding: '12px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                  <div>
                    <strong style={{ color: 'var(--text-primary)', fontSize: '13px' }}>{seq.name}</strong>
                    {seq.description && (
                      <div style={{ color: 'var(--text-secondary)', fontSize: '11px' }}>{seq.description}</div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="cyber-btn"
                      disabled={runner?.running}
                      onClick={() => handleRun(seq.id)}
                    >
                      <Play size={12} />
                      RUN
                    </button>
                    <button
                      type="button"
                      className="cyber-btn secondary"
                      onClick={() => setDraft(structuredClone(seq))}
                      title="Edit sequence"
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      type="button"
                      className="cyber-btn danger"
                      onClick={() => handleDelete(seq.id)}
                      title="Delete sequence"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                  {seq.steps.map((step, idx) => {
                    const outletMeta = outlets.find((o) => o.id === step.outlet);
                    return (
                      <span key={idx} className="meta-chip">
                        #{idx + 1}: P{step.outlet} {outletMeta ? `(${outletMeta.name})` : ''} {step.action}
                        {step.delaySeconds > 0 ? ` +${step.delaySeconds}s` : ''}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
            {sequences.length === 0 && (
              <p style={{ color: 'var(--text-muted)' }}>No sequences configured yet.</p>
            )}
          </div>
        </div>

        <div className="cyber-panel">
          <div className="cyber-panel-header">
            <h2 className="cyber-title">{draft.id ? 'EDIT SEQUENCE' : 'CREATE SEQUENCE'}</h2>
            {draft.id && (
              <button type="button" className="cyber-btn secondary" onClick={() => setDraft(createEmptyDraft())}>
                NEW
              </button>
            )}
          </div>

          <form onSubmit={handleSave}>
            <div className="cyber-field">
              <label className="cyber-label" htmlFor="seq-name">SEQUENCE NAME</label>
              <input
                id="seq-name"
                className="cyber-input"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="e.g. RACK COLD BOOT"
              />
            </div>

            <div className="cyber-field">
              <label className="cyber-label" htmlFor="seq-desc">DESCRIPTION</label>
              <input
                id="seq-desc"
                className="cyber-input"
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="Optional operator summary"
              />
            </div>

            <div className="cyber-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="cyber-label">ORDERED STEPS</span>
                <button type="button" className="cyber-btn secondary" onClick={addStep}>
                  <Plus size={12} />
                  ADD STEP
                </button>
              </div>

              {draft.steps.map((step, idx) => (
                <div key={idx} className="step-row">
                  <select
                    className="cyber-select"
                    value={step.outlet}
                    onChange={(e) => updateStep(idx, 'outlet', e.target.value)}
                    aria-label={`Step ${idx + 1} outlet`}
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

                  <select
                    className="cyber-select"
                    value={step.action}
                    onChange={(e) => updateStep(idx, 'action', e.target.value)}
                    aria-label={`Step ${idx + 1} action`}
                  >
                    <option value="ON">ON</option>
                    <option value="OFF">OFF</option>
                    <option value="CYCLE">CYCLE</option>
                  </select>

                  <input
                    type="number"
                    min="0"
                    max="300"
                    className="cyber-input"
                    value={step.delaySeconds}
                    onChange={(e) => updateStep(idx, 'delaySeconds', e.target.value)}
                    title="Delay after step (seconds)"
                    aria-label={`Step ${idx + 1} delay seconds`}
                  />

                  <button
                    type="button"
                    className="cyber-btn danger"
                    onClick={() => removeStep(idx)}
                    disabled={draft.steps.length <= 1}
                    title="Remove step"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>

            <button type="submit" className="cyber-btn" disabled={saving} style={{ width: '100%' }}>
              <Save size={14} />
              {saving ? 'SAVING...' : 'SAVE SEQUENCE'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
