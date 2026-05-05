import React, { useEffect, useState } from 'react';
import { api } from '../api';
import agentxLogo from '../assets/agentx-logo.jpg';

type NavItem = { key: string; label: string };

const items: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'calendar', label: 'Calendario' },
  { key: 'orders', label: 'Ordini' },
  { key: 'mandates', label: 'Aziende Mandanti' },
  { key: 'customers', label: 'Clienti' },
  { key: 'agents', label: 'Agenti' },
  { key: 'expenses', label: 'Spese' },
  { key: 'settings', label: 'Impostazioni' },
];

const pageTitle = items.reduce<Record<string, string>>((acc, item) => {
  acc[item.key] = item.label;
  return acc;
}, {});

const navIcons: Record<string, React.ReactNode> = {
  dashboard: '\u{1F4CA}',
  calendar: '\u{1F4C6}',
  orders: '\u{1F9FE}',
  mandates: '\u{1F3E2}',
  customers: '\u{1F465}',
  agents: '\u{1F9D1}\u{200D}\u{1F4BC}',
  expenses: '\u{1F4B8}',
  settings: '\u2699\uFE0F',
};

export function Layout({
  page,
  onNavigate,
  onLogout,
  children,
}: {
  page: string;
  onNavigate: (key: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [companyName, setCompanyName] = useState('Azienda');
  const [multiAgentsEnabled, setMultiAgentsEnabled] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    api.getSetting('company_name')
      .then((row) => setCompanyName(row.value || 'Azienda'))
      .catch(() => setCompanyName('Azienda'));
    api.getSetting('multi_agents_enabled')
      .then((row) => setMultiAgentsEnabled(String(row.value || '').trim() === 'true'))
      .catch(() => setMultiAgentsEnabled(false));
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ name: string }>).detail;
      if (detail?.name) setCompanyName(detail.name);
    };
    window.addEventListener('companyNameUpdated', handler);
    const multiHandler = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled: boolean }>).detail;
      if (detail) setMultiAgentsEnabled(Boolean(detail.enabled));
    };
    window.addEventListener('multiAgentsUpdated', multiHandler);
    return () => {
      window.removeEventListener('companyNameUpdated', handler);
      window.removeEventListener('multiAgentsUpdated', multiHandler);
    };
  }, []);

  useEffect(() => {
    document.documentElement.removeAttribute('data-theme');
  }, []);

  useEffect(() => {
    if (!multiAgentsEnabled && page === 'agents') {
      onNavigate('dashboard');
    }
  }, [multiAgentsEnabled, page, onNavigate]);

  return (
    <div className="shell">
      <div className={`sidebar-backdrop ${sidebarOpen ? 'show' : ''}`} onClick={() => setSidebarOpen(false)} />
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand-hero">
            <div className="brand-logo" aria-hidden="true">
              <img src={agentxLogo} alt="Mercurius 33" />
            </div>
            <div className="brand-info">
              <div className="brand-kicker">Bentornato</div>
              <div className="brand-name">{companyName}</div>
              <div className="brand-tag">Mercurius 33</div>
            </div>
          </div>
        </div>

        <div className="nav-panel">
          <div className="nav-label">Navigazione</div>
          <nav className="nav">
            {items
              .filter((item) => (item.key === 'agents' ? multiAgentsEnabled : true))
              .map((item) => (
              <button
                key={item.key}
                className={`nav-item ${page === item.key ? 'active' : ''}`}
                onClick={() => {
                  onNavigate(item.key);
                  setSidebarOpen(false);
                }}
                type="button"
              >
                <span className="nav-item__icon">{navIcons[item.key]}</span>
                <span className="nav-item__label">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar-footer">
          <button className="ghost" onClick={onLogout} type="button">
            Logout
          </button>
        </div>
      </aside>
      <main className="content">
        <div className="mobile-bar">
          <div className="mobile-brand">
            <div className="brand-logo" aria-hidden="true">
              <img src={agentxLogo} alt="Mercurius 33" />
            </div>
            <div>
              <div className="brand-kicker">Bentornato</div>
              <div className="brand-name">{companyName}</div>
            </div>
          </div>
          <div className="mobile-context">
            <div className="mobile-title">{pageTitle[page] || 'Dashboard'}</div>
            <div className="mobile-subtitle">Sezione</div>
          </div>
          <button type="button" className="ghost icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="Apri menu">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4 7h16M4 12h16M4 17h16"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        {children}
      </main>
    </div>
  );
}



