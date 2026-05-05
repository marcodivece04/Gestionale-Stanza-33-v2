import React, { useState } from 'react';
import { api } from '../api';
import { humanizeError } from '../lib/errors';
import agentxLogo from '../assets/agentx-logo.jpg';

export default function AuthPage({ onAuth }: { onAuth: (token: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await api.login(email, password);
      onAuth(result.token);
    } catch (err) {
      setError(humanizeError((err as Error).message || ''));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth auth--pro">
      <div className="auth-shell">
        <section className="auth-hero">
          <div className="auth-brand">
            <div className="brand-mark brand-mark--logo auth-logo">
              <img src={agentxLogo} alt="Mercurius 33" />
            </div>
            <div>
              <div className="auth-overline">Mercurius 33 Workspace</div>
              <h1>Accesso sicuro al controllo finanziario.</h1>
              <p>Un ambiente professionale per monitorare ordini, clienti e performance in tempo reale.</p>
            </div>
          </div>
          <div className="auth-trust">
            <div className="trust-card">
              <div className="trust-title">Sicurezza &amp; dati</div>
              <p>Infrastruttura progettata per supportare cifratura, policy di accesso e audit log.</p>
            </div>
            <div className="trust-card">
              <div className="trust-title">Conformità</div>
              <p>Allineabile alle normative privacy (es. GDPR) con configurazioni e policy aziendali.</p>
            </div>
          </div>
          <div className="auth-list">
            <div>Accesso protetto con credenziali verificate</div>
            <div>Monitoraggio attività e tracciamento modifiche</div>
            <div>Backup e retention secondo policy del cliente</div>
          </div>
        </section>

        <section className="auth-panel auth-panel--pro">
          <div className="auth-header">
            <div>
              <div className="auth-overline">Area riservata</div>
              <h2>Bentornato</h2>
              <p>Inserisci le credenziali per continuare in sicurezza.</p>
            </div>
          </div>
          <form onSubmit={handleSubmit} className="auth-form">
            <label>
              Email aziendale
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                autoComplete="email"
                required
              />
            </label>
            <label>
              Password
              <div className="password-field">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Nascondi password' : 'Mostra password'}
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
                    {showPassword ? (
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
            </label>
            {error && <div className="error">{error}</div>}
            <button type="submit" disabled={loading}>
              {loading ? 'Attendere...' : 'Accedi'}
            </button>
          </form>
          <div className="auth-footnote">
            <span>Accesso riservato. L’uso implica accettazione delle policy aziendali sulla protezione dati.</span>
          </div>
          <div className="auth-switch">
            Accesso riservato agli utenti creati dall’amministratore.
          </div>
        </section>
      </div>
    </div>
  );
}
