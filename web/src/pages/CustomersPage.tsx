import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { formatCurrency } from '../components/Charts';
import type { Customer, CustomerStats } from '../types';
import { humanizeError } from '../lib/errors';
import { parseCustomerCsv } from '../lib/csvImport';
import { isValidFiscalCode, isValidIban, isValidPiva, isValidSdiCode, sanitizeCode, sanitizeDigits, sanitizeText } from '../lib/inputs';

const emptyCustomer: Omit<Customer, 'id'> = {
  name: '',
  customer_code: '',
  city: '',
  province: '',
  cap: '',
  state: '',
  store_signage: '',
  legal_address: '',
  store_location: '',
  payment_method: '',
  address: '',
  iban: '',
  unique_code: '',
  mobile: '',
  fiscal_code: '',
  email: '',
  phone: '',
  piva: '',
  pec: '',
};

const paymentMethodOptions = [
  'Bonifico bancario',
  'Rimessa diretta',
  'RID/SDD',
  'RIBA',
  'Assegno bancario',
  'Assegno circolare',
  'Contanti',
  'Carta di credito',
  'Contrassegno',
];

export default function CustomersPage() {
  const [rows, setRows] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Omit<Customer, 'id'>>({ ...emptyCustomer });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [statsOpen, setStatsOpen] = useState(false);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');
  const [statsCustomer, setStatsCustomer] = useState<Customer | null>(null);
  const [stats, setStats] = useState<CustomerStats | null>(null);
  const [statsTab, setStatsTab] = useState<'details' | 'revenue'>('details');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvImportTotal, setCsvImportTotal] = useState(0);
  const [csvImportProcessed, setCsvImportProcessed] = useState(0);
  const [csvImportCurrent, setCsvImportCurrent] = useState('');
  const successTimer = useRef<number | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  async function load() {
    const data = await api.listCustomers();
    setRows(data);
  }

  useEffect(() => {
    load().catch((err) => setError(humanizeError((err as Error).message)));
  }, []);

  function resetForm() {
    setForm({ ...emptyCustomer });
    setEditingId(null);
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

  function updateField<K extends keyof Omit<Customer, 'id'>>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (form.piva && !isValidPiva(form.piva)) {
        setError('La Partita IVA deve avere 11 cifre.');
        return;
      }
      if (form.fiscal_code && !isValidFiscalCode(form.fiscal_code)) {
        setError('Il Codice Fiscale non è valido.');
        return;
      }
      if (form.iban && !isValidIban(form.iban)) {
        setError('IBAN non valido.');
        return;
      }
      if (form.unique_code && !isValidSdiCode(form.unique_code)) {
        setError('Il Codice Univoco deve avere 6 o 7 caratteri alfanumerici.');
        return;
      }
      if (form.cap && String(form.cap).length !== 5) {
        setError('Il CAP deve avere 5 cifre.');
        return;
      }
      if (editingId) {
        await api.updateCustomer(editingId, form);
        flashSuccess('Cliente aggiornato');
      } else {
        await api.createCustomer(form);
        flashSuccess('Cliente creato');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(humanizeError((err as Error).message));
    }
  }

  async function importCsv(file: File | null) {
    if (!file) return;
    setError('');
    setCsvImporting(true);
    setCsvImportTotal(0);
    setCsvImportProcessed(0);
    setCsvImportCurrent('');
    try {
      const text = await file.text();
      const parsed = parseCustomerCsv(text);
      if (parsed.items.length === 0) {
        setError(parsed.errors[0] || 'Nessun cliente valido trovato nel CSV.');
        return;
      }
      setCsvImportTotal(parsed.items.length);

      setCsvImportCurrent('Invio al server...');
      await new Promise((resolve) => window.setTimeout(resolve, 0));

      const result = await api.importCustomers(parsed.items);
      const created = Number(result.created || 0);
      const failed: string[] = [
        ...parsed.errors.map((message) => humanizeError(message)),
        ...(result.failed || []).map((message) => {
          const separator = message.indexOf(':');
          if (separator === -1) return humanizeError(message);
          const label = message.slice(0, separator).trim();
          const detail = message.slice(separator + 1).trim();
          return `${label}: ${humanizeError(detail)}`;
        }),
      ];
      setCsvImportProcessed(parsed.items.length);

      await load();
      flashSuccess(`Import CSV completato: ${created} clienti importati.`);
      if (failed.length > 0) {
        setError(`Alcune righe non sono state importate: ${failed.slice(0, 4).join(' | ')}`);
      }
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setCsvImporting(false);
      setCsvImportCurrent('');
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  }

  async function openStats(customer: Customer) {
    setStatsOpen(true);
    setStatsCustomer(customer);
    setStats(null);
    setStatsError('');
    setStatsLoading(true);
    setStatsTab('details');
    try {
      const data = await api.getCustomerStats(customer.id);
      setStats(data);
    } catch (err) {
      setStatsError(humanizeError((err as Error).message));
    } finally {
      setStatsLoading(false);
    }
  }


  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) =>
      [row.name, row.city, row.province, row.phone, row.mobile, row.email, row.piva, row.fiscal_code]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [rows, search]);

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Clienti</h2>
          <p>Anagrafica clienti con dati fiscali e contatti.</p>
        </div>
        <div className="page-actions">
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden-file-input"
            onChange={(e) => importCsv(e.target.files?.[0] || null)}
          />
          <button type="button" className="ghost" onClick={() => csvInputRef.current?.click()} disabled={csvImporting}>
            {csvImporting ? 'Importazione...' : 'Importa CSV'}
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}
      {csvImporting && (
        <div className="card">
          <h3>Import clienti in corso</h3>
          <p className="muted">
            {csvImportCurrent ? `Cliente corrente: ${csvImportCurrent}` : 'Preparazione import...'}
          </p>
          <div className="progress-row">
            <span className="progress-label">Progresso</span>
            <span className="progress-value">
              {csvImportProcessed}/{csvImportTotal || '...'}
            </span>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{
                  width: `${csvImportTotal > 0 ? (csvImportProcessed / csvImportTotal) * 100 : 0}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h3>{editingId ? 'Modifica cliente' : 'Nuovo cliente'}</h3>
        <form className="form-grid" onSubmit={submit}>
          <label>
            <span className="field-label" data-tip="Ragione sociale o nome cliente">
              Nome
            </span>
            <input
              value={form.name}
              maxLength={120}
              onChange={(e) => updateField('name', sanitizeText(e.target.value, 120))}
              required
            />
          </label>
          <label>
            <span className="field-label" data-tip="Città principale del cliente">
              Città
            </span>
            <input
              value={form.city || ''}
              maxLength={80}
              onChange={(e) => updateField('city', sanitizeText(e.target.value, 80))}
            />
          </label>
          <label>
            <span className="field-label" data-tip="Indirizzo completo">
              Indirizzo
            </span>
            <input
              value={form.address || ''}
              maxLength={120}
              onChange={(e) => updateField('address', sanitizeText(e.target.value, 120))}
              placeholder="Via Roma 10"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Insegna commerciale del negozio">
              Insegna
            </span>
            <input
              value={form.store_signage || ''}
              maxLength={120}
              onChange={(e) => updateField('store_signage', sanitizeText(e.target.value, 120))}
              placeholder="Es. Boutique Rossi"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Sede legale del cliente">
              Sede legale
            </span>
            <input
              value={form.legal_address || ''}
              maxLength={120}
              onChange={(e) => updateField('legal_address', sanitizeText(e.target.value, 120))}
              placeholder="Via Verdi 12, Milano"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Punto vendita o sede operativa">
              Punto vendita
            </span>
            <input
              value={form.store_location || ''}
              maxLength={120}
              onChange={(e) => updateField('store_location', sanitizeText(e.target.value, 120))}
              placeholder="Corso Italia 22, Roma"
            />
          </label>
          <label>
            <span className="field-label" data-tip="CAP (5 cifre)">
              CAP
            </span>
            <input
              value={form.cap || ''}
              maxLength={5}
              inputMode="numeric"
              onChange={(e) => updateField('cap', sanitizeDigits(e.target.value, 5))}
              placeholder="20100"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Provincia (sigla)">
              Provincia
            </span>
            <input
              value={form.province || ''}
              maxLength={2}
              onChange={(e) => updateField('province', sanitizeCode(e.target.value, 2))}
              placeholder="MI"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Stato o Paese">
              Stato
            </span>
            <input
              value={form.state || ''}
              maxLength={60}
              onChange={(e) => updateField('state', sanitizeText(e.target.value, 60))}
              placeholder="Italia"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Metodo di pagamento prevalente">
              Metodo di pagamento
            </span>
            <select
              value={form.payment_method || ''}
              onChange={(e) => updateField('payment_method', e.target.value)}
            >
              <option value="">Seleziona metodo</option>
              {paymentMethodOptions.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label" data-tip="IBAN del cliente">
              IBAN
            </span>
            <input
              value={form.iban || ''}
              maxLength={34}
              onChange={(e) => updateField('iban', sanitizeCode(e.target.value, 34))}
              placeholder="IT00X0000000000000000000000"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Codice univoco per fatturazione elettronica">
              Codice Univoco
            </span>
            <input
              value={form.unique_code || ''}
              maxLength={7}
              onChange={(e) => updateField('unique_code', sanitizeCode(e.target.value, 7))}
              placeholder="ABC1234"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Cellulare">
              Cellulare
            </span>
            <input value={form.mobile || ''} onChange={(e) => updateField('mobile', e.target.value)} />
          </label>
          <label>
            <span className="field-label" data-tip="Codice Fiscale con controllo">
              Codice Fiscale
            </span>
            <input
              value={form.fiscal_code || ''}
              maxLength={16}
              onChange={(e) => updateField('fiscal_code', sanitizeCode(e.target.value, 16))}
              placeholder="RSSMRA80A01F205X"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Partita IVA del cliente">
              P.IVA
            </span>
            <input
              value={form.piva || ''}
              maxLength={11}
              inputMode="numeric"
              onChange={(e) => updateField('piva', sanitizeDigits(e.target.value, 11))}
            />
          </label>
          <label>
            <span className="field-label" data-tip="Posta certificata (PEC)">
              PEC
            </span>
            <input value={form.pec || ''} onChange={(e) => updateField('pec', e.target.value)} />
          </label>
          <label>
            <span className="field-label" data-tip="Email di riferimento">
              Email
            </span>
            <input value={form.email || ''} onChange={(e) => updateField('email', e.target.value)} />
          </label>
          <label>
            <span className="field-label" data-tip="Telefono principale">
              Telefono
            </span>
            <input value={form.phone || ''} onChange={(e) => updateField('phone', e.target.value)} />
          </label>
          <label>
            <span className="field-label" data-tip="Codice cliente (solo clienti Ragno)">
              CODICE CLIENTE (SOLO CLIENTI RAGNO)
            </span>
            <input
              value={form.customer_code || ''}
              maxLength={60}
              onChange={(e) => updateField('customer_code', sanitizeText(e.target.value, 60))}
            />
          </label>
          <div className="form-actions">
            <button type="submit">{editingId ? 'Salva' : 'Crea'}</button>
            <button type="button" className="ghost" onClick={resetForm}>
              Annulla
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <h3>Elenco clienti</h3>
        <div className="info-row">
          Clienti inseriti: <strong>{rows.length}</strong>
        </div>
        <div className="form-grid" style={{ marginBottom: '1rem' }}>
          <label>
            <span className="field-label">Cerca cliente</span>
            <input
              value={search}
              maxLength={120}
              onChange={(e) => setSearch(sanitizeText(e.target.value, 120))}
              placeholder="Nome, città, email, telefono, P.IVA..."
            />
          </label>
        </div>        <div className="table table--customers">
          <div className="table-row head">
            <span>Nome</span>
            <span>Città</span>
            <span>Provincia</span>
            <span>Telefono</span>
            <span>Cellulare</span>
            <span>Email</span>
            <span>Azioni</span>
          </div>
          {filteredRows.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">{rows.length === 0 ? 'Nessun cliente inserito' : 'Nessun cliente trovato'}</div>
              <div className="empty-subtitle">{rows.length === 0 ? 'Aggiungi il primo cliente per registrare ordini e appuntamenti.' : 'Modifica la ricerca per vedere altri clienti.'}</div>
            </div>
          )}
          {filteredRows.map((row) => (
            <div key={row.id} className="table-row">
              <span>{row.name}</span>
              <span>{row.city || '-'}</span>
              <span>{row.province || '-'}</span>
              <span>{row.phone || '-'}</span>
              <span>{row.mobile || '-'}</span>
              <span>{row.email || '-'}</span>
              <span className="table-actions">
                <button
                  className="ghost"
                  onClick={() => {
                    setForm({
                      name: row.name,
                      customer_code: row.customer_code || '',
                      city: row.city || '',
                      province: row.province || '',
                      cap: row.cap || '',
                      state: row.state || '',
                      store_signage: row.store_signage || '',
                      legal_address: row.legal_address || '',
                      store_location: row.store_location || '',
                      payment_method: row.payment_method || '',
                      address: row.address || '',
                      iban: row.iban || '',
                      unique_code: row.unique_code || '',
                      mobile: row.mobile || '',
                      fiscal_code: row.fiscal_code || '',
                      email: row.email || '',
                      phone: row.phone || '',
                      piva: row.piva || '',
                      pec: row.pec || '',
                    });
                    setEditingId(row.id);
                  }}
                >
                  Modifica
                </button>
                <button className="ghost" onClick={() => openStats(row)}>
                  Visualizza
                </button>
                <button
                  className="ghost danger"
                  onClick={async () => {
                    await api.deleteCustomer(row.id);
                    await load();
                    flashSuccess('Cliente eliminato');
                  }}
                >
                  Elimina
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
      {statsOpen && statsCustomer && (
        <div className="modal-backdrop" onClick={() => setStatsOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Statistiche cliente</h3>
                <p className="muted">{statsCustomer.name}</p>
              </div>
              <button className="ghost icon-button" onClick={() => setStatsOpen(false)} aria-label="Chiudi">
                ×
              </button>
            </div>

            <div className="modal-tabs">
              <button
                className={`modal-tab ${statsTab === 'details' ? 'active' : ''}`}
                onClick={() => setStatsTab('details')}
                type="button"
              >
                Dettagli azienda
              </button>
              <button
                className={`modal-tab ${statsTab === 'revenue' ? 'active' : ''}`}
                onClick={() => setStatsTab('revenue')}
                type="button"
              >
                Fatturato e Statistiche
              </button>
            </div>

            {statsLoading && <div className="muted">Caricamento...</div>}
            {statsError && <div className="error">{statsError}</div>}

            {statsTab === 'details' && (
              <div className="modal-grid">
                <div>
                  <div className="modal-label">Nome</div>
                  <div className="modal-value">{statsCustomer.name}</div>
                </div>
                <div>
                  <div className="modal-label">Codice cliente</div>
                  <div className="modal-value">{statsCustomer.customer_code || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Città</div>
                  <div className="modal-value">{statsCustomer.city || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Indirizzo</div>
                  <div className="modal-value">{statsCustomer.address || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Insegna</div>
                  <div className="modal-value">{statsCustomer.store_signage || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Sede legale</div>
                  <div className="modal-value">{statsCustomer.legal_address || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Punto vendita</div>
                  <div className="modal-value">{statsCustomer.store_location || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">CAP</div>
                  <div className="modal-value">{statsCustomer.cap || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Provincia</div>
                  <div className="modal-value">{statsCustomer.province || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Stato</div>
                  <div className="modal-value">{statsCustomer.state || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Metodo pagamento</div>
                  <div className="modal-value">{statsCustomer.payment_method || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Codice Univoco</div>
                  <div className="modal-value">{statsCustomer.unique_code || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">PEC</div>
                  <div className="modal-value">{statsCustomer.pec || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Email</div>
                  <div className="modal-value">{statsCustomer.email || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Telefono</div>
                  <div className="modal-value">{statsCustomer.phone || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Cellulare</div>
                  <div className="modal-value">{statsCustomer.mobile || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">IBAN</div>
                  <div className="modal-value">{statsCustomer.iban || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">Codice Fiscale</div>
                  <div className="modal-value">{statsCustomer.fiscal_code || '-'}</div>
                </div>
                <div>
                  <div className="modal-label">P.IVA</div>
                  <div className="modal-value">{statsCustomer.piva || '-'}</div>
                </div>
              </div>
            )}

            {stats && statsTab === 'revenue' && (
              <>
                <div className="config-summary">
                  <div>
                    <div className="config-label" title="Numero totale di ordini registrati per questo cliente">Ordini totali</div>
                    <div className="config-value">{stats.count}</div>
                  </div>
                  <div>
                    <div className="config-label" title="Somma di tutti gli ordini del cliente">Fatturato totale</div>
                    <div className="config-value">{formatCurrency(stats.total)}</div>
                  </div>
                  <div>
                    <div className="config-label" title="Somma ordini dell'anno corrente">Fatturato anno</div>
                    <div className="config-value">{formatCurrency(stats.yearTotal)}</div>
                  </div>
                  <div>
                    <div className="config-label" title="Somma ordini del mese corrente">Fatturato mese</div>
                    <div className="config-value">{formatCurrency(stats.monthTotal)}</div>
                  </div>
                  <div>
                    <div className="config-label" title="Fatturato totale diviso numero ordini">Ordine medio</div>
                    <div className="config-value">{formatCurrency(stats.average)}</div>
                  </div>
                </div>

                {stats.lastOrder && (
                  <div className="order-import-form">
                    <div className="config-label">Ultimo ordine</div>
                    <div className="config-value">
                      {stats.lastOrder.date.slice(0, 10)} · {formatCurrency(stats.lastOrder.total)} · {stats.lastOrder.mandating_company}
                    </div>
                  </div>
                )}

                <div className="card">
                  <h4>Aziende mandanti</h4>
                  <div className="list">
                    {stats.byCompany.length === 0 && <div className="muted">Nessun dato disponibile</div>}
                    {stats.byCompany.map((row) => (
                      <div key={row.name} className="list-row list-row--stacked">
                        <div className="list-row__header">
                          <span>{row.name}</span>
                          <strong>{formatCurrency(row.total)}</strong>
                        </div>
                        <div className="list-row__meta">
                          <div>
                            <div className="config-label" title="Fatturato del cliente su questa azienda nel mese corrente">
                              Mese
                            </div>
                            <div className="config-value">{formatCurrency(row.monthTotal)}</div>
                          </div>
                          <div>
                            <div className="config-label" title="Fatturato del cliente su questa azienda nell'anno corrente">
                              Anno
                            </div>
                            <div className="config-value">{formatCurrency(row.yearTotal)}</div>
                          </div>
                          <div>
                            <div className="config-label" title="Budget mensile impostato per questa azienda">
                              Budget
                            </div>
                            <div className="config-value">
                              {row.budget !== null ? formatCurrency(row.budget) : '-'}
                            </div>
                          </div>
                        </div>
                        <div className="progress-stack">
                          <div className="progress-row">
                            <span className="progress-label">Raggiunto budget</span>
                            <span className="progress-value">
                              {row.percentTotal !== null ? `${row.percentTotal.toFixed(1)}%` : '—'}
                            </span>
                            <div className="progress-bar">
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${Math.min(row.percentTotal ?? 0, 100)}%`,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}















