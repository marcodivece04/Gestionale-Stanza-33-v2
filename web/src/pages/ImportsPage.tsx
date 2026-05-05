import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { BrandLine, CompanyBrand, Customer, MandatingCompany, OrderImport, Season, SdiImport } from '../types';
import { humanizeError } from '../lib/errors';
import { formatCurrency } from '../components/Charts';
import { sanitizeText } from '../lib/inputs';

function formatDate(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('it-IT');
}

function formatDateInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().slice(0, 10);
}

function normalizeSeasonCode(value: string) {
  return String(value || '').replace(/\s+/g, '').toUpperCase();
}

type ApplyState = {
  customer_id: number | '';
  mandating_company_id: number | '';
  brand_id: number | '';
  line_id: number | '';
  season: string;
  total: string;
  date: string;
  notes: string;
};

const emptyApplyState: ApplyState = {
  customer_id: '',
  mandating_company_id: '',
  brand_id: '',
  line_id: '',
  season: '',
  total: '',
  date: '',
  notes: '',
};

export default function ImportsPage() {
  const [rows, setRows] = useState<SdiImport[]>([]);
  const [orderImports, setOrderImports] = useState<OrderImport[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [companies, setCompanies] = useState<MandatingCompany[]>([]);
  const [brands, setBrands] = useState<CompanyBrand[]>([]);
  const [lines, setLines] = useState<BrandLine[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [error, setError] = useState('');
  const [orderError, setOrderError] = useState('');
  const [activeImport, setActiveImport] = useState<OrderImport | null>(null);
  const [applyState, setApplyState] = useState<ApplyState>(emptyApplyState);
  const [applyLoading, setApplyLoading] = useState(false);
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [seasonForm, setSeasonForm] = useState({ code: '', description: '' });
  const [seasonError, setSeasonError] = useState('');
  const seasonOptions = useMemo(() => seasons, [seasons]);

  useEffect(() => {
    api.listSdiImports()
      .then(setRows)
      .catch((err) => setError(humanizeError((err as Error).message)));
    api.listOrderImports()
      .then(setOrderImports)
      .catch((err) => setOrderError(humanizeError((err as Error).message)));
    api.listCustomers()
      .then(setCustomers)
      .catch(() => null);
    api.listMandatingCompanies()
      .then(setCompanies)
      .catch(() => null);
    api.listSeasons()
      .then(setSeasons)
      .catch(() => null);
  }, []);

  async function loadBrands(companyId: number) {
    if (!companyId) {
      setBrands([]);
      setLines([]);
      return;
    }
    try {
      const data = await api.listCompanyBrands(companyId);
      setBrands(data);
      setLines([]);
    } catch {
      setBrands([]);
      setLines([]);
    }
  }

  async function loadLines(brandId: number) {
    if (!brandId) {
      setLines([]);
      return;
    }
    try {
      const data = await api.listBrandLines(brandId);
      setLines(data);
    } catch {
      setLines([]);
    }
  }

  const activeLabel = useMemo(() => {
    if (!activeImport) return '';
    return activeImport.subject || activeImport.filename;
  }, [activeImport]);

  const openApply = (row: OrderImport) => {
    setActiveImport(row);
    setApplyState({
      customer_id: '',
      mandating_company_id: '',
      brand_id: '',
      line_id: '',
      season: '',
      total: row.detected_total ? String(row.detected_total) : '',
      date: row.detected_date ? formatDateInput(row.detected_date) : '',
      notes: row.filename,
    });
    setBrands([]);
    setLines([]);
  };

  const closeApply = () => {
    setActiveImport(null);
    setApplyState(emptyApplyState);
    setOrderError('');
    setBrands([]);
    setLines([]);
  };

  const handleApply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeImport) return;
    if (!applyState.customer_id || !applyState.mandating_company_id) {
      setOrderError('Seleziona cliente e azienda mandante.');
      return;
    }
    if (!applyState.brand_id || !applyState.line_id) {
      setOrderError('Seleziona marchio e linea.');
      return;
    }
    if (!applyState.season) {
      setOrderError('Seleziona la stagione.');
      return;
    }
    if (!applyState.total || !applyState.date) {
      setOrderError('Inserisci totale e data.');
      return;
    }
    setApplyLoading(true);
    setOrderError('');
    try {
      await api.applyOrderImport(activeImport.id, {
        customer_id: Number(applyState.customer_id),
        mandating_company_id: Number(applyState.mandating_company_id),
        brand_id: Number(applyState.brand_id),
        line_id: Number(applyState.line_id),
        season: applyState.season,
        total: Number(applyState.total.replace(',', '.')),
        date: applyState.date,
        notes: applyState.notes || undefined,
      });
      const updated = await api.listOrderImports();
      setOrderImports(updated);
      closeApply();
    } catch (err) {
      setOrderError(humanizeError((err as Error).message));
    } finally {
      setApplyLoading(false);
    }
  };

  async function createSeason() {
    setSeasonError('');
    const code = normalizeSeasonCode(seasonForm.code);
    if (code.length < 2) {
      setSeasonError('Inserisci un codice stagione valido.');
      return;
    }
    try {
      const created = await api.createSeason({
        code,
        description: seasonForm.description.trim() || undefined,
      });
      setSeasons((prev) => [...prev, created].sort((a, b) => a.code.localeCompare(b.code)));
      setApplyState((prev) => ({ ...prev, season: created.code }));
      setSeasonForm({ code: '', description: '' });
      setSeasonModalOpen(false);
    } catch (err) {
      setSeasonError(humanizeError((err as Error).message));
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Importazioni</h2>
          <p>Log e correzioni per importazioni automatiche.</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="card">
        <h3>Importazioni SdI</h3>
        <div className="table table--sdi-imports">
          <div className="table-row head">
            <span>Provider</span>
            <span>ID sorgente</span>
            <span>Stato</span>
            <span>Ricevuta</span>
            <span>Creata</span>
            <span>Messaggio</span>
          </div>
          {rows.map((row) => (
            <div key={row.id} className="table-row">
              <span>{row.provider}</span>
              <span>{row.source_id}</span>
              <span>{row.status}</span>
              <span>{formatDate(row.received_at)}</span>
              <span>{formatDate(row.created_at)}</span>
              <span>{row.message || '-'}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3>Importazioni Ordini</h3>
            <p className="card-note">Ordini letti da email o cartella monitorata.</p>
          </div>
          {activeImport && (
            <button type="button" className="ghost" onClick={closeApply}>
              Chiudi
            </button>
          )}
        </div>

        {orderError && <div className="error">{orderError}</div>}

        {activeImport && (
          <form className="order-import-form" onSubmit={handleApply}>
            <div className="form-grid">
              <label>
                Ordine
                <input value={activeLabel} disabled />
              </label>
              <label>
                Cliente
                <select
                  value={applyState.customer_id}
                  onChange={(event) =>
                    setApplyState((prev) => ({ ...prev, customer_id: Number(event.target.value) || '' }))
                  }
                >
                  <option value="">Seleziona...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Azienda mandante
                <select
                  value={applyState.mandating_company_id}
                  onChange={(event) => {
                    const companyId = Number(event.target.value) || '';
                    setApplyState((prev) => ({
                      ...prev,
                      mandating_company_id: companyId,
                      brand_id: '',
                      line_id: '',
                    }));
                    if (companyId) {
                      loadBrands(Number(companyId));
                    } else {
                      setBrands([]);
                      setLines([]);
                    }
                  }}
                >
                  <option value="">Seleziona...</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Marchio
                <select
                  value={applyState.brand_id}
                  onChange={(event) => {
                    const brandId = Number(event.target.value) || '';
                    setApplyState((prev) => ({
                      ...prev,
                      brand_id: brandId,
                      line_id: '',
                    }));
                    if (brandId) {
                      loadLines(Number(brandId));
                    } else {
                      setLines([]);
                    }
                  }}
                >
                  <option value="">Seleziona...</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Linea
                <select
                  value={applyState.line_id}
                  onChange={(event) =>
                    setApplyState((prev) => ({
                      ...prev,
                      line_id: Number(event.target.value) || '',
                    }))
                  }
                >
                  <option value="">Seleziona...</option>
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <div className="field-label-row">
                  <span>Stagione</span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      setSeasonError('');
                      setSeasonModalOpen(true);
                    }}
                  >
                    Crea stagione
                  </button>
                </div>
                <select
                  value={applyState.season}
                  onChange={(event) =>
                    setApplyState((prev) => ({ ...prev, season: event.target.value }))
                  }
                >
                  <option value="">Seleziona...</option>
                  {seasonOptions.map((season) => (
                    <option key={season.id} value={season.code}>
                      {season.code}{season.description ? ` · ${season.description}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Totale
                <input
                  value={applyState.total}
                  onChange={(event) => setApplyState((prev) => ({ ...prev, total: event.target.value }))}
                />
              </label>
              <label>
                Data
                <input
                  type="date"
                  value={applyState.date}
                  onChange={(event) => setApplyState((prev) => ({ ...prev, date: event.target.value }))}
                />
              </label>
              <label>
                Note
                <input
                  value={applyState.notes}
                  onChange={(event) => setApplyState((prev) => ({ ...prev, notes: event.target.value }))}
                />
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="primary" disabled={applyLoading}>
                {applyLoading ? 'Salvataggio...' : 'Crea ordine'}
              </button>
            </div>
          </form>
        )}

        <div className="table table--order-imports">
          <div className="table-row head">
            <span>File</span>
            <span>Cliente</span>
            <span>Azienda</span>
            <span>Totale</span>
            <span>Data</span>
            <span>Stato</span>
            <span>Azioni</span>
          </div>
          {orderImports.map((row) => (
            <div key={row.id} className="table-row">
              <span>{row.subject || row.filename}</span>
              <span>{row.detected_customer || '-'}</span>
              <span>{row.detected_mandating_company || '-'}</span>
              <span>{row.detected_total ? formatCurrency(row.detected_total) : '-'}</span>
              <span>{row.detected_date ? formatDate(row.detected_date) : '-'}</span>
              <span>{row.status}</span>
              <span className="row-actions">
                {row.status !== 'CREATED' ? (
                  <button type="button" className="ghost" onClick={() => openApply(row)}>
                    Completa
                  </button>
                ) : (
                  <span className="muted">Creato</span>
                )}
              </span>
            </div>
          ))}
          {orderImports.length === 0 && (
            <div className="empty-state">Nessuna importazione ordini.</div>
          )}
        </div>
      </div>

      {seasonModalOpen && (
        <div className="modal-backdrop" onClick={() => setSeasonModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Crea stagione</h3>
              <button className="ghost" type="button" onClick={() => setSeasonModalOpen(false)}>
                Chiudi
              </button>
            </div>
            {seasonError && <div className="error">{seasonError}</div>}
            <div className="form-grid">
              <label>
                Codice
                <input
                  value={seasonForm.code}
                  maxLength={8}
                  onChange={(e) => setSeasonForm((prev) => ({ ...prev, code: sanitizeText(e.target.value, 8) }))}
                  placeholder="Es. AI25"
                />
              </label>
              <label>
                Descrizione
                <input
                  value={seasonForm.description}
                  maxLength={120}
                  onChange={(e) => setSeasonForm((prev) => ({ ...prev, description: sanitizeText(e.target.value, 120) }))}
                  placeholder="Es. Autunno/Inverno 2025"
                />
              </label>
            </div>
            <div className="form-actions">
              <button type="button" onClick={createSeason}>Crea</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
