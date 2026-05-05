import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { AdminUser, AuditLog } from '../types';
import { humanizeError } from '../lib/errors';

type Tab = 'users' | 'audit' | 'reset';

function buildPassword(length = 12) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%';
  const pick = (chars: string) => chars[Math.floor(Math.random() * chars.length)];
  const all = upper + lower + digits + symbols;
  const base = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (base.length < length) base.push(pick(all));
  return base.sort(() => Math.random() - 0.5).join('');
}

function toCsv(rows: AuditLog[]) {
  const header = ['created_at', 'action', 'entity', 'entity_id', 'user_id', 'ip'];
  const lines = rows.map((row) => [
    row.created_at,
    row.action,
    row.entity || '',
    row.entity_id ?? '',
    row.user_id ?? '',
    row.ip || '',
  ]);
  return [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

export default function AdminPage({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('all');
  const [auditEntity, setAuditEntity] = useState('all');

  useEffect(() => {
    if (tab === 'users') {
      api.listAdminUsers()
        .then(setUsers)
        .catch((err) => setError(humanizeError((err as Error).message)));
    }
    if (tab === 'audit') {
      api.listAuditLogs()
        .then(setLogs)
        .catch((err) => setError(humanizeError((err as Error).message)));
    }
  }, [tab]);

  const activeLogs = useMemo(() => {
    const normalized = logs.map((row) => ({
      ...row,
      created_at: new Date(row.created_at).toLocaleString('it-IT'),
    }));
    const term = auditSearch.trim().toLowerCase();
    return normalized.filter((row) => {
      if (auditAction !== 'all' && row.action !== auditAction) return false;
      if (auditEntity !== 'all' && (row.entity || '-') !== auditEntity) return false;
      if (!term) return true;
      const blob = `${row.action} ${row.entity || ''} ${row.ip || ''} ${row.user_id || ''}`.toLowerCase();
      return blob.includes(term);
    });
  }, [logs, auditAction, auditEntity, auditSearch]);

  const actionOptions = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((row) => set.add(row.action));
    return Array.from(set.values()).sort();
  }, [logs]);

  const entityOptions = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((row) => set.add(row.entity || '-'));
    return Array.from(set.values()).sort();
  }, [logs]);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      if (resetPassword !== resetConfirm) {
        setError('Le password non coincidono.');
        return;
      }
      await api.resetUserPassword({ email: resetEmail, password: resetPassword });
      setSuccess('Password aggiornata.');
      setResetPassword('');
      setResetConfirm('');
    } catch (err) {
      setError(humanizeError((err as Error).message));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page admin-page">
      <header className="page-header">
        <div>
          <h2>Console amministrazione</h2>
          <p>Gestione utenti, sicurezza e audit log.</p>
        </div>
        <div className="page-actions">
          <button className="ghost" onClick={onLogout} type="button">Logout</button>
        </div>
      </header>

      <div className="admin-tabs">
        <button className={`admin-tab ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')} type="button">
          Utenti
        </button>
        <button className={`admin-tab ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')} type="button">
          Audit log
        </button>
        <button className={`admin-tab ${tab === 'reset' ? 'active' : ''}`} onClick={() => setTab('reset')} type="button">
          Reset password
        </button>
      </div>

      {error && <div className="error">{error}</div>}
      {success && <div className="success">{success}</div>}

      {tab === 'users' && (
        <div className="card">
          <h3>Utenti registrati</h3>
          <div className="table admin-table">
            <div className="table-row head">
              <span>ID</span>
              <span>Email</span>
              <span>Ruolo</span>
              <span>Creato</span>
            </div>
            {users.map((row) => (
              <div key={row.id} className="table-row">
                <span>{row.id}</span>
                <span>{row.email}</span>
                <span>{row.role}</span>
                <span>{new Date(row.created_at).toLocaleDateString('it-IT')}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card">
          <h3>Audit log (ultimi 200)</h3>
          <div className="admin-filters">
            <input
              placeholder="Cerca per azione, entità, IP"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
            />
            <select value={auditAction} onChange={(e) => setAuditAction(e.target.value)}>
              <option value="all">Tutte le azioni</option>
              {actionOptions.map((action) => (
                <option key={action} value={action}>{action}</option>
              ))}
            </select>
            <select value={auditEntity} onChange={(e) => setAuditEntity(e.target.value)}>
              <option value="all">Tutte le entità</option>
              {entityOptions.map((entity) => (
                <option key={entity} value={entity}>{entity}</option>
              ))}
            </select>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const csv = toCsv(activeLogs);
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
                link.click();
                URL.revokeObjectURL(url);
              }}
            >
              Scarica CSV
            </button>
          </div>
          <div className="table admin-table">
            <div className="table-row head">
              <span>Data</span>
              <span>Azione</span>
              <span>Entità</span>
              <span>IP</span>
            </div>
            {activeLogs.map((row) => (
              <div key={row.id} className="table-row">
                <span>{row.created_at}</span>
                <span>{row.action}</span>
                <span>{row.entity || '-'}</span>
                <span>{row.ip || '-'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'reset' && (
        <div className="card">
          <h3>Reset password utente</h3>
          <form className="form-grid" onSubmit={handleReset}>
            <label>
              Email utente
              <input value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} type="email" required />
            </label>
            <label>
              Nuova password
              <input
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                type="password"
                required
              />
            </label>
            <label>
              Conferma password
              <input
                value={resetConfirm}
                onChange={(e) => setResetConfirm(e.target.value)}
                type="password"
                required
              />
            </label>
            <div className="form-actions">
              <button type="submit" disabled={loading}>
                {loading ? 'Aggiorno...' : 'Reset password'}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  const generated = buildPassword();
                  setResetPassword(generated);
                  setResetConfirm(generated);
                }}
              >
                Genera password
              </button>
            </div>
          </form>
          <div className="auth-hint" style={{ marginTop: 12 }}>
            La password deve contenere almeno 8 caratteri, una maiuscola, una minuscola e un numero.
          </div>
        </div>
      )}
    </section>
  );
}
