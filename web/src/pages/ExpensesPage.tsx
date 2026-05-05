import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type { Agent, Expense } from '../types';
import { formatCurrency } from '../components/Charts';
import { humanizeError } from '../lib/errors';

const emptyExpense = {
  date: '',
  amount: 0,
  category: '',
  note: '',
  agent_id: 0,
};

const categories = [
  'Carburante',
  'Pedaggi',
  'Manutenzione auto',
  'Auto',
  'Pranzi/Cene',
  'Hotel/Viaggi',
  'Telefonia & Connettivita',
  'Strumenti di lavoro',
  'Marketing',
  'Formazione',
  'Commercialista',
  'Ufficio',
  'Altro',
];

function normalizeCategory(value?: string | null) {
  if (!value) return 'Altro';
  return categories.includes(value) ? value : 'Altro';
}

export default function ExpensesPage() {
  const [rows, setRows] = useState<Expense[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [multiAgentsEnabled, setMultiAgentsEnabled] = useState(false);
  const [form, setForm] = useState({ ...emptyExpense });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [originalCategory, setOriginalCategory] = useState('');
  const [originalNote, setOriginalNote] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filter, setFilter] = useState('Tutte');
  const [agentFilter, setAgentFilter] = useState('all');
  const successTimer = useRef<number | null>(null);

  async function load() {
    const data = await api.listExpenses();
    setRows(data);
  }

  useEffect(() => {
    load().catch((err) => setError(humanizeError((err as Error).message)));
    api.getSetting('multi_agents_enabled')
      .then((row) => {
        const enabled = String(row.value || '').trim() === 'true';
        setMultiAgentsEnabled(enabled);
        if (enabled) {
          api.listAgents()
            .then(setAgents)
            .catch(() => setAgents([]));
        }
      })
      .catch(() => setMultiAgentsEnabled(false));
  }, []);

  function resetForm() {
    setForm({ ...emptyExpense, date: new Date().toISOString().slice(0, 10) });
    setEditingId(null);
    setOriginalCategory('');
    setOriginalNote('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function flashSuccess(message: string) {
    setSuccess(message);
    if (successTimer.current) {
      window.clearTimeout(successTimer.current);
    }
    successTimer.current = window.setTimeout(() => {
      setSuccess('');
    }, 2200);
  }

  const filteredRows = useMemo(() => {
    let list = rows;
    if (filter !== 'Tutte') {
      list = list.filter((row) => normalizeCategory(row.category) === filter);
    }
    if (agentFilter !== 'all') {
      list = list.filter((row) => String(row.agent_id || '') === agentFilter);
    }
    return list;
  }, [rows, filter, agentFilter]);

  const totalsByCategory = useMemo(() => {
    const totals: Record<string, number> = {};
    filteredRows.forEach((row) => {
      const key = normalizeCategory(row.category);
      totals[key] = (totals[key] || 0) + Number(row.amount || 0);
    });
    return totals;
  }, [filteredRows]);

  function updateField<K extends keyof typeof form>(key: K, value: string | number) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (multiAgentsEnabled && !form.agent_id) {
        setError('Seleziona un agente');
        return;
      }
      const payload = {
        date: form.date,
        amount: Number(form.amount),
        category: form.category,
        note: form.note,
        agent_id: multiAgentsEnabled ? Number(form.agent_id) || null : null,
      };
      if (editingId) {
        const ruleText = (form.note || originalNote).trim();
        const createRule = Boolean(
          originalCategory && form.category !== originalCategory && ruleText.length >= 3
        );
        await api.updateExpense(editingId, {
          ...payload,
          createRule,
          ruleText: createRule ? ruleText : undefined,
        });
        flashSuccess('Spesa aggiornata');
      } else {
        await api.createExpense(payload);
        flashSuccess('Spesa creata');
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
          <h2>Spese</h2>
          <p>Tracciamento spese operative e categorie.</p>
        </div>
        <label className="has-tip" data-tip="Filtra per categoria">
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="Tutte">Tutte le categorie</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {multiAgentsEnabled && (
          <label className="has-tip" data-tip="Filtra per agente">
            <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
              <option value="all">Tutti gli agenti</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name} {agent.last_name || ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}

      <div className="card">
        <h3>{editingId ? 'Modifica spesa' : 'Nuova spesa'}</h3>
        <form className="form-grid" onSubmit={submit}>
          <label>
            <span className="field-label" data-tip="Data della spesa">
              Data
            </span>
            <input
              type="date"
              value={form.date || new Date().toISOString().slice(0, 10)}
              onChange={(e) => updateField('date', e.target.value)}
              required
            />
          </label>
          <label>
            <span className="field-label" data-tip="Importo della spesa">
              Importo
            </span>
            <input
              type="number"
              step="0.01"
              value={form.amount}
              onChange={(e) => updateField('amount', Number(e.target.value))}
              required
            />
          </label>
          <label>
            <span className="field-label" data-tip="Categoria della spesa">
              Categoria
            </span>
            <select value={form.category} onChange={(e) => updateField('category', e.target.value)} required>
              <option value="">Seleziona...</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          {multiAgentsEnabled && (
            <label>
              <span className="field-label" data-tip="Agente a cui attribuire la spesa">
                Agente
              </span>
              <select
                value={form.agent_id || ''}
                onChange={(e) => updateField('agent_id', Number(e.target.value))}
                required
              >
                <option value="">Seleziona agente</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} {agent.last_name || ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="field-label" data-tip="Note o descrizione breve">
              Note
            </span>
            <input value={form.note} onChange={(e) => updateField('note', e.target.value)} />
          </label>
          <div className="form-actions">
            <button type="submit">{editingId ? 'Salva' : 'Crea'}</button>
            <button
              type="button"
              className="ghost"
              onClick={resetForm}
            >
              Annulla
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <h3>Elenco spese</h3>
        <div className="expense-list">
          {filteredRows.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">Nessuna spesa trovata</div>
              <div className="empty-subtitle">Inserisci una spesa o cambia il filtro categoria.</div>
            </div>
          )}
          {filteredRows.map((row) => (
            <div key={row.id} className="expense-card">
              <div className="expense-main">
                <div className="expense-meta">
                  <span className="expense-date">{row.date}</span>
                  <span className="expense-category">{row.category || 'Altro'}</span>
                  {multiAgentsEnabled && (
                    <span className="expense-category">{row.agent_name || '-'}</span>
                  )}
                </div>
                <div className="expense-note">{row.note || '-'}</div>
              </div>
              <div className="expense-amount">{formatCurrency(Number(row.amount))}</div>
              <div className="expense-actions">
                <button
                  className="ghost"
                  onClick={() => {
                    setForm({
                      date: row.date,
                      amount: row.amount,
                      category: row.category,
                      note: row.note || '',
                      agent_id: row.agent_id || 0,
                    });
                    setEditingId(row.id);
                    setOriginalCategory(row.category || '');
                    setOriginalNote(row.note || '');
                  }}
                >
                  Modifica
                </button>
                <button
                  className="ghost danger"
                  onClick={async () => {
                    await api.deleteExpense(row.id);
                    await load();
                    flashSuccess('Spesa eliminata');
                  }}
                >
                  Elimina
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Totale per categoria</h3>
        <div className="list">
          {categories.map((c) => (
            <div key={c} className="list-row">
              <span>{c}</span>
              <strong>{formatCurrency(Number(totalsByCategory[c] || 0))}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}




