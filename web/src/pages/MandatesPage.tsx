import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { BrandLine, CompanyBrand, Customer, Mandate, MandatingCompany } from '../types';
import { humanizeError } from '../lib/errors';
import { isValidPiva, isValidSdiCode, sanitizeCode, sanitizeDigits, sanitizeText } from '../lib/inputs';

const emptyMandate = {
  customer_id: 0,
  mandating_company_id: 0,
  code: '',
  start_date: '',
  end_date: '',
  notes: '',
};

const emptyCompany = {
  name: '',
  address: '',
  legal_address: '',
  operational_address: '',
  city: '',
  province: '',
  email: '',
  phone: '',
  piva: '',
  pec: '',
  unique_code: '',
  commission_rate: '',
  budget: '',
  notes: '',
};

function stripMoneyInput(value: string) {
  return String(value || '').replace(/[^\d]/g, '');
}

function formatMoneyInput(value: string) {
  const digits = stripMoneyInput(value);
  if (!digits) return '';
  const num = Number(digits);
  return Number.isFinite(num)
    ? num.toLocaleString('it-IT', { maximumFractionDigits: 0 })
    : '';
}

export default function MandatesPage() {
  const [rows, setRows] = useState<Mandate[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [companies, setCompanies] = useState<MandatingCompany[]>([]);
  const [companyForm, setCompanyForm] = useState({ ...emptyCompany });
  const [editingCompanyId, setEditingCompanyId] = useState<number | null>(null);
  const [viewCompany, setViewCompany] = useState<MandatingCompany | null>(null);
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [brandCompany, setBrandCompany] = useState<MandatingCompany | null>(null);
  const [brands, setBrands] = useState<CompanyBrand[]>([]);
  const [lines, setLines] = useState<BrandLine[]>([]);
  const [activeBrandId, setActiveBrandId] = useState<number | null>(null);
  const [brandName, setBrandName] = useState('');
  const [lineName, setLineName] = useState('');
  const [brandError, setBrandError] = useState('');
  const [mandateType, setMandateType] = useState<'Monomandatario' | 'Plurimandatario' | ''>('');
  const [form, setForm] = useState({ ...emptyMandate });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const successTimer = useRef<number | null>(null);

  async function load() {
    const [mandateData, customerData, companyData, mandateSetting] = await Promise.all([
      api.listMandates(),
      api.listCustomers(),
      api.listMandatingCompanies(),
      api.getSetting('mandate_type').catch(() => ({ key: 'mandate_type', value: '' })),
    ]);
    setRows(mandateData);
    setCustomers(customerData);
    setCompanies(companyData);
    setMandateType((mandateSetting.value as any) || '');
  }

  useEffect(() => {
    load().catch((err) => setError(humanizeError((err as Error).message)));
  }, []);

  function resetCompanyForm() {
    setCompanyForm({ ...emptyCompany });
    setEditingCompanyId(null);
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

  function updateField<K extends keyof typeof form>(key: K, value: string | number) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateCompanyField<K extends keyof typeof companyForm>(key: K, value: string) {
    setCompanyForm((prev) => ({ ...prev, [key]: value }));
  }

  async function openBrandManager(company: MandatingCompany) {
    setBrandCompany(company);
    setBrandModalOpen(true);
    setBrandError('');
    setBrandName('');
    setLineName('');
    setActiveBrandId(null);
    try {
      const data = await api.listCompanyBrands(company.id);
      setBrands(data);
      setLines([]);
      if (data.length === 1) {
        loadLines(data[0].id);
      }
    } catch {
      setBrands([]);
      setLines([]);
    }
  }

  async function loadLines(brandId: number) {
    setActiveBrandId(brandId);
    setLineName('');
    try {
      const data = await api.listBrandLines(brandId);
      setLines(data);
    } catch {
      setLines([]);
    }
  }

  async function addBrand() {
    if (!brandCompany) return;
    const name = brandName.trim();
    if (!name) {
      setBrandError('Inserisci un nome marchio.');
      return;
    }
    try {
      const created = await api.createCompanyBrand(brandCompany.id, { name });
      const updated = [...brands.filter((b) => b.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name));
      setBrands(updated);
      setBrandName('');
      setBrandError('');
      await loadLines(created.id);
    } catch (err) {
      setBrandError(humanizeError((err as Error).message));
    }
  }

  async function addLine() {
    if (!activeBrandId) {
      setBrandError('Seleziona un marchio.');
      return;
    }
    const name = lineName.trim();
    if (!name) {
      setBrandError('Inserisci un nome linea.');
      return;
    }
    try {
      const created = await api.createBrandLine(activeBrandId, { name });
      const updated = [...lines.filter((l) => l.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name));
      setLines(updated);
      setLineName('');
      setBrandError('');
    } catch (err) {
      setBrandError(humanizeError((err as Error).message));
    }
  }

  async function submitCompany(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (mandateType === 'Monomandatario' && companies.length >= 1 && !editingCompanyId) {
      setError('Sei monomandatario: puoi inserire una sola azienda mandante');
      return;
    }
    try {
      const commissionRate =
        companyForm.commission_rate.trim() === ''
          ? null
          : Number(companyForm.commission_rate.replace(',', '.'));
      const budget =
        stripMoneyInput(companyForm.budget) === ''
          ? null
          : Number(stripMoneyInput(companyForm.budget));
      const companyPayload = {
        name: companyForm.name,
        address: companyForm.address,
        city: companyForm.city,
        province: companyForm.province,
        email: companyForm.email,
        phone: companyForm.phone,
        piva: companyForm.piva,
        pec: companyForm.pec,
        unique_code: companyForm.unique_code,
        commission_rate: Number.isFinite(commissionRate) ? commissionRate : null,
        budget: Number.isFinite(budget) ? budget : null,
        notes: companyForm.notes,
      };
      if (companyForm.piva && !isValidPiva(companyForm.piva)) {
        setError('La Partita IVA deve avere 11 cifre.');
        return;
      }
      if (companyForm.unique_code && !isValidSdiCode(companyForm.unique_code)) {
        setError('Il Codice Univoco deve avere 6 o 7 caratteri alfanumerici.');
        return;
      }
      if (editingCompanyId) {
        await api.updateMandatingCompany(editingCompanyId, companyPayload);
        flashSuccess('Azienda aggiornata');
      } else {
        await api.createMandatingCompany(companyPayload);
        flashSuccess('Azienda creata');
      }
      resetCompanyForm();
      await load();
    } catch (err) {
      const message = (err as Error).message || '';
      if (message.includes('Azienda mandante già presente')) {
        setError('Azienda già inserita');
      } else {
        setError(humanizeError(message, { entity: 'Azienda' }));
      }
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.customer_id) {
      setError('Seleziona un cliente');
      return;
    }
    if (!form.mandating_company_id) {
      setError('Seleziona una azienda mandante');
      return;
    }
    try {
      const payload = {
        customer_id: Number(form.customer_id),
        mandating_company_id: Number(form.mandating_company_id),
        code: form.code,
        start_date: form.start_date,
        end_date: form.end_date,
        notes: form.notes,
      };
      if (editingId) {
        await api.updateMandate(editingId, payload);
      } else {
        await api.createMandate(payload);
      }
      setForm({ ...emptyMandate });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(humanizeError((err as Error).message));
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Aziende Mandanti</h2>
          <p>Gestione aziende mandanti, date e note operative.</p>
        </div>
      </header>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}

      <div className="card">
        <h3>{editingCompanyId ? 'Modifica azienda mandante' : 'Nuova azienda mandante'}</h3>
        {mandateType === 'Monomandatario' && companies.length >= 1 && !editingCompanyId ? (
          <div className="info-row">Sei monomandatario: puoi inserire una sola azienda mandante.</div>
        ) : (
          <form className="form-grid" onSubmit={submitCompany}>
          <label>
            <span className="field-label" data-tip="Ragione sociale dell’azienda mandante">
              Azienda mandante
            </span>
            <input
              value={companyForm.name}
              maxLength={120}
              onChange={(e) => updateCompanyField('name', sanitizeText(e.target.value, 120))}
              placeholder="Es. Azienda Alpha S.p.A."
              required
            />
          </label>
          <label>
            <span className="field-label" data-tip="Partita IVA dell’azienda">
              P.IVA
            </span>
            <input
              value={companyForm.piva}
              maxLength={11}
              inputMode="numeric"
              onChange={(e) => updateCompanyField('piva', sanitizeDigits(e.target.value, 11))}
              placeholder="12345678901"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Codice univoco per la fatturazione elettronica">
              Codice univoco
            </span>
            <input
              value={companyForm.unique_code}
              maxLength={7}
              onChange={(e) => updateCompanyField('unique_code', sanitizeCode(e.target.value, 7))}
              placeholder="ABC1234"
            />
          </label>
          <label>
            <span className="field-label" data-tip="PEC ufficiale dell’azienda">
              PEC
            </span>
            <input
              value={companyForm.pec}
              onChange={(e) => updateCompanyField('pec', e.target.value)}
              placeholder="pec@azienda.it"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Email di contatto generale">
              Email
            </span>
            <input
              value={companyForm.email}
              onChange={(e) => updateCompanyField('email', e.target.value)}
              placeholder="info@azienda.it"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Numero di telefono principale">
              Telefono
            </span>
            <input
              value={companyForm.phone}
              onChange={(e) => updateCompanyField('phone', e.target.value)}
              placeholder="+39 02 000000"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Indirizzo legale o operativo dell’azienda">
              Via / Indirizzo
            </span>
            <input
              value={companyForm.address}
              maxLength={120}
              onChange={(e) => updateCompanyField('address', sanitizeText(e.target.value, 120))}
              placeholder="Via Roma 10"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Sede legale dell’azienda mandante">
              Sede legale
            </span>
            <input
              value={companyForm.legal_address}
              maxLength={120}
              onChange={(e) => updateCompanyField('legal_address', sanitizeText(e.target.value, 120))}
              placeholder="Via Verdi 12, Milano"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Sede operativa o punto vendita">
              Sede operativa
            </span>
            <input
              value={companyForm.operational_address}
              maxLength={120}
              onChange={(e) => updateCompanyField('operational_address', sanitizeText(e.target.value, 120))}
              placeholder="Corso Italia 22, Roma"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Città di riferimento dell’azienda">
              Città
            </span>
            <input
              value={companyForm.city}
              maxLength={80}
              onChange={(e) => updateCompanyField('city', sanitizeText(e.target.value, 80))}
              placeholder="Milano"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Provincia (sigla)">
              Provincia
            </span>
            <input
              value={companyForm.province}
              maxLength={2}
              onChange={(e) => updateCompanyField('province', sanitizeCode(e.target.value, 2))}
              placeholder="MI"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Percentuale di provvigione prevista dal mandato">
              Provvigione (%)
            </span>
            <input
              type="number"
              step="0.1"
              value={companyForm.commission_rate}
              onChange={(e) => updateCompanyField('commission_rate', e.target.value)}
              placeholder="8.0"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Budget previsto per questa azienda">
              Budget
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={companyForm.budget}
              onChange={(e) => updateCompanyField('budget', formatMoneyInput(e.target.value))}
              placeholder="50000"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Note interne o dettagli operativi">
              Note
            </span>
            <input
              value={companyForm.notes}
              maxLength={200}
              onChange={(e) => updateCompanyField('notes', sanitizeText(e.target.value, 200))}
            />
          </label>
          <div className="form-actions">
            <button type="submit">{editingCompanyId ? 'Salva' : 'Crea'}</button>
            <button
              type="button"
              className="ghost"
              onClick={resetCompanyForm}
            >
              Annulla
            </button>
          </div>
        </form>
        )}
      </div>

      <div className="card">
        <h3>Elenco aziende mandanti</h3>
        <div className="table table--mandating">
          <div className="table-row head">
            <span>Azienda</span>
            <span>Via</span>
            <span>Città</span>
            <span>Provincia</span>
            <span>P.IVA</span>
            <span>Azioni</span>
          </div>
          {companies.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">Nessuna azienda mandante</div>
              <div className="empty-subtitle">Aggiungi la prima azienda per poter inserire ordini.</div>
            </div>
          )}
          {companies.map((row) => (
            <div key={row.id} className="table-row">
              <span>{row.name}</span>
              <span>{row.address || '-'}</span>
              <span>{row.city || '-'}</span>
              <span>{row.province || '-'}</span>
              <span>{row.piva || '-'}</span>
              <span className="table-actions">
                <button
                  className="ghost"
                  onClick={() => openBrandManager(row)}
                >
                  Marchi/Linee
                </button>
                <button
                  className="ghost"
                  onClick={() => setViewCompany(row)}
                >
                  Visualizza
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    setCompanyForm({
                      name: row.name,
                      address: row.address || '',
                      legal_address: row.legal_address || '',
                      operational_address: row.operational_address || '',
                      city: row.city || '',
                      province: row.province || '',
                      email: row.email || '',
                      phone: row.phone || '',
                      piva: row.piva || '',
                      pec: row.pec || '',
                      unique_code: row.unique_code || '',
                      commission_rate: row.commission_rate ? String(row.commission_rate) : '',
                      budget: row.budget ? String(row.budget) : '',
                      notes: row.notes || '',
                    });
                    setEditingCompanyId(row.id);
                  }}
                >
                  Modifica
                </button>
                <button
                  className="ghost danger"
                  onClick={async () => {
                    await api.deleteMandatingCompany(row.id);
                    await load();
                    flashSuccess('Azienda eliminata');
                  }}
                >
                  Elimina
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>

      {viewCompany && (
        <div className="modal-backdrop" onClick={() => setViewCompany(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Scheda azienda mandante</h3>
              <button className="ghost" type="button" onClick={() => setViewCompany(null)}>
                Chiudi
              </button>
            </div>
            <div className="modal-grid">
              <div>
                <label>Nome</label>
                <div className="modal-value">{viewCompany.name}</div>
              </div>
              <div>
                <label>Codice Univoco</label>
                <div className="modal-value">{viewCompany.unique_code || '-'}</div>
              </div>
              <div>
                <label>P.IVA</label>
                <div className="modal-value">{viewCompany.piva || '-'}</div>
              </div>
              <div>
                <label>PEC</label>
                <div className="modal-value">{viewCompany.pec || '-'}</div>
              </div>
              <div>
                <label>Via / Indirizzo</label>
                <div className="modal-value">{viewCompany.address || '-'}</div>
              </div>
              <div>
                <label>Sede legale</label>
                <div className="modal-value">{viewCompany.legal_address || '-'}</div>
              </div>
              <div>
                <label>Sede operativa</label>
                <div className="modal-value">{viewCompany.operational_address || '-'}</div>
              </div>
              <div>
                <label>Città</label>
                <div className="modal-value">{viewCompany.city || '-'}</div>
              </div>
              <div>
                <label>Provincia</label>
                <div className="modal-value">{viewCompany.province || '-'}</div>
              </div>
              <div>
                <label>Email</label>
                <div className="modal-value">{viewCompany.email || '-'}</div>
              </div>
              <div>
                <label>Telefono</label>
                <div className="modal-value">{viewCompany.phone || '-'}</div>
              </div>
              <div>
                <label>Budget</label>
                <div className="modal-value">{viewCompany.budget ?? '-'}</div>
              </div>
              <div className="modal-span">
                <label>Note</label>
                <div className="modal-value">{viewCompany.notes || '-'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {brandModalOpen && brandCompany && (
        <div className="modal-backdrop" onClick={() => setBrandModalOpen(false)}>
          <div className="modal-card brand-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Marchi e Linee</h3>
                <p className="muted">{brandCompany.name}</p>
              </div>
              <button className="ghost" type="button" onClick={() => setBrandModalOpen(false)}>
                Chiudi
              </button>
            </div>
            {brandError && <div className="error">{brandError}</div>}
            <div className="brand-grid">
              <div>
                <div className="modal-label">Marchi</div>
                <div className="list">
                  {brands.length === 0 && <div className="muted">Nessun marchio.</div>}
                  {brands.map((brand) => (
                    <div key={brand.id} className={`brand-row ${activeBrandId === brand.id ? 'active' : ''}`}>
                      <button type="button" className="ghost" onClick={() => loadLines(brand.id)}>
                        {brand.name}
                      </button>
                      <button
                        type="button"
                        className="ghost danger"
                        onClick={async () => {
                          await api.deleteCompanyBrand(brandCompany.id, brand.id);
                          const updated = brands.filter((b) => b.id !== brand.id);
                          setBrands(updated);
                          if (activeBrandId === brand.id) {
                            setActiveBrandId(null);
                            setLines([]);
                          }
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
                <div className="brand-add">
                  <input
                    placeholder="Nuovo marchio"
                    value={brandName}
                    onChange={(e) => setBrandName(sanitizeText(e.target.value, 60))}
                  />
                  <button type="button" onClick={addBrand}>Aggiungi</button>
                </div>
              </div>
              <div>
                <div className="modal-label">Linee</div>
                <div className="list">
                  {!activeBrandId && <div className="muted">Seleziona un marchio.</div>}
                  {activeBrandId && lines.length === 0 && <div className="muted">Nessuna linea.</div>}
                  {lines.map((line) => (
                    <div key={line.id} className="brand-row">
                      <span>{line.name}</span>
                      <button
                        type="button"
                        className="ghost danger"
                        onClick={async () => {
                          await api.deleteBrandLine(line.brand_id, line.id);
                          setLines((prev) => prev.filter((l) => l.id !== line.id));
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
                <div className="brand-add">
                  <input
                    placeholder="Nuova linea"
                    value={lineName}
                    onChange={(e) => setLineName(sanitizeText(e.target.value, 60))}
                    disabled={!activeBrandId}
                  />
                  <button type="button" onClick={addLine} disabled={!activeBrandId}>Aggiungi</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </section>
  );
}


