import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Agent, DashboardSummary, MandatingCompany, Order, Season } from '../types';
import { formatCurrency } from '../components/Charts';
import { humanizeError } from '../lib/errors';

const PRIVACY_KEY = 'agentx_dashboard_hide_values';
const NOTES_KEY = 'agentx_dashboard_notes';
const SEASON_PREF_KEY = 'agentx_dashboard_season_pref';

function formatEventDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('it-IT', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DashboardPage() {
  const now = new Date();
  const [seasonKind, setSeasonKind] = useState<'FW' | 'SS'>(() => {
    try {
      const raw = localStorage.getItem(SEASON_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { seasonKind?: 'FW' | 'SS'; year?: number };
        if (parsed?.seasonKind === 'FW' || parsed?.seasonKind === 'SS') return parsed.seasonKind;
      }
    } catch {
      // ignore
    }
    return now.getMonth() >= 6 ? 'FW' : 'SS';
  });
  const [year, setYear] = useState(() => {
    try {
      const raw = localStorage.getItem(SEASON_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { seasonKind?: 'FW' | 'SS'; year?: number };
        if (Number.isFinite(parsed?.year)) return Number(parsed.year);
      }
    } catch {
      // ignore
    }
    return now.getFullYear();
  });
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [companies, setCompanies] = useState<MandatingCompany[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [error, setError] = useState('');
  const [hideValues, setHideValues] = useState(() => {
    try {
      return localStorage.getItem(PRIVACY_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [notes, setNotes] = useState(() => {
    try {
      return localStorage.getItem(NOTES_KEY) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    setError('');
    api.getSummary(seasonKind, year)
      .then(setData)
      .catch((err) => setError(humanizeError((err as Error).message)));
  }, [seasonKind, year]);

  useEffect(() => {
    try {
      localStorage.setItem(PRIVACY_KEY, hideValues ? '1' : '0');
    } catch {
      // ignore
    }
  }, [hideValues]);

  useEffect(() => {
    Promise.all([api.listOrders(), api.listSeasons(), api.listMandatingCompanies(), api.listAgents().catch(() => [])])
      .then(([ordersRes, seasonsRes, companyRes, agentRes]) => {
        setOrders(ordersRes);
        setSeasons(seasonsRes);
        setCompanies(companyRes);
        setAgents(agentRes);
      })
      .catch(() => {
        // ignore extra dashboard data errors
      });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, notes);
    } catch {
      // ignore
    }
  }, [notes]);

  useEffect(() => {
    try {
      localStorage.setItem(SEASON_PREF_KEY, JSON.stringify({ seasonKind, year }));
    } catch {
      // ignore
    }
  }, [seasonKind, year]);

  const selectedSeasonCode = useMemo(
    () => `${seasonKind}${String(year).slice(-2)}`,
    [seasonKind, year]
  );

  const seasonOrders = useMemo(() => {
    return orders.filter((o) => o.season === selectedSeasonCode);
  }, [orders, selectedSeasonCode]);

  const seasonTotals = useMemo(() => {
    const total = seasonOrders.reduce((acc, row) => acc + Number(row.total || 0), 0);
    const count = seasonOrders.length;
    const avg = count > 0 ? total / count : 0;
    return { total, count, avg };
  }, [seasonOrders]);

  const seasonCommission = useMemo(() => {
    const companyRates = new Map(companies.map((company) => [company.id, Number(company.commission_rate || 0)]));
    const agentRates = new Map(agents.map((agent) => [agent.id, Number(agent.commission_percent || 0)]));
    return seasonOrders.reduce((acc, row) => {
      const rate =
        row.agent_id && agentRates.has(row.agent_id)
          ? Number(agentRates.get(row.agent_id) || 0)
          : Number(companyRates.get(row.mandating_company_id) || 0);
      return acc + (Number(row.total || 0) * rate) / 100;
    }, 0);
  }, [agents, companies, seasonOrders]);

  const topCustomersSeason = useMemo(() => {
    const totals = new Map<string, number>();
    seasonOrders.forEach((o) => {
      const label = o.customer || `Cliente #${o.customer_id}`;
      totals.set(label, (totals.get(label) || 0) + Number(o.total || 0));
    });
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [seasonOrders]);

  const topCompaniesSeason = useMemo(() => {
    const totals = new Map<string, number>();
    seasonOrders.forEach((o) => {
      const label = o.mandating_company || `Azienda #${o.mandating_company_id}`;
      totals.set(label, (totals.get(label) || 0) + Number(o.total || 0));
    });
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [seasonOrders]);

  const topLinesSeason = useMemo(() => {
    const totals = new Map<string, number>();
    seasonOrders.forEach((o) => {
      const label = o.linea || 'Senza linea';
      totals.set(label, (totals.get(label) || 0) + Number(o.total || 0));
    });
    return Array.from(totals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [seasonOrders]);

  const latestOrders = useMemo(() => {
    return [...orders]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 5);
  }, [orders]);

  return (
    <section className={`page dashboard ${hideValues ? 'privacy-on' : ''}`}>
      <header className="page-header">
        <div>
          <h2>Dashboard</h2>
          <p>Riepilogo rapido.</p>
        </div>
        <div className="filters">
          <select value={seasonKind} onChange={(e) => setSeasonKind(e.target.value as 'FW' | 'SS')}>
            <option value="FW">FW</option>
            <option value="SS">SS</option>
          </select>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {Array.from({ length: 6 }, (_, i) => now.getFullYear() - 2 + i).map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <button
            type="button"
            className={`ghost icon-button privacy-toggle has-tip ${hideValues ? 'active' : ''}`}
            onClick={() => setHideValues((v) => !v)}
            aria-label={hideValues ? 'Mostra valori' : 'Nascondi valori'}
            data-tip={hideValues ? 'Mostra valori' : 'Nascondi valori'}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              focusable="false"
            >
              {hideValues ? (
                <>
                  <path
                    d="M3 3l18 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M10.58 10.58a2 2 0 002.84 2.84"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M9.9 5.08A10.46 10.46 0 0112 4c6 0 10 8 10 8a18.36 18.36 0 01-3.2 4.36M6.61 6.61A18.44 18.44 0 002 12s4 8 10 8c1.23 0 2.39-.21 3.47-.6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : (
                <>
                  <path
                    d="M2 12s4-8 10-8 10 8 10 8-4 8-10 8-10-8-10-8z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M12 15a3 3 0 100-6 3 3 0 000 6z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </>
              )}
            </svg>
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="kpi-grid kpi-grid--editorial">
        <div className="kpi kpi--accent">
          <div className="kpi-head">
            <div>
              <div className="kpi-label">Provvigioni stagione</div>
              <div className="kpi-note">{selectedSeasonCode}</div>
            </div>
            <div className="kpi-chip">Stagione</div>
          </div>
          <div className="kpi-value">{formatCurrency(data?.invoicesMonth.total || 0)}</div>
          <div className="kpi-sub">{data?.invoicesMonth.count || 0} operazioni</div>
        </div>
        <div className="kpi kpi--accent-blue">
          <div className="kpi-head">
            <div>
              <div className="kpi-label">Totale venduto stagione</div>
              <div className="kpi-note">{selectedSeasonCode}</div>
            </div>
            <div className="kpi-chip">Fatturato</div>
          </div>
          <div className="kpi-value">{formatCurrency(seasonTotals.total)}</div>
          <div className="kpi-sub">{seasonTotals.count || 0} ordini</div>
        </div>
        <div className="kpi kpi--accent-orange">
          <div className="kpi-head">
            <div>
              <div className="kpi-label">Da incassare stagione</div>
              <div className="kpi-note">Ordini aperti {selectedSeasonCode}</div>
            </div>
            <div className="kpi-chip">Stagione</div>
          </div>
          <div className="kpi-value">{formatCurrency(data?.invoicesPending.total || 0)}</div>
          <div className="kpi-sub">{data?.invoicesPending.count || 0} posizioni</div>
        </div>
        <div className="kpi kpi--accent-rose">
          <div className="kpi-head">
            <div>
              <div className="kpi-label">Spese anno</div>
              <div className="kpi-note">Movimenti registrati nel {year}</div>
            </div>
            <div className="kpi-chip">Anno</div>
          </div>
          <div className="kpi-value">{formatCurrency(data?.expensesMonth.total || 0)}</div>
          <div className="kpi-sub">{data?.expensesMonth.count || 0} movimenti</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3>Focus stagione {selectedSeasonCode}</h3>
        </div>
        <div className="metric-grid">
          <div className="mini-kpi">
            <div className="mini-kpi-label">Provvigioni</div>
            <div className="mini-kpi-value">{formatCurrency(seasonCommission)}</div>
          </div>
          <div className="mini-kpi">
            <div className="mini-kpi-label">Fatturato</div>
            <div className="mini-kpi-value">{formatCurrency(seasonTotals.total)}</div>
          </div>
          <div className="mini-kpi">
            <div className="mini-kpi-label">Ordini</div>
            <div className="mini-kpi-value">{seasonTotals.count}</div>
          </div>
          <div className="mini-kpi">
            <div className="mini-kpi-label">Ordine medio</div>
            <div className="mini-kpi-value">{formatCurrency(seasonTotals.avg)}</div>
          </div>
        </div>
        <div className="dashboard-split">
          <div>
            <div className="section-title">Top clienti</div>
            <div className="list">
              {topCustomersSeason.length === 0 && (
                <div className="muted">Nessun dato per la stagione {selectedSeasonCode}.</div>
              )}
              {topCustomersSeason.map(([label, total]) => (
                <div key={label} className="list-row">
                  <span>{label}</span>
                  <strong className="money-value">{formatCurrency(total)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="section-title">Top aziende mandanti</div>
            <div className="list">
              {topCompaniesSeason.length === 0 && (
                <div className="muted">Nessun dato per la stagione {selectedSeasonCode}.</div>
              )}
              {topCompaniesSeason.map(([label, total]) => (
                <div key={label} className="list-row">
                  <span>{label}</span>
                  <strong className="money-value">{formatCurrency(total)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="section-title">Top linee</div>
            <div className="list">
              {topLinesSeason.length === 0 && (
                <div className="muted">Nessun dato per la stagione {selectedSeasonCode}.</div>
              )}
              {topLinesSeason.map(([label, total]) => (
                <div key={label} className="list-row">
                  <span>{label}</span>
                  <strong className="money-value">{formatCurrency(total)}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="dashboard-mini-grid">
        <div className="card">
          <div className="card-header">
            <h3>Ultimi ordini</h3>
          </div>
          <div className="list">
            {latestOrders.length === 0 && (
              <div className="muted">Nessun ordine recente.</div>
            )}
            {latestOrders.map((row) => (
              <div key={row.id} className="list-row">
                <span>{row.customer || 'Cliente'} · {row.mandating_company || 'Azienda'}</span>
                <strong className="money-value">{formatCurrency(Number(row.total))}</strong>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Prossimi appuntamenti</h3>
          </div>
          <div className="card-note">Oggi: {data?.todayEvents ?? 0} appuntamenti</div>
          <div className="list">
            {(data?.upcomingEvents || []).length === 0 && (
              <div className="muted">Nessun appuntamento nei prossimi 7 giorni.</div>
            )}
            {(data?.upcomingEvents || []).map((row) => (
              <div key={row.id} className="list-row">
                <span>{row.title}</span>
                <strong>{formatEventDate(row.start_at)}</strong>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Note rapide</h3>
          </div>
          <textarea
            className="dashboard-notes"
            placeholder="Scrivi qui promemoria o note operative..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={8}
          />
          <div className="card-note">Salvate localmente su questo browser.</div>
        </div>
      </div>
    </section>
  );
}

