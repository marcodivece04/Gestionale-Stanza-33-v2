import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type { Agent, BrandLine, CompanyBrand, Customer, MandatingCompany, Order, RagnoPreviewRow, Season } from '../types';
import { formatCurrency } from '../components/Charts';
import { humanizeError } from '../lib/errors';
import { sanitizeText } from '../lib/inputs';
import agentxLogo from '../assets/agentx-logo.png';
import * as XLSX from 'xlsx';

const emptyOrder = {
  customer_id: 0,
  mandating_company_id: 0,
  brand_id: 0,
  line_id: 0,
  agent_id: 0,
  order_number: '',
  linea: '',
  season: '',
  date: '',
  total: '',
  quantity: 1,
  notes: '',
  status: 'CLOSED',
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function parseMoney(value: string) {
  const raw = String(value || '').trim();
  const cleaned = raw.replace(/[^\d,.-]/g, '');
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let normalized = cleaned;
  if (hasComma && hasDot) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (hasDot && !hasComma) {
    const lastDot = cleaned.lastIndexOf('.');
    const decimals = cleaned.length - lastDot - 1;
    if (decimals === 3) {
      normalized = cleaned.replace(/\./g, '');
    }
  } else if (hasComma) {
    normalized = cleaned.replace(',', '.');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

function formatMoney(value: string | number) {
  if (value === '') return '';
  const num = typeof value === 'number' ? value : parseMoney(value);
  return num.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatMoneyInput(value: string) {
  const digits = String(value || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  const num = Number(digits);
  return Number.isFinite(num)
    ? num.toLocaleString('it-IT', { maximumFractionDigits: 0 })
    : '';
}

function normalizeDateInput(value: string) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const match = raw.match(/^(\d{2})[\/.-](\d{2})[\/.-](\d{4})$/);
  if (match) {
    const [, dd, mm, yyyy] = match;
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

function formatDateDisplay(value: string) {
  if (!value) return '';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  const [, yyyy, mm, dd] = match;
  return `${dd}/${mm}/${yyyy}`;
}

function isValidDisplayDate(value: string) {
  const match = String(value || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;
  const [, ddStr, mmStr, yyyyStr] = match;
  const dd = Number(ddStr);
  const mm = Number(mmStr);
  const yyyy = Number(yyyyStr);
  if (!yyyy || mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
  const dt = new Date(yyyy, mm - 1, dd);
  return dt.getFullYear() === yyyy && dt.getMonth() === mm - 1 && dt.getDate() === dd;
}

function renderStatus(value: string) {
  switch (value) {
    case 'CLOSED':
      return 'Confermato';
    case 'CANCELED':
      return 'Annullato';
    case 'OPEN':
      return 'Aperto';
    default:
      return value;
  }
}

function statusBadge(value: string) {
  const label = renderStatus(value);
  const tone =
    value === 'CLOSED' ? 'badge--success' :
    value === 'OPEN' ? 'badge--info' :
    value === 'CANCELED' ? 'badge--danger' :
    'badge--muted';
  return <span className={`badge ${tone}`}>{label}</span>;
}

function normalizeSeasonCode(value: string) {
  return String(value || '').replace(/\s+/g, '').toUpperCase();
}

function detectSeasonFromFilename(name: string) {
  return String(name || '').toUpperCase().match(/(FW|SS)\d{2}/)?.[0] || '';
}

function fileDateIso(file: File) {
  const value = file.lastModified ? new Date(file.lastModified) : new Date();
  return value.toISOString().slice(0, 10);
}

function seasonChoicesForYear(year: number) {
  const yy = String(year).slice(-2);
  return [`SS${yy}`, `FW${yy}`];
}

function parseRagnoRowsFromFixedColumns(sheet: XLSX.WorkSheet): RagnoPreviewRow[] {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  const out: RagnoPreviewRow[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i] as unknown[];
    const codeRaw = String(row[0] ?? '').trim();
    const nameRaw = String(row[1] ?? '').trim();
    const qtyRaw = String(row[2] ?? '').trim();
    const totalRaw = String(row[5] ?? '').trim();
    const customer_code = codeRaw.replace(/\D+/g, '').slice(0, 6);
    const customer_name = nameRaw;
    const quantity = Math.round(parseMoney(qtyRaw));
    const total = parseMoney(totalRaw);
    if (!customer_name || total <= 0) continue;
    out.push({
      customer_code,
      customer_name,
      quantity: quantity > 0 ? quantity : 1,
      total,
      linea: '',
    });
  }
  return out;
}

export default function OrdersPage() {
  const [rows, setRows] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [companies, setCompanies] = useState<MandatingCompany[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [brands, setBrands] = useState<CompanyBrand[]>([]);
  const [lines, setLines] = useState<BrandLine[]>([]);
  const [form, setForm] = useState({ ...emptyOrder, date: todayIso() });
  const [dateDraft, setDateDraft] = useState(formatDateDisplay(todayIso()));
  const [editingId, setEditingId] = useState<number | null>(null);
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [mandateType, setMandateType] = useState<'Monomandatario' | 'Plurimandatario' | ''>('');
  const [multiAgentsEnabled, setMultiAgentsEnabled] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [companyQuery, setCompanyQuery] = useState('');
  const [customerOpen, setCustomerOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [seasonFilter, setSeasonFilter] = useState('all');
  const [customerFilter, setCustomerFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [lineFilter, setLineFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const successTimer = useRef<number | null>(null);
  const datePickerRef = useRef<HTMLInputElement | null>(null);
  const ragnoInputRef = useRef<HTMLInputElement | null>(null);
  const [seasonModalOpen, setSeasonModalOpen] = useState(false);
  const [seasonForm, setSeasonForm] = useState({ code: '', description: '' });
  const [seasonError, setSeasonError] = useState('');
  const [ragnoImporting, setRagnoImporting] = useState(false);
  const [ragnoSetupOpen, setRagnoSetupOpen] = useState(false);
  const [ragnoPendingFile, setRagnoPendingFile] = useState<File | null>(null);
  const [ragnoPreviewRows, setRagnoPreviewRows] = useState<RagnoPreviewRow[]>([]);
  const [ragnoSeason, setRagnoSeason] = useState('');
  const [ragnoAgentId, setRagnoAgentId] = useState<number>(0);
  const [ragnoGlobalNote, setRagnoGlobalNote] = useState('');
  const currentYear = useMemo(() => {
    const fromForm = Number(String(form.date || '').slice(0, 4));
    return Number.isFinite(fromForm) && fromForm > 2000 ? fromForm : new Date().getFullYear();
  }, [form.date]);
  const ragnoSeasonChoices = useMemo(() => seasonChoicesForYear(currentYear), [currentYear]);
  const nextProgressive = useMemo(() => {
    if (!rows.length) return 1;
    const max = rows.reduce((acc, row) => {
      const value = Number(row.progressive_number || 0);
      return value > acc ? value : acc;
    }, 0);
    return max + 1;
  }, [rows]);

  async function load() {
    const [orderData, customerData, companyData, seasonData, mandateSetting, multiSetting] = await Promise.all([
      api.listOrders(),
      api.listCustomers(),
      api.listMandatingCompanies(),
      api.listSeasons().catch(() => []),
      api.getSetting('mandate_type').catch(() => ({ key: 'mandate_type', value: '' })),
      api.getSetting('multi_agents_enabled').catch(() => ({ key: 'multi_agents_enabled', value: '' })),
    ]);
    setRows(orderData);
    setCustomers(customerData);
    setCompanies(companyData);
    setSeasons(seasonData);
    setBrands([]);
    setLines([]);
    setMandateType((mandateSetting.value as any) || '');
    const enabled = String(multiSetting.value || '').trim() === 'true';
    setMultiAgentsEnabled(enabled);
    if (enabled) {
      const agentData = await api.listAgents();
      setAgents(agentData);
    } else {
      setAgents([]);
    }
  }

  useEffect(() => {
    load().catch((err) => setError(humanizeError((err as Error).message)));
  }, []);

  useEffect(() => {
    setDateDraft(formatDateDisplay(form.date || ''));
  }, [form.date]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled: boolean }>).detail;
      const enabled = Boolean(detail?.enabled);
      setMultiAgentsEnabled(enabled);
      if (enabled) {
        api.listAgents().then(setAgents).catch(() => setAgents([]));
      } else {
        setAgents([]);
        setForm((prev) => ({ ...prev, agent_id: 0 }));
      }
    };
    window.addEventListener('multiAgentsUpdated', handler);
    return () => window.removeEventListener('multiAgentsUpdated', handler);
  }, []);

  useEffect(() => {
    if (mandateType === 'Monomandatario' && companies.length === 1) {
      setForm((prev) => {
        if (editingId) return prev;
        const orderNumber = String(prev.order_number || '').trim();
        return {
          ...prev,
          mandating_company_id: companies[0].id,
          order_number: orderNumber ? prev.order_number : String(nextProgressive),
        };
      });
      setCompanyQuery(companies[0].name);
    }
  }, [mandateType, companies, editingId, nextProgressive]);

  function resetForm() {
    setForm({ ...emptyOrder, date: todayIso() });
    setEditingId(null);
    setCustomerQuery('');
    setCompanyQuery('');
    setBrands([]);
    setLines([]);
    setDateDraft(formatDateDisplay(todayIso()));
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

  function maybeAutoOrderNumber() {
    if (editingId) return;
    setForm((prev) => {
      const current = String(prev.order_number || '').trim();
      if (current) return prev;
      return { ...prev, order_number: String(nextProgressive) };
    });
  }

  function syncCustomerQuery(id: number) {
    const selected = customers.find((c) => c.id === id);
    setCustomerQuery(selected?.name || '');
  }

  function syncCompanyQuery(id: number) {
    const selected = companies.find((c) => c.id === id);
    setCompanyQuery(selected?.name || '');
  }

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

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === Number(form.mandating_company_id)),
    [companies, form.mandating_company_id]
  );
  const selectedLine = useMemo(
    () => lines.find((l) => l.id === Number(form.line_id)),
    [lines, form.line_id]
  );

  const seasonFilterOptions = useMemo(() => {
    const fromSeasons = seasons.map((s) => s.code);
    const fromOrders = rows.map((o) => o.season).filter(Boolean);
    return Array.from(new Set([...fromSeasons, ...fromOrders])).sort();
  }, [rows, seasons]);

  const seasonFormOptions = useMemo(() => {
    if (seasons.length > 0) return seasons;
    const codes = Array.from(new Set(rows.map((o) => o.season).filter(Boolean)));
    return codes.map((code, index) => ({
      id: index + 1,
      code,
      description: '',
      created_at: '',
    }));
  }, [rows, seasons]);

  const brandOptions = useMemo(() => {
    const labels = rows.map((row) => row.brand_name || 'Senza marchio');
    return Array.from(new Set(labels)).sort();
  }, [rows]);

  const lineOptions = useMemo(() => {
    const labels = rows.map((row) => row.line_name || row.linea || 'Senza linea');
    return Array.from(new Set(labels)).sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    const customerTerm = customerFilter.trim().toLowerCase();
    return rows.filter((row) => {
      if (seasonFilter !== 'all' && row.season !== seasonFilter) return false;
      if (customerTerm && !String(row.customer || '').toLowerCase().includes(customerTerm)) return false;
      if (companyFilter !== 'all' && String(row.mandating_company_id) !== companyFilter) return false;
      const brandLabel = row.brand_name || 'Senza marchio';
      if (brandFilter !== 'all' && brandLabel !== brandFilter) return false;
      const lineLabel = row.line_name || row.linea || 'Senza linea';
      if (lineFilter !== 'all' && lineLabel !== lineFilter) return false;
      if (multiAgentsEnabled && agentFilter !== 'all' && String(row.agent_id || '') !== agentFilter) return false;
      return true;
    });
  }, [rows, seasonFilter, customerFilter, companyFilter, brandFilter, lineFilter, agentFilter, multiAgentsEnabled]);

  const customerTotals = useMemo(() => {
    const map = new Map<string, { customer: string; total: number; quantity: number }>();
    filteredRows.forEach((row) => {
      const name = row.customer || `Cliente #${row.customer_id}`;
      const prev = map.get(name) || { customer: name, total: 0, quantity: 0 };
      const qty = Number(row.quantity || 0) || 0;
      map.set(name, {
        customer: name,
        total: prev.total + Number(row.total || 0),
        quantity: prev.quantity + qty,
      });
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredRows]);

  function exportCustomersPdf() {
    const filterSummary = [
      seasonFilter !== 'all' ? `Stagione: ${seasonFilter}` : 'Stagione: tutte',
      companyFilter !== 'all'
        ? `Azienda: ${companies.find((c) => String(c.id) === companyFilter)?.name || companyFilter}`
        : 'Azienda: tutte',
      brandFilter !== 'all' ? `Marchio: ${brandFilter}` : 'Marchio: tutti',
      lineFilter !== 'all' ? `Linea: ${lineFilter}` : 'Linea: tutte',
      customerFilter !== 'all'
        ? `Cliente: ${customers.find((c) => String(c.id) === customerFilter)?.name || customerFilter}`
        : 'Cliente: tutti',
      multiAgentsEnabled
        ? (agentFilter !== 'all'
            ? `Agente: ${agents.find((a) => String(a.id) === agentFilter)?.name || agentFilter}`
            : 'Agente: tutti')
        : null,
    ].filter(Boolean);

    const totalPieces = customerTotals.reduce((acc, row) => acc + (row.quantity || 0), 0);
    const grandTotal = customerTotals.reduce((acc, row) => acc + row.total, 0);
    const avgPrice = totalPieces > 0 ? grandTotal / totalPieces : 0;

      const rowsHtml = customerTotals
        .map(
          (row) => {
            const pieces = row.quantity || 0;
            const avg = pieces > 0 ? row.total / pieces : 0;
            return (
            `<tr>
              <td>${row.customer}</td>
              <td class="num">${formatCurrency(row.total)}</td>
              <td class="num">${pieces}</td>
              <td class="num">${formatCurrency(avg)}</td>
            </tr>`
            );
          }
        )
        .join('');

    const html = `
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Report clienti per linea</title>
          <style>
            body { font-family: Arial, sans-serif; color: #111; padding: 24px; }
            h1 { font-size: 20px; margin: 0 0 8px; }
            .meta { font-size: 12px; color: #555; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; table-layout: fixed; }
            col.col-name { width: 48%; }
            col.col-total { width: 20%; }
            col.col-pieces { width: 12%; }
            col.col-avg { width: 20%; }
            th, td { padding: 8px 10px; border-bottom: 1px solid #ddd; font-size: 13px; }
            th { text-align: left; text-transform: uppercase; font-size: 11px; letter-spacing: 0.08em; color: #444; }
            td { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            td.num, th.num { text-align: right; }
          </style>
        </head>
        <body>
          <h1>Clienti per linea</h1>
          <div class="meta">${filterSummary.join(' · ')}</div>
          <table>
            <colgroup>
              <col class="col-name" />
              <col class="col-total" />
              <col class="col-pieces" />
              <col class="col-avg" />
            </colgroup>
            <thead>
              <tr>
                <th>Cliente</th>
                <th class="num">Totale</th>
                <th class="num">Pezzi</th>
                <th class="num">Prezzo medio</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="4">Nessun dato</td></tr>'}
            </tbody>
          </table>
          <div class="meta" style="margin-top:12px;">
            Totale ordini: ${formatCurrency(grandTotal)} · Pezzi: ${totalPieces} · Prezzo medio: ${formatCurrency(avgPrice)}
          </div>
        </body>
      </html>
    `;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  }

  const filteredCustomers = useMemo(() => {
    const term = customerQuery.trim().toLowerCase();
    if (term.length < 3) return [];
    return customers.filter((c) => c.name.toLowerCase().includes(term));
  }, [customers, customerQuery]);

  const filteredCompanies = useMemo(() => {
    const term = companyQuery.trim().toLowerCase();
    if (term.length < 3) return [];
    return companies.filter((c) => c.name.toLowerCase().includes(term));
  }, [companies, companyQuery]);

  const commissionPreview = useMemo(() => {
    const selectedAgent = agents.find((agent) => agent.id === Number(form.agent_id));
    const rate =
      multiAgentsEnabled && selectedAgent?.commission_percent !== null && selectedAgent?.commission_percent !== undefined
        ? selectedAgent.commission_percent
        : selectedCompany?.commission_rate ?? null;
    if (rate === null || rate === undefined) return null;
    const total = parseMoney(form.total);
    const value = (total * Number(rate)) / 100;
    return Number.isFinite(value) ? value : null;
  }, [agents, multiAgentsEnabled, selectedCompany, form.agent_id, form.total]);

  const commissionPreviewLabel = useMemo(() => {
    const selectedAgent = agents.find((agent) => agent.id === Number(form.agent_id));
    if (multiAgentsEnabled && selectedAgent?.commission_percent !== null && selectedAgent?.commission_percent !== undefined) {
      return `Provvigione stimata agente (${selectedAgent.commission_percent}%)`;
    }
    if (selectedCompany?.commission_rate !== null && selectedCompany?.commission_rate !== undefined) {
      return `Provvigione stimata (${selectedCompany.commission_rate}%)`;
    }
    return 'Provvigione stimata';
  }, [agents, multiAgentsEnabled, selectedCompany, form.agent_id]);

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
    if (!form.brand_id) {
      setError('Seleziona un marchio');
      return;
    }
    if (!form.line_id) {
      setError('Seleziona una linea');
      return;
    }
    if (!form.season) {
      setError('Seleziona la stagione.');
      return;
    }
    if (!form.date) {
      setError('Inserisci una data valida (GG/MM/AAAA).');
      return;
    }
    if (multiAgentsEnabled && !form.agent_id) {
      setError('Seleziona un agente');
      return;
    }
    try {
      const payload = {
        customer_id: Number(form.customer_id),
        mandating_company_id: Number(form.mandating_company_id),
        brand_id: Number(form.brand_id),
        line_id: Number(form.line_id),
        agent_id: multiAgentsEnabled ? Number(form.agent_id) || null : null,
        order_number: form.order_number,
        linea: selectedLine?.name || form.linea,
        season: form.season,
        date: form.date || todayIso(),
        total: parseMoney(form.total),
        quantity: Number(form.quantity) || 1,
        notes: form.notes,
        status: form.status,
      };
      if (editingId) {
        await api.updateOrder(editingId, payload);
        flashSuccess('Ordine aggiornato');
      } else {
        await api.createOrder(payload);
        flashSuccess('Ordine creato');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(humanizeError((err as Error).message));
    }
  }

  const lockCompany = mandateType === 'Monomandatario';
  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === Number(printOrder?.customer_id)),
    [customers, printOrder]
  );
  const selectedBrand = useMemo(
    () => brands.find((b) => b.id === Number(form.brand_id)),
    [brands, form.brand_id]
  );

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
      updateField('season', created.code);
      setSeasonForm({ code: '', description: '' });
      setSeasonModalOpen(false);
    } catch (err) {
      setSeasonError(humanizeError((err as Error).message));
    }
  }

  async function executeRagnoImport(
    file: File,
    season: string,
    selectedAgentId: number | null,
    rowsToImport: RagnoPreviewRow[],
    globalNote?: string
  ) {
    return api.importRagnoOrders({
      season,
      date: fileDateIso(file),
      sourceLabel: file.name,
      companyName: 'Ragno Srl',
      agent_id: selectedAgentId,
      global_note: (globalNote || '').trim() || undefined,
      rows: rowsToImport.map((row) => ({
        customer_code: row.customer_code,
        customer_name: row.customer_name,
        quantity: row.quantity,
        total: row.total,
        linea: row.linea || '',
      })),
    });
  }

  async function importRagnoFile(file: File | null) {
    if (!file) return;
    setError('');
    setSuccess('');
    setRagnoImporting(true);
    try {
      const detected = detectSeasonFromFilename(file.name);
      let rows: RagnoPreviewRow[] = [];
      if (file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rows = parseRagnoRowsFromFixedColumns(sheet);
      } else {
        setError('Formato non supportato. Carica solo Excel (.xlsx/.xls).');
        return;
      }
      if (!rows.length) {
        setError('Nessuna riga valida trovata nel file.');
        return;
      }
      setRagnoPendingFile(file);
      setRagnoPreviewRows(rows);
      const detectedSeason = normalizeSeasonCode(detected || '');
      const fallbackSeason = ragnoSeasonChoices[0] || '';
      setRagnoSeason(ragnoSeasonChoices.includes(detectedSeason) ? detectedSeason : fallbackSeason);
      setRagnoAgentId(agents[0]?.id || 0);
      setRagnoGlobalNote('');
      setRagnoSetupOpen(true);
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setRagnoImporting(false);
    }
  }

  async function confirmRagnoImport() {
    if (!ragnoPendingFile) return;
    const season = normalizeSeasonCode(ragnoSeason);
    if (!ragnoSeasonChoices.includes(season)) {
      setError(`Stagione non valida. Seleziona ${ragnoSeasonChoices.join(' o ')}.`);
      return;
    }
    if (multiAgentsEnabled && !agents.some((a) => a.id === Number(ragnoAgentId))) {
      setError('Seleziona un agente valido.');
      return;
    }

    setError('');
    setSuccess('');
    setRagnoSetupOpen(false);
    setRagnoImporting(true);
    try {
      const selectedAgentId = multiAgentsEnabled ? Number(ragnoAgentId) : null;
      const result = await executeRagnoImport(
        ragnoPendingFile,
        season,
        selectedAgentId,
        ragnoPreviewRows,
        ragnoGlobalNote
      );
      const missing = Array.isArray(result.missing) ? result.missing : [];
      const failed = Array.isArray(result.failed) ? result.failed : [];
      const skipped = Array.isArray(result.skipped) ? result.skipped : [];

      await load();
      flashSuccess(
        `Import Ragno completato: ${result.created} creati, ${result.updated} aggiornati, ${result.duplicates} invariati.`
      );
      const notImportedCount = missing.length + failed.length + skipped.length;
      if (notImportedCount > 0) {
        const messages: string[] = [];
        messages.push(`Ordini non importati totali: ${notImportedCount}`);
        if (missing.length > 0) {
          messages.push(`Ordini non importati: clienti non trovati (${missing.length}) -> ${missing.slice(0, 12).join(' | ')}`);
        }
        if (skipped.length > 0) {
          messages.push(`Ordini non importati: righe saltate (${skipped.length}) -> ${skipped.slice(0, 12).join(' | ')}`);
        }
        if (failed.length > 0) {
          messages.push(`Ordini non importati: errori (${failed.length}) -> ${failed.slice(0, 8).map((item) => humanizeError(item)).join(' | ')}`);
        }
        setError(messages.join(' || '));
      } else {
        setError('');
      }
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setRagnoImporting(false);
      setRagnoPendingFile(null);
      setRagnoPreviewRows([]);
      if (ragnoInputRef.current) ragnoInputRef.current.value = '';
    }
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Ordini</h2>
          <p>Inserimento ordini clienti e calcolo provvigioni.</p>
          <div className="page-note">Le provvigioni in dashboard sono calcolate dagli ordini.</div>
        </div>
        <div className="page-actions">
          <input
            ref={ragnoInputRef}
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="hidden-file-input"
            onChange={(e) => importRagnoFile(e.target.files?.[0] || null)}
          />
          <button type="button" className="ghost" onClick={() => ragnoInputRef.current?.click()} disabled={ragnoImporting}>
            {ragnoImporting ? 'Importazione Ragno...' : 'Importa ordine Ragno (solo Excel)'}
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}

      <div className="card">
        <h3>{editingId ? 'Modifica ordine' : 'Nuovo ordine'}</h3>
        <form className="form-grid" onSubmit={submit}>
          <label>
            <span className="field-label" data-tip="Seleziona il cliente associato all'ordine">
              Cliente
            </span>
            <div className="search-select">
                <input
                  className="search-input"
                  value={customerQuery}
                  onChange={(e) => {
                    const value = sanitizeText(e.target.value, 120);
                    setCustomerQuery(value);
                    const match = customers.find((c) => c.name.toLowerCase() === value.toLowerCase());
                    updateField('customer_id', match?.id || 0);
                    setCustomerOpen(value.trim().length >= 3);
                  }}
                onFocus={() => setCustomerOpen(customerQuery.trim().length >= 3)}
                onBlur={() => setTimeout(() => setCustomerOpen(false), 150)}
                placeholder="Cerca cliente..."
              />
              <span className="search-icon" aria-hidden="true">⌕</span>
              {customerOpen && customerQuery.trim().length >= 3 && (
                <div className="search-dropdown">
                  {filteredCustomers.length === 0 ? (
                    <div className="search-empty">Nessun risultato</div>
                  ) : (
                    filteredCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="search-option"
                        onClick={() => {
                          updateField('customer_id', c.id);
                          setCustomerQuery(c.name);
                          setCustomerOpen(false);
                        }}
                      >
                        {c.name}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </label>
          <label>
            <span className="field-label" data-tip="Seleziona l'azienda mandante dell'ordine">
              Azienda mandante
            </span>
            <div className="search-select">
                <input
                  className="search-input"
                  value={companyQuery}
                onChange={(e) => {
                  const value = sanitizeText(e.target.value, 120);
                  setCompanyQuery(value);
                  const match = companies.find((c) => c.name.toLowerCase() === value.toLowerCase());
                  updateField('mandating_company_id', match?.id || 0);
                  updateField('brand_id', 0);
                  updateField('line_id', 0);
                  if (match?.id) loadBrands(match.id);
                  if (match?.id) maybeAutoOrderNumber();
                  setCompanyOpen(value.trim().length >= 3);
                }}
                onFocus={() => setCompanyOpen(companyQuery.trim().length >= 3)}
                onBlur={() => setTimeout(() => setCompanyOpen(false), 150)}
                placeholder="Cerca azienda..."
                disabled={lockCompany}
              />
              <span className="search-icon" aria-hidden="true">⌕</span>
              {companyOpen && companyQuery.trim().length >= 3 && (
                <div className="search-dropdown">
                  {filteredCompanies.length === 0 ? (
                    <div className="search-empty">Nessun risultato</div>
                  ) : (
                    filteredCompanies.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="search-option"
                      onClick={() => {
                        updateField('mandating_company_id', c.id);
                        setCompanyQuery(c.name);
                        setCompanyOpen(false);
                        updateField('brand_id', 0);
                        updateField('line_id', 0);
                        loadBrands(c.id);
                        maybeAutoOrderNumber();
                      }}
                    >
                      {c.name}
                    </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </label>
          {multiAgentsEnabled && (
            <label>
              <span className="field-label" data-tip="Seleziona l'agente che ha inserito l'ordine">
                Agente
              </span>
              <select value={form.agent_id} onChange={(e) => updateField('agent_id', Number(e.target.value))}>
                <option value={0}>Seleziona agente</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="field-label" data-tip="Numero o riferimento dell'ordine">
              Numero ordine
            </span>
            <input
              value={form.order_number}
              maxLength={30}
              onChange={(e) => updateField('order_number', sanitizeText(e.target.value, 30))}
            />
          </label>
          <label>
            <span className="field-label" data-tip="Marchio collegato all'azienda">
              Marchio
            </span>
            <select
              value={form.brand_id}
              onChange={(e) => {
                const id = Number(e.target.value);
                updateField('brand_id', id);
                updateField('line_id', 0);
                loadLines(id);
              }}
            >
              <option value={0}>Seleziona marchio</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label" data-tip="Linea del marchio selezionato">
              Linea
            </span>
            <select
              value={form.line_id}
              onChange={(e) => updateField('line_id', Number(e.target.value))}
              disabled={!selectedBrand}
            >
              <option value={0}>{selectedBrand ? 'Seleziona linea' : 'Seleziona marchio'}</option>
              {lines.map((line) => (
                <option key={line.id} value={line.id}>
                  {line.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <div className="field-label-row">
              <span className="field-label" data-tip="Stagione di riferimento dell'ordine">
                Stagione
              </span>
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
              value={form.season}
              onChange={(e) => updateField('season', e.target.value)}
              required
            >
              <option value="">Seleziona stagione</option>
              {seasonFormOptions.map((season) => (
                <option key={season.id} value={season.code}>
                  {season.code}{season.description ? ` · ${season.description}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label" data-tip="Data dell'ordine">
              Data
            </span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="GG/MM/AAAA"
              value={dateDraft}
              maxLength={10}
              onChange={(e) => {
                const next = e.target.value.replace(/[^\d/]/g, '').slice(0, 10);
                setDateDraft(next);
                const iso = normalizeDateInput(next);
                if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
                  updateField('date', iso);
                }
              }}
              onBlur={(e) => {
                const value = e.target.value;
                if (isValidDisplayDate(value)) {
                  const iso = normalizeDateInput(value);
                  updateField('date', iso);
                  setDateDraft(formatDateDisplay(iso));
                } else {
                  setDateDraft(formatDateDisplay(form.date || ''));
                }
              }}
              onClick={() => {
                if (datePickerRef.current?.showPicker) {
                  datePickerRef.current.showPicker();
                }
              }}
            />
            <input
              ref={datePickerRef}
              type="date"
              value={form.date}
              onChange={(e) => {
                updateField('date', e.target.value);
                setDateDraft(formatDateDisplay(e.target.value));
              }}
              style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 0, height: 0 }}
              tabIndex={-1}
              aria-hidden="true"
            />
          </label>
          <label>
            <span className="field-label" data-tip="Imponibile dell'ordine">
              Totale imponibile
            </span>
            <div className="currency-field">
              <span className="currency-prefix">€</span>
              <input
                className="money-input"
                type="text"
                inputMode="decimal"
                value={form.total}
                onChange={(e) => updateField('total', formatMoneyInput(e.target.value))}
                onBlur={(e) => updateField('total', formatMoney(e.target.value))}
                placeholder="0,00"
                required
              />
            </div>
          </label>
          <label>
            <span className="field-label" data-tip="Quantità acquistata (numero capi)">
              Quantità
            </span>
            <input
              type="number"
              min={1}
              step={1}
              value={form.quantity || 1}
              onChange={(e) => updateField('quantity', Number(e.target.value))}
              required
            />
          </label>
          <label>
            <span className="field-label" data-tip="Stato di avanzamento dell'ordine">
              Stato
            </span>
            <select value={form.status} onChange={(e) => updateField('status', e.target.value)}>
              <option value="CLOSED">Confermato</option>
              <option value="CANCELED">Annullato</option>
            </select>
          </label>
          <label>
            <span className="field-label" data-tip="Note interne o promemoria">
              Note
            </span>
            <input
              value={form.notes}
              maxLength={200}
              onChange={(e) => updateField('notes', sanitizeText(e.target.value, 200))}
            />
          </label>
          {commissionPreview !== null && (
            <div className="info-row">
              {commissionPreviewLabel}: {formatCurrency(commissionPreview)}
            </div>
          )}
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
        <div className="card-header">
          <h3>Elenco ordini</h3>
          <div className="filters">
            <select value={seasonFilter} onChange={(e) => setSeasonFilter(e.target.value)}>
              <option value="all">Tutte le stagioni</option>
              {seasonFilterOptions.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Cerca cliente"
              value={customerFilter}
              maxLength={120}
              onChange={(e) => setCustomerFilter(sanitizeText(e.target.value, 120))}
            />
            <select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}>
              <option value="all">Tutte le aziende</option>
              {companies.map((row) => (
                <option key={row.id} value={row.id}>{row.name}</option>
              ))}
            </select>
            <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
              <option value="all">Tutti i marchi</option>
              {brandOptions.map((row) => (
                <option key={row} value={row}>{row}</option>
              ))}
            </select>
            <select value={lineFilter} onChange={(e) => setLineFilter(e.target.value)}>
              <option value="all">Tutte le linee</option>
              {lineOptions.map((row) => (
                <option key={row} value={row}>{row}</option>
              ))}
            </select>
            {multiAgentsEnabled && (
              <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
                <option value="all">Tutti gli agenti</option>
                {agents.map((row) => (
                  <option key={row.id} value={row.id}>{row.name} {row.last_name || ''}</option>
                ))}
              </select>
            )}
            <button type="button" className="ghost" onClick={exportCustomersPdf}>
              Esporta clienti (PDF)
            </button>
          </div>
        </div>
        <div className={`table table--orders ${multiAgentsEnabled ? 'table--orders-multi' : ''}`}>
          <div className="table-row head">
            <span>N°</span>
            <span>Cliente</span>
            <span>Azienda</span>
            {multiAgentsEnabled && <span>Agente</span>}
            <span>Rif.</span>
            <span>Marchio</span>
            <span>Linea</span>
            <span>Quantità</span>
            <span>Stagione</span>
            <span>Data</span>
            <span>Totale</span>
            <span>Stato</span>
            <span></span>
          </div>
          {filteredRows.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">Nessun ordine inserito</div>
              <div className="empty-subtitle">Aggiungi il primo ordine per vedere provvigioni e trend.</div>
            </div>
          )}
          {filteredRows.map((row, index) => (
            <div key={row.id} className="table-row">
              <span>{index + 1}</span>
              <span>{row.customer}</span>
              <span>{row.mandating_company}</span>
              {multiAgentsEnabled && <span>{row.agent_name || '-'}</span>}
              <span>{row.order_number || '-'}</span>
              <span>{row.brand_name || '-'}</span>
              <span>{row.line_name || row.linea || '-'}</span>
              <span>{row.quantity ?? '-'}</span>
              <span>{row.season || '-'}</span>
              <span>{row.date ? formatDateDisplay(row.date.slice(0, 10)) : '-'}</span>
              <span>{formatCurrency(Number(row.total))}</span>
              <span>{statusBadge(row.status)}</span>
              <span className="table-actions">
                <button
                  className="ghost"
                  onClick={() => {
                    setPrintOrder(row);
                  }}
                >
                  Stampa
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    setForm({
                      customer_id: row.customer_id,
                      mandating_company_id: row.mandating_company_id,
                      brand_id: row.brand_id || 0,
                      line_id: row.line_id || 0,
                      agent_id: row.agent_id || 0,
                      order_number: row.order_number || '',
                      linea: row.line_name || row.linea || '',
                      season: row.season || '',
                      date: row.date ? row.date.slice(0, 10) : todayIso(),
                      total: formatMoney(row.total),
                      quantity: row.quantity || 1,
                      notes: row.notes || '',
                      status: row.status,
                    });
                    syncCustomerQuery(row.customer_id);
                    syncCompanyQuery(row.mandating_company_id);
                    loadBrands(row.mandating_company_id).then(() => {
                      if (row.brand_id) {
                        loadLines(row.brand_id);
                      }
                    });
                    setEditingId(row.id);
                  }}
                >
                  Modifica
                </button>
                <button
                  className="ghost danger"
                  onClick={async () => {
                    await api.deleteOrder(row.id);
                    await load();
                    flashSuccess('Ordine eliminato');
                  }}
                >
                  Cancella
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>

      {printOrder && (
        <div className="modal-backdrop" onClick={() => setPrintOrder(null)}>
          <div className="modal-card print-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Anteprima PDF ordine</h3>
              <div className="modal-actions-right">
                <button
                  className="ghost"
                  type="button"
                  onClick={() => {
                    window.print();
                  }}
                >
                  Stampa PDF
                </button>
                <button className="ghost" onClick={() => setPrintOrder(null)}>Chiudi</button>
              </div>
            </div>

            <div className="print-area">
              <div className="print-header">
              <div className="logo-box">
                <img src={agentxLogo} alt="Mercurius 33" />
              </div>
                <div className="print-title">
                  <div className="print-kicker">Ordine cliente</div>
                  <div className="print-doc">{printOrder.order_number || 'Ordine'}</div>
                  <div className="print-doc-sub">Data: {printOrder.date ? printOrder.date.slice(0, 10) : '-'}</div>
                  <div className="print-doc-sub">Stagione: {printOrder.season || '-'}</div>
                </div>
                <div className="logo-box logo-box--empty">Logo azienda</div>
              </div>

              <div className="print-meta modern">
                <div className="print-card">
                  <div className="print-label">Cliente</div>
                  <div className="print-value">{selectedCustomer?.name || printOrder.customer || '-'}</div>
                  <div className="print-sub">{selectedCustomer?.address || ''}</div>
                  <div className="print-sub">{selectedCustomer?.city || ''}</div>
                  <div className="print-sub">P.IVA: {selectedCustomer?.piva || '-'}</div>
                  <div className="print-sub">PEC: {selectedCustomer?.pec || '-'}</div>
                  <div className="print-sub">Email: {selectedCustomer?.email || '-'}</div>
                  <div className="print-sub">Tel: {selectedCustomer?.phone || '-'}</div>
                </div>
                <div className="print-card">
                  <div className="print-label">Azienda mandante</div>
                  <div className="print-value">{printOrder.mandating_company || '-'}</div>
                  <div className="print-sub">Agente: {printOrder.agent_name || '-'}</div>
                  <div className="print-sub">Stato: {renderStatus(printOrder.status)}</div>
                  <div className="print-sub">Marchio: {printOrder.brand_name || '-'}</div>
                  <div className="print-sub">Linea: {printOrder.line_name || printOrder.linea || '-'}</div>
                </div>
              </div>

              <div className="print-section modern">
                <div className="print-section-title">Dettaglio ordine</div>
                <div className="print-row head">
                  <span>Descrizione</span>
                  <span>Imponibile</span>
                </div>
                <div className="print-row">
                  <span>{printOrder.notes || 'Ordine cliente'}</span>
                  <span>{formatCurrency(Number(printOrder.total))}</span>
                </div>
                <div className="print-total">
                  <span>Totale</span>
                  <strong>{formatCurrency(Number(printOrder.total))}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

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
      {ragnoSetupOpen && (
        <div className="modal-backdrop" onClick={() => setRagnoSetupOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Configura import Ragno</h3>
              <button className="ghost" type="button" onClick={() => setRagnoSetupOpen(false)}>
                Chiudi
              </button>
            </div>
            <div className="form-grid">
              <label>
                Stagione
                <select
                  value={ragnoSeason}
                  onChange={(e) => setRagnoSeason(normalizeSeasonCode(e.target.value))}
                >
                  {ragnoSeasonChoices.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
              {multiAgentsEnabled && (
                <label>
                  Agente
                  <select value={ragnoAgentId} onChange={(e) => setRagnoAgentId(Number(e.target.value))}>
                    <option value={0}>Seleziona agente</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name} {agent.last_name || ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label style={{ gridColumn: '1 / -1' }}>
                Note (uguali per tutti gli ordini importati)
                <input
                  value={ragnoGlobalNote}
                  maxLength={200}
                  onChange={(e) => setRagnoGlobalNote(sanitizeText(e.target.value, 200))}
                  placeholder="Es. Import Ragno settimana 12"
                />
              </label>
            </div>
            <div className="page-note" style={{ marginTop: 8 }}>
              Righe estratte: {ragnoPreviewRows.length}
            </div>
            <div className="table" style={{ marginTop: 8, maxHeight: 320, overflow: 'auto' }}>
              <div className="table-row head">
                <span>Codice</span>
                <span>Ragione sociale</span>
                <span>Capi</span>
                <span>Imponibile</span>
              </div>
              {ragnoPreviewRows.slice(0, 200).map((row, idx) => (
                <div key={`${row.customer_code}-${idx}`} className="table-row">
                  <span>{row.customer_code || '-'}</span>
                  <span>{row.customer_name}</span>
                  <span>{row.quantity}</span>
                  <span>{formatCurrency(Number(row.total || 0))}</span>
                </div>
              ))}
            </div>
            <div className="form-actions">
              <button type="button" onClick={confirmRagnoImport} disabled={ragnoImporting}>
                Conferma import
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
