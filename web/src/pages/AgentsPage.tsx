import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { Agent } from '../types';
import { humanizeError } from '../lib/errors';
import { sanitizeText } from '../lib/inputs';

const emptyAgent = { name: '', last_name: '', commission_percent: '', email: '', phone: '' };

export default function AgentsPage() {
  const [rows, setRows] = useState<Agent[]>([]);
  const [form, setForm] = useState({ ...emptyAgent });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const successTimer = useRef<number | null>(null);

  async function load() {
    const data = await api.listAgents();
    setRows(data);
  }

  useEffect(() => {
    load().catch((err) => setError(humanizeError((err as Error).message)));
  }, []);

  function flashSuccess(message: string) {
    setSuccess(message);
    if (successTimer.current) window.clearTimeout(successTimer.current);
    successTimer.current = window.setTimeout(() => setSuccess(''), 2200);
  }

  function resetForm() {
    setForm({ ...emptyAgent });
    setEditingId(null);
  }

  function updateField(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError('Inserisci il nome agente');
      return;
    }
    try {
      const payload = {
        name: form.name.trim(),
        last_name: form.last_name.trim(),
        commission_percent: form.commission_percent.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
      };
      if (editingId) {
        await api.updateAgent(editingId, payload);
        flashSuccess('Agente aggiornato');
      } else {
        await api.createAgent(payload);
        flashSuccess('Agente creato');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(humanizeError((err as Error).message));
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Agenti</h2>
          <p>Anagrafica agenti e collaboratori.</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}

      <div className="card">
        <h3>{editingId ? 'Modifica agente' : 'Nuovo agente'}</h3>
        <form className="form-grid" onSubmit={submit}>
          <label>
            <span className="field-label">Nome</span>
            <input
              value={form.name}
              maxLength={120}
              onChange={(e) => updateField('name', sanitizeText(e.target.value, 120))}
            />
          </label>
          <label>
            <span className="field-label">Cognome</span>
            <input
              value={form.last_name}
              maxLength={120}
              onChange={(e) => updateField('last_name', sanitizeText(e.target.value, 120))}
            />
          </label>
          <label>
            <span className="field-label">Percentuale agente (%)</span>
            <input
              type="number"
              step="0.1"
              value={form.commission_percent}
              onChange={(e) => updateField('commission_percent', e.target.value)}
              placeholder="5.0"
            />
          </label>
          <label>
            <span className="field-label">Email</span>
            <input value={form.email} onChange={(e) => updateField('email', e.target.value)} />
          </label>
          <label>
            <span className="field-label">Telefono</span>
            <input value={form.phone} onChange={(e) => updateField('phone', e.target.value)} />
          </label>
          <div className="form-actions">
            <button type="submit">{editingId ? 'Salva' : 'Crea'}</button>
            <button type="button" className="ghost" onClick={resetForm}>Annulla</button>
          </div>
        </form>
      </div>

      <div className="card">
        <h3>Elenco agenti</h3>
        <div className="table table--agents">
          <div className="table-row head">
            <span>Nome</span>
            <span>Cognome</span>
            <span>%</span>
            <span>Email</span>
            <span>Telefono</span>
            <span>Azioni</span>
          </div>
          {rows.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">Nessun agente inserito</div>
              <div className="empty-subtitle">Aggiungi il primo agente per assegnare gli ordini.</div>
            </div>
          )}
          {rows.map((row) => (
            <div key={row.id} className="table-row">
              <span>{row.name}</span>
              <span>{row.last_name || '-'}</span>
              <span>{row.commission_percent !== null && row.commission_percent !== undefined ? `${row.commission_percent}%` : '-'}</span>
              <span>{row.email || '-'}</span>
              <span>{row.phone || '-'}</span>
              <span className="table-actions">
                <button
                  className="ghost"
                  onClick={() => {
                    setForm({
                      name: row.name || '',
                      last_name: row.last_name || '',
                      commission_percent: row.commission_percent !== null && row.commission_percent !== undefined ? String(row.commission_percent) : '',
                      email: row.email || '',
                      phone: row.phone || '',
                    });
                    setEditingId(row.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  Modifica
                </button>
                <button
                  className="ghost danger"
                  onClick={async () => {
                    await api.deleteAgent(row.id);
                    await load();
                    flashSuccess('Agente eliminato');
                  }}
                >
                  Elimina
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
