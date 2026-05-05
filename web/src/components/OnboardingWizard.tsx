import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { humanizeError } from '../lib/errors';
import { sanitizeText } from '../lib/inputs';

const mandateTypes = ['Monomandatario', 'Plurimandatario'];

type WizardState = {
  companyName: string;
  mandateType: string;
  multiAgents: string;
};

const defaultState: WizardState = {
  companyName: '',
  mandateType: mandateTypes[0],
  multiAgents: 'false',
};

export function OnboardingWizard() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<WizardState>(defaultState);
  const [error, setError] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [mandatingCount, setMandatingCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    const keys = ['company_name', 'mandate_type', 'multi_agents_enabled', 'onboarding_done'];

    const refresh = () => {
      let settingsLoaded = false;
      Promise.all([
        ...keys.map((k) => api.getSetting(k).then((row) => row.value).catch(() => '')),
        api.listMandatingCompanies().then((rows) => rows.length).catch(() => 0),
      ])
        .then((values) => {
          settingsLoaded = true;
          if (!mounted) return;
          const onboardingDone = String(values[3] || '').trim() === '1';
          const ready = onboardingDone || values.slice(0, 3).every((v) => String(v || '').trim().length > 0);
          const companyCount = Number(values[4] || 0);
          setMandatingCount(companyCount);
          setState((prev) => ({
            ...prev,
            companyName: String(values[0] || prev.companyName || ''),
            mandateType: String(values[1] || prev.mandateType || mandateTypes[0]),
            multiAgents: String(values[2] || prev.multiAgents || 'false'),
          }));
          setOpen(!ready);
        })
        .finally(() => {
          if (mounted && settingsLoaded) setLoading(false);
        });
    };

    refresh();

    const handler = () => {
      setResetMode(true);
      setStep(1);
      refresh();
    };
    window.addEventListener('onboardingReset', handler);
    return () => {
      mounted = false;
      window.removeEventListener('onboardingReset', handler);
    };
  }, []);

  function update<K extends keyof WizardState>(key: K, value: WizardState[K]) {
    setState((prev) => ({ ...prev, [key]: value }));
  }

  async function finish() {
    setError('');
    if (state.mandateType === 'Monomandatario' && mandatingCount > 1) {
      setError('Hai già più aziende mandanti. Elimina le aziende extra oppure scegli Plurimandatario.');
      return;
    }
    try {
      const pairs = [
        { key: 'company_name', value: state.companyName },
        { key: 'mandate_type', value: state.mandateType },
        { key: 'multi_agents_enabled', value: state.multiAgents },
        { key: 'onboarding_done', value: '1' },
      ];
      for (const item of pairs) {
        await api.setSetting(item);
      }
      if (state.companyName.trim().length > 0) {
        window.dispatchEvent(new CustomEvent('companyNameUpdated', { detail: { name: state.companyName.trim() } }));
      }
      window.dispatchEvent(new CustomEvent('multiAgentsUpdated', { detail: { enabled: state.multiAgents === 'true' } }));
      setResetMode(false);
      setOpen(false);
    } catch (err) {
      setError(humanizeError((err as Error).message || 'Errore salvataggio'));
    }
  }

  function cancelReset() {
    setResetMode(false);
    setOpen(false);
  }

  if (loading || !open) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-card wizard">
        <div className="modal-header">
          <h3>Configurazione iniziale</h3>
          {resetMode && (
            <button type="button" className="ghost icon-button" onClick={cancelReset} aria-label="Chiudi">
              ×
            </button>
          )}
        </div>
        {error && <div className="error">{error}</div>}

        {step === 1 && (
          <div className="wizard-step">
            <label>
              Nome azienda
              <input
                value={state.companyName}
                maxLength={120}
                onChange={(e) => update('companyName', sanitizeText(e.target.value, 120))}
                placeholder="Es. Stanza 33"
              />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="wizard-step">
            <label>
              Mandato
              <select value={state.mandateType} onChange={(e) => update('mandateType', e.target.value)}>
                {mandateTypes.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        {step === 3 && (
          <div className="wizard-step">
            <label>
              Gestione multi-agente
              <select value={state.multiAgents} onChange={(e) => update('multiAgents', e.target.value)}>
                <option value="false">No</option>
                <option value="true">Sì</option>
              </select>
            </label>
          </div>
        )}

        <div className="wizard-actions">
          <div className="wizard-actions-left">
            {step === 1 ? null : (
              <button
                type="button"
                className="ghost"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
              >
                Indietro
              </button>
            )}
          </div>
          {step < 3 ? (
            <button type="button" onClick={() => setStep((s) => Math.min(3, s + 1))}>
              Avanti
            </button>
          ) : (
            <button type="button" onClick={finish}>
              Salva
            </button>
          )}
        </div>
        <div className="wizard-hint">
          Potrai modificare questi dati in Impostazioni → Configurazione iniziale.
        </div>
      </div>
    </div>
  );
}
