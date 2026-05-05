import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { humanizeError } from '../lib/errors';
import { sanitizeText } from '../lib/inputs';

const mandateTypes = ['Monomandatario', 'Plurimandatario'];

const keys = [
  'company_name',
  'api_base_url',
  'sync_enabled',
  'mandate_type',
  'multi_agents_enabled',
];

export default function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [deletingOrders, setDeletingOrders] = useState(false);
  const [deletingCustomers, setDeletingCustomers] = useState(false);

  useEffect(() => {
    Promise.all(keys.map((key) => api.getSetting(key)))
      .then((rows) => {
        const initial: Record<string, string> = {};
        rows.forEach((row) => {
          initial[row.key] = row.value || '';
        });
        setValues(initial);
      })
      .catch((err) => setError(humanizeError((err as Error).message)));
  }, []);

  function update(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function save() {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await Promise.all(
        Object.entries(values).map(([key, value]) => api.setSetting({ key, value }))
      );
      if ('multi_agents_enabled' in values) {
        window.dispatchEvent(
          new CustomEvent('multiAgentsUpdated', { detail: { enabled: values.multi_agents_enabled === 'true' } })
        );
      }
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setSaving(false);
    }
  }

  async function resetOnboarding() {
    setError('');
    setSuccess('');
    setResetting(true);
    try {
      const resetKeys = ['mandate_type', 'multi_agents_enabled', 'onboarding_done'];
      await Promise.all(resetKeys.map((key) => api.setSetting({ key, value: '' })));
      setValues((prev) => ({
        ...prev,
        mandate_type: '',
        multi_agents_enabled: '',
        onboarding_done: '',
      }));
      window.dispatchEvent(new CustomEvent('onboardingReset'));
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setResetting(false);
    }
  }

  function cancelOnboardingReset() {
    setResetting(false);
  }

  async function deleteAllOrders() {
    if (!window.confirm('Confermi eliminazione di tutti gli ordini? Operazione irreversibile.')) return;
    setError('');
    setSuccess('');
    setDeletingOrders(true);
    try {
      const res = await api.deleteAllOrders();
      setSuccess(`Ordini eliminati: ${res.deleted}`);
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setDeletingOrders(false);
    }
  }

  async function deleteAllCustomers() {
    if (!window.confirm('Confermi eliminazione di tutti i clienti? Verranno rimossi anche ordini e mandati collegati.')) return;
    setError('');
    setSuccess('');
    setDeletingCustomers(true);
    try {
      const res = await api.deleteAllCustomers();
      setSuccess(`Clienti eliminati: ${res.deleted}`);
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setDeletingCustomers(false);
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Impostazioni</h2>
          <p>Configurazioni di sincronizzazione e parametri fiscali.</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}

      <div className="card">
        <h3>Connessione</h3>
        <div className="form-grid">
          <label>
            API base URL
            <input
              value={values.api_base_url || ''}
              maxLength={200}
              onChange={(e) => update('api_base_url', sanitizeText(e.target.value, 200))}
            />
          </label>
          <label>
            Sync abilitato
            <select value={values.sync_enabled || 'false'} onChange={(e) => update('sync_enabled', e.target.value)}>
              <option value="true">Sì</option>
              <option value="false">No</option>
            </select>
          </label>
          <label>
            Gestione multi-agente
            <select
              value={values.multi_agents_enabled || 'false'}
              onChange={(e) => update('multi_agents_enabled', e.target.value)}
            >
              <option value="true">Sì</option>
              <option value="false">No</option>
            </select>
          </label>
        </div>
      </div>

      <div className="card">
        <h3>Configurazione iniziale</h3>
        <div className="config-summary">
          <div>
            <div className="config-label">Nome azienda</div>
            <div className="config-value">{values.company_name || 'Azienda'}</div>
          </div>
          <div>
            <div className="config-label">Tipo mandato</div>
            <div className="config-value">{values.mandate_type || mandateTypes[0]}</div>
          </div>
          <div>
            <div className="config-label">Multi-agente</div>
            <div className="config-value">{values.multi_agents_enabled === 'true' ? 'Sì' : 'No'}</div>
          </div>
        </div>
        <p className="config-hint">Per modificarli, usa “Rifai configurazione iniziale”.</p>
        <div className="page-footer">
          <button type="button" className="ghost danger" onClick={resetOnboarding} disabled={resetting}>
            {resetting ? 'Reset in corso...' : 'Rifai configurazione iniziale'}
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Pulizia dati</h3>
        <p className="config-hint">Azioni irreversibili. Usa solo se necessario.</p>
        <div className="page-footer">
          <button type="button" className="ghost danger" onClick={deleteAllOrders} disabled={deletingOrders || deletingCustomers}>
            {deletingOrders ? 'Eliminazione ordini...' : 'Elimina tutti gli ordini'}
          </button>
          <button type="button" className="ghost danger" onClick={deleteAllCustomers} disabled={deletingOrders || deletingCustomers}>
            {deletingCustomers ? 'Eliminazione clienti...' : 'Elimina tutti i clienti'}
          </button>
        </div>
      </div>

      <div className="page-footer">
        <button onClick={save} disabled={saving}>{saving ? 'Salvataggio...' : 'Salva tutto'}</button>
      </div>
    </section>
  );
}
