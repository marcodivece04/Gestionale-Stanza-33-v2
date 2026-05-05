import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Invoice, MandatingCompany } from '../types';
import { formatCurrency } from '../components/Charts';
import { sanitizeText } from '../lib/inputs';

const emptyInvoice = {
  number: '',
  date: '',
  mandating_company_id: 0,
  total: '',
  description: '',
  vat_rate: '22%',
  status: 'UNPAID',
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function parseMoney(value: string) {
  const cleaned = String(value || '')
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function formatMoney(value: string | number) {
  if (value === '') return '';
  const num = typeof value === 'number' ? value : parseMoney(value);
  return num.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export default function InvoicesPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [rows, setRows] = useState<Invoice[]>([]);
  const [companies, setCompanies] = useState<MandatingCompany[]>([]);
  const [form, setForm] = useState({ ...emptyInvoice, date: todayIso() });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [enasarco, setEnasarco] = useState(false);
  const [ritenuta, setRitenuta] = useState(false);

  const years = useMemo(() => Array.from({ length: 6 }, (_, i) => now.getFullYear() - 2 + i), [now]);

  async function load() {
    const [invoiceData, companyData] = await Promise.all([
      api.listInvoices(year),
      api.listMandatingCompanies(),
    ]);
    setRows(invoiceData);
    setCompanies(companyData);
  }

  useEffect(() => {
    load().catch((err) => setError((err as Error).message));
  }, [year]);

  function updateField<K extends keyof typeof form>(key: K, value: string | number) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.mandating_company_id) {
      setError('Seleziona una azienda mandante');
      return;
    }
    try {
      const payload = {
        number: form.number,
        date: form.date || todayIso(),
        mandating_company_id: Number(form.mandating_company_id),
        total: parseMoney(form.total),
        description: form.description || undefined,
        vat_rate: form.vat_rate,
        status: form.status,
      };
      if (editingId) {
        await api.updateInvoice(editingId, payload);
      } else {
        await api.createInvoice(payload);
      }
      setForm({ ...emptyInvoice, date: todayIso() });
      setEditingId(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function renderStatus(value: string) {
    switch (value) {
      case 'PAID':
        return 'Pagata';
      case 'UNPAID':
        return 'Da pagare';
      case 'OVERDUE':
        return 'Scaduta';
      case 'DRAFT':
        return 'Bozza';
      default:
        return value;
    }
  }

  function statusBadge(value: string) {
    const label = renderStatus(value);
    const tone =
      value === 'PAID' ? 'badge--success' :
      value === 'OVERDUE' ? 'badge--danger' :
      value === 'DRAFT' ? 'badge--muted' :
      'badge--info';
    return <span className={`badge ${tone}`}>{label}</span>;
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Provvigioni</h2>
          <p>Gestione provvigioni con stato, IVA e storico annuale.</p>
        </div>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="card">
        <h3>{editingId ? 'Modifica fattura' : 'Nuova fattura'}</h3>
        <form className="form-grid" onSubmit={submit}>
          <label>
            Numero
            <input
              value={form.number}
              maxLength={30}
              onChange={(e) => updateField('number', sanitizeText(e.target.value, 30))}
              placeholder="F-001"
              required
            />
          </label>
          <label>
            Data
            <input
              type="date"
              value={form.date}
              onChange={(e) => updateField('date', e.target.value)}
              required
            />
          </label>
          <div className="form-inline">
            <label>
              Azienda mandante
              <select
                value={form.mandating_company_id}
                onChange={(e) => updateField('mandating_company_id', Number(e.target.value))}
              >
                <option value={0}>Seleziona...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              Descrizione fattura
              <input
                value={form.description}
                maxLength={120}
                onChange={(e) => updateField('description', sanitizeText(e.target.value, 120))}
                placeholder="Es. Provvigioni Mese Febbraio"
              />
            </label>
            <label>
              Totale imponibile
              <div className="currency-field">
                <span className="currency-prefix">€</span>
                <input
                  className="money-input"
                  type="text"
                  inputMode="decimal"
                  value={form.total}
                  onChange={(e) => updateField('total', formatMoney(e.target.value))}
                  onBlur={(e) => updateField('total', formatMoney(e.target.value))}
                  placeholder="0,00"
                  required
                />
              </div>
            </label>
            <label>
              IVA
              <input
                value={form.vat_rate}
                maxLength={4}
                onChange={(e) => updateField('vat_rate', e.target.value.replace(/[^0-9%]/g, '').slice(0, 4))}
              />
            </label>
            <label className="checkbox inline">
              <input
                type="checkbox"
                checked={enasarco}
                onChange={(e) => setEnasarco(e.target.checked)}
              />
              Enasarco
            </label>
            <label className="checkbox inline">
              <input
                type="checkbox"
                checked={ritenuta}
                onChange={(e) => setRitenuta(e.target.checked)}
              />
              Ritenuta
            </label>
          </div>
          <label>
            Stato
            <select value={form.status} onChange={(e) => updateField('status', e.target.value)}>
              <option value="UNPAID">Da pagare</option>
              <option value="PAID">Pagata</option>
              <option value="OVERDUE">Scaduta</option>
              <option value="DRAFT">Bozza</option>
            </select>
          </label>
          <div className="form-actions">
            <button type="submit">{editingId ? 'Salva' : 'Crea'}</button>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setForm({ ...emptyInvoice, date: todayIso() });
                setEditingId(null);
              }}
            >
              Annulla
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <h3>Elenco provvigioni</h3>
        <div className="table table--invoices">
          <div className="table-row head">
            <span>Numero</span>
            <span>Data</span>
            <span>Azienda</span>
            <span>Totale</span>
            <span>IVA</span>
            <span>Stato</span>
            <span>Azioni</span>
          </div>
          {rows.map((row) => (
            <div key={row.id} className="table-row">
              <span>{row.number}</span>
              <span>{row.date ? row.date.slice(0, 10) : '-'}</span>
              <span>{row.mandating_company || '-'}</span>
              <span>{formatCurrency(Number(row.total_with_vat || row.total))}</span>
              <span>{row.vat_rate}</span>
              <span>{statusBadge(row.status)}</span>
              <span className="table-actions">
                <button
                  className="ghost"
                  onClick={() => {
                    setForm({
                      number: row.number,
                      date: row.date ? row.date.slice(0, 10) : todayIso(),
                      mandating_company_id: row.mandating_company_id || 0,
                      total: formatMoney(row.total),
                      description: row.description || '',
                      vat_rate: row.vat_rate || '22%',
                      status: row.status,
                    });
                    setEditingId(row.id);
                  }}
                >
                  Modifica
                </button>
                <button
                  className="ghost danger"
                  onClick={async () => {
                    await api.deleteInvoice(row.id);
                    await load();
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
