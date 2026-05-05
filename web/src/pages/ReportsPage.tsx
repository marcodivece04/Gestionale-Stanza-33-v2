import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Agent, Customer, Expense, MandatingCompany, Order, Season } from '../types';
import { formatCurrency } from '../components/Charts';
import { humanizeError } from '../lib/errors';

type TotalsRow = { label: string; total: number; count: number };

const expenseCategories = [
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

function sortTotals(rows: TotalsRow[]) {
  return [...rows].sort((a, b) => b.total - a.total);
}

function aggregateTotals(orders: Order[], getLabel: (row: Order) => string) {
  const map = new Map<string, { total: number; count: number }>();
  orders.forEach((row) => {
    const label = getLabel(row);
    if (!label) return;
    const prev = map.get(label) || { total: 0, count: 0 };
    map.set(label, { total: prev.total + Number(row.total || 0), count: prev.count + 1 });
  });
  return Array.from(map.entries()).map(([label, value]) => ({
    label,
    total: value.total,
    count: value.count,
  }));
}

function normalizeCategory(value?: string | null) {
  if (!value) return 'Altro';
  return expenseCategories.includes(value) ? value : 'Altro';
}

export default function ReportsPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [companies, setCompanies] = useState<MandatingCompany[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [error, setError] = useState('');
  const [multiAgentsEnabled, setMultiAgentsEnabled] = useState(false);

  const [seasonsSelected, setSeasonsSelected] = useState<string[]>([]);
  const [customerId, setCustomerId] = useState('all');
  const [companyId, setCompanyId] = useState('all');
  const [brand, setBrand] = useState('all');
  const [linea, setLinea] = useState('all');
  const [agentId, setAgentId] = useState('all');

  const [expenseAgentId, setExpenseAgentId] = useState('all');
  const [expenseCategory, setExpenseCategory] = useState('all');

  const [activeReport, setActiveReport] = useState<'orders' | 'expenses'>('orders');

  function toggleSeason(code: string) {
    setSeasonsSelected((prev) => (
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    ));
  }

  useEffect(() => {
    setError('');
    Promise.all([
      api.listOrders(),
      api.listCustomers(),
      api.listMandatingCompanies(),
      api.listSeasons(),
      api.listExpenses(),
      api.getSetting('multi_agents_enabled').catch(() => ({ key: 'multi_agents_enabled', value: '' })),
    ])
      .then(([orderRes, customerRes, companyRes, seasonRes, expenseRes, multiSetting]) => {
        setOrders(orderRes);
        setCustomers(customerRes);
        setCompanies(companyRes);
        setSeasons(seasonRes);
        setExpenses(expenseRes);
        const enabled = String(multiSetting.value || '').trim() === 'true';
        setMultiAgentsEnabled(enabled);
        if (enabled) {
          api.listAgents()
            .then(setAgents)
            .catch(() => setAgents([]));
        }
        if (seasonRes.length > 0) {
          setSeasonsSelected([seasonRes[0].code]);
        } else if (orderRes.length > 0 && orderRes[0].season) {
          setSeasonsSelected([orderRes[0].season]);
        }
      })
      .catch((err) => setError(humanizeError((err as Error).message)));
  }, []);

  const seasonOptions = useMemo(() => {
    const fromSeasons = seasons.map((s) => s.code);
    const fromOrders = orders.map((o) => o.season).filter(Boolean);
    return Array.from(new Set([...fromSeasons, ...fromOrders])).sort();
  }, [orders, seasons]);

  const filteredOrders = useMemo(() => {
    return orders.filter((row) => {
      if (seasonsSelected.length > 0 && !seasonsSelected.includes(row.season)) return false;
      if (customerId !== 'all' && String(row.customer_id) !== customerId) return false;
      if (companyId !== 'all' && String(row.mandating_company_id) !== companyId) return false;
      if (brand !== 'all' && String(row.brand_name || 'Senza marchio') !== brand) return false;
      const lineLabel = row.line_name || row.linea || 'Senza linea';
      if (linea !== 'all' && lineLabel !== linea) return false;
      if (multiAgentsEnabled && agentId !== 'all' && String(row.agent_id || '') !== agentId) return false;
      return true;
    });
  }, [orders, seasonsSelected, customerId, companyId, brand, linea, agentId, multiAgentsEnabled]);

  const availableBrands = useMemo(() => {
    const list = orders.filter((row) => {
      if (seasonsSelected.length > 0 && !seasonsSelected.includes(row.season)) return false;
      if (companyId !== 'all' && String(row.mandating_company_id) !== companyId) return false;
      return true;
    });
    const labels = list.map((row) => row.brand_name || 'Senza marchio');
    return Array.from(new Set(labels)).sort();
  }, [orders, seasonsSelected, companyId]);

  const availableLines = useMemo(() => {
    const list = orders.filter((row) => {
      if (seasonsSelected.length > 0 && !seasonsSelected.includes(row.season)) return false;
      if (companyId !== 'all' && String(row.mandating_company_id) !== companyId) return false;
      if (brand !== 'all' && String(row.brand_name || 'Senza marchio') !== brand) return false;
      return true;
    });
    const labels = list.map((row) => row.line_name || row.linea || 'Senza linea');
    return Array.from(new Set(labels)).sort();
  }, [orders, seasonsSelected, companyId, brand]);

  useEffect(() => {
    if (linea !== 'all' && !availableLines.includes(linea)) {
      setLinea('all');
    }
  }, [availableLines, linea]);

  useEffect(() => {
    if (brand !== 'all' && !availableBrands.includes(brand)) {
      setBrand('all');
    }
  }, [availableBrands, brand]);

  const totals = useMemo(() => {
    const total = filteredOrders.reduce((acc, row) => acc + Number(row.total || 0), 0);
    const count = filteredOrders.length;
    return { total, count };
  }, [filteredOrders]);

  const byCompany = useMemo(() => {
    return sortTotals(
      aggregateTotals(filteredOrders, (row) => row.mandating_company || `Azienda #${row.mandating_company_id}`)
    );
  }, [filteredOrders]);

  const byLine = useMemo(() => {
    return sortTotals(
      aggregateTotals(filteredOrders, (row) => {
        const brandLabel = row.brand_name || 'Senza marchio';
        const lineLabel = row.line_name || row.linea || 'Senza linea';
        return `${brandLabel} · ${lineLabel}`;
      })
    );
  }, [filteredOrders]);

  const topCompany = byCompany[0];
  const topBrandLine = byLine[0];

  const selectedAgent = agents.find((a) => String(a.id) === agentId);
  const agentCommissionRate = selectedAgent?.commission_percent ?? null;
  const agentCommission = useMemo(() => {
    if (!multiAgentsEnabled) return null;
    if (agentId === 'all') return null;
    if (agentCommissionRate === null || agentCommissionRate === undefined) return null;
    const total = filteredOrders.reduce((acc, row) => acc + Number(row.total || 0), 0);
    const value = (total * Number(agentCommissionRate)) / 100;
    return Number.isFinite(value) ? value : null;
  }, [multiAgentsEnabled, agentId, agentCommissionRate, filteredOrders]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((row) => {
      if (expenseCategory !== 'all' && normalizeCategory(row.category) !== expenseCategory) return false;
      if (multiAgentsEnabled && expenseAgentId !== 'all' && String(row.agent_id || '') !== expenseAgentId) return false;
      return true;
    });
  }, [expenses, expenseCategory, expenseAgentId, multiAgentsEnabled]);

  const expenseTotal = useMemo(() => {
    return filteredExpenses.reduce((acc, row) => acc + Number(row.amount || 0), 0);
  }, [filteredExpenses]);

  return (
    <section className="page">
      <header className="page-header report-header">
        <div>
          <h2>Report</h2>
          <p>Seleziona il report da visualizzare.</p>
        </div>
        <div className="report-tabs">
          <button
            type="button"
            className={`report-tab ${activeReport === 'orders' ? 'active' : ''}`}
            onClick={() => setActiveReport('orders')}
          >
            Ordini
          </button>
          <button
            type="button"
            className={`report-tab ${activeReport === 'expenses' ? 'active' : ''}`}
            onClick={() => setActiveReport('expenses')}
          >
            Costi / Spese
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      {activeReport === 'orders' && (
        <div className="report-panel">
          <div className="report-panel__header">
            <h3>Report Ordini</h3>
            <div className="report-kpis">
              <div className="report-kpi">
                <div className="report-kpi__label">Fatturato</div>
                <div className="report-kpi__value">{formatCurrency(totals.total)}</div>
              </div>
              <div className="report-kpi">
                <div className="report-kpi__label">Ordini</div>
                <div className="report-kpi__value">{totals.count}</div>
              </div>
              <div className="report-kpi">
                <div className="report-kpi__label">Top marchio/linea</div>
                <div className="report-kpi__value">{topBrandLine?.label || '-'}</div>
              </div>
              <div className="report-kpi">
                <div className="report-kpi__label">Azienda top</div>
                <div className="report-kpi__value">{topCompany?.label || '-'}</div>
              </div>
              {multiAgentsEnabled && (
                <div className="report-kpi">
                  <div className="report-kpi__label">Provvigioni agente</div>
                  <div className="report-kpi__value">
                    {agentCommission !== null ? formatCurrency(agentCommission) : '-'}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="report-filters">
            <div className="report-filter-block">
              <div className="report-filter-title">Stagione</div>
              <div className="checkbox-grid">
                {seasonOptions.length === 0 && (
                  <div className="muted">Nessuna stagione</div>
                )}
                {seasonOptions.map((code) => (
                  <label key={code} className="checkbox-pill">
                    <input
                      type="checkbox"
                      checked={seasonsSelected.includes(code)}
                      onChange={() => toggleSeason(code)}
                    />
                    <span>{code}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="report-filter-grid">
              <label>
                <span className="field-label">Cliente</span>
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="all">Tutti i clienti</option>
                  {customers.map((row) => (
                    <option key={row.id} value={row.id}>{row.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="field-label">Azienda mandante</span>
                <select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                  <option value="all">Tutte le aziende</option>
                  {companies.map((row) => (
                    <option key={row.id} value={row.id}>{row.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="field-label">Marchio</span>
                <select value={brand} onChange={(e) => setBrand(e.target.value)}>
                  <option value="all">Tutti i marchi</option>
                  {availableBrands.map((row) => (
                    <option key={row} value={row}>{row}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="field-label">Linea</span>
                <select value={linea} onChange={(e) => setLinea(e.target.value)}>
                  <option value="all">Tutte le linee</option>
                  {availableLines.map((row) => (
                    <option key={row} value={row}>{row}</option>
                  ))}
                </select>
              </label>
              {multiAgentsEnabled && (
                <label>
                  <span className="field-label">Agente</span>
                  <select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                    <option value="all">Tutti gli agenti</option>
                    {agents.map((row) => (
                      <option key={row.id} value={row.id}>{row.name} {row.last_name || ''}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {activeReport === 'expenses' && (
        <div className="report-panel">
          <div className="report-panel__header">
            <h3>Report Costi / Spese</h3>
            <div className="report-kpis">
              <div className="report-kpi">
                <div className="report-kpi__label">Totale spese</div>
                <div className="report-kpi__value">{formatCurrency(expenseTotal)}</div>
              </div>
              <div className="report-kpi">
                <div className="report-kpi__label">Movimenti</div>
                <div className="report-kpi__value">{filteredExpenses.length}</div>
              </div>
            </div>
          </div>

          <div className="report-filters">
            <div className="report-filter-grid">
              <label>
                <span className="field-label">Categoria</span>
                <select value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)}>
                  <option value="all">Tutte le categorie</option>
                  {expenseCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              {multiAgentsEnabled && (
                <label>
                  <span className="field-label">Agente</span>
                  <select value={expenseAgentId} onChange={(e) => setExpenseAgentId(e.target.value)}>
                    <option value="all">Tutti gli agenti</option>
                    {agents.map((row) => (
                      <option key={row.id} value={row.id}>{row.name} {row.last_name || ''}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
