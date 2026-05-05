import React, { useEffect, useMemo, useState } from 'react';
import AuthPage from './pages/AuthPage';
import AdminPage from './pages/AdminPage';
import DashboardPage from './pages/DashboardPage';
import CustomersPage from './pages/CustomersPage';
import ExpensesPage from './pages/ExpensesPage';
import MandatesPage from './pages/MandatesPage';
import SettingsPage from './pages/SettingsPage';
import CalendarPage from './pages/CalendarPage';
import AgentsPage from './pages/AgentsPage';
import { Layout } from './components/Layout';
import { OnboardingWizard } from './components/OnboardingWizard';
import OrdersPage from './pages/OrdersPage';

const pages: Record<string, React.ReactNode> = {
  dashboard: <DashboardPage />,
  customers: <CustomersPage />,
  orders: <OrdersPage />,
  agents: <AgentsPage />,
  expenses: <ExpensesPage />,
  mandates: <MandatesPage />,
  calendar: <CalendarPage />,
  settings: <SettingsPage />,
};

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('flowagent_token') || '');
  const [page, setPage] = useState('dashboard');

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ page: string }>).detail;
      if (detail?.page && pages[detail.page]) {
        setPage(detail.page);
      }
    };
    window.addEventListener('navigate', handler);
    return () => window.removeEventListener('navigate', handler);
  }, []);

  const content = useMemo(() => pages[page] || pages.dashboard, [page]);
  const role = useMemo(() => {
    if (!token) return 'user';
    const parts = token.split('.');
    if (parts.length < 2) return 'user';
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      return payload?.role || 'user';
    } catch {
      return 'user';
    }
  }, [token]);

  if (!token) {
    return (
      <AuthPage
        onAuth={(newToken) => {
          localStorage.setItem('flowagent_token', newToken);
          setToken(newToken);
        }}
      />
    );
  }

  if (role === 'admin') {
    return (
      <AdminPage
        onLogout={() => {
          localStorage.removeItem('flowagent_token');
          setToken('');
        }}
      />
    );
  }

  return (
    <>
      <OnboardingWizard />
      <Layout
        page={page}
        onNavigate={setPage}
        onLogout={() => {
          localStorage.removeItem('flowagent_token');
          setToken('');
        }}
      >
        {content}
      </Layout>
    </>
  );
}
