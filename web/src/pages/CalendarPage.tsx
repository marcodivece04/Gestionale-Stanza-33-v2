import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Agent, CalendarEvent, Customer } from '../types';
import { humanizeError } from '../lib/errors';
import { sanitizeText } from '../lib/inputs';

const monthNames = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
];
const weekDays = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

const emptyEvent = {
  customer_id: '',
  agent_id: '',
  title: '',
  start_at: '',
  end_at: '',
  location: '',
  notes: '',
};

function startOfWeek(date: Date) {
  const d = new Date(date);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfWeek(date: Date) {
  const d = startOfWeek(date);
  d.setDate(d.getDate() + 7);
  return d;
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1, 0, 0, 0, 0);
}

function toIso(value: string) {
  const date = new Date(value);
  return date.toISOString();
}

function toLocalInput(value: string) {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatEventDate(value: string) {
  const date = new Date(value);
  return date.toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function CalendarPage() {
  const [cursor, setCursor] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [multiAgentsEnabled, setMultiAgentsEnabled] = useState(false);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyEvent });
  const [editingId, setEditingId] = useState<number | null>(null);

  const range = useMemo(() => {
    return { start: startOfMonth(cursor), end: endOfMonth(cursor) };
  }, [cursor]);

  async function load() {
    const [eventData, customerData, multiSetting] = await Promise.all([
      api.listCalendarEvents({ start: range.start.toISOString(), end: range.end.toISOString() }),
      api.listCustomers(),
      api.getSetting('multi_agents_enabled').catch(() => ({ key: 'multi_agents_enabled', value: '' })),
    ]);
    setEvents(eventData);
    setCustomers(customerData);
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
    setError('');
    load().catch((err) => setError(humanizeError((err as Error).message)));
  }, [range.start, range.end]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled: boolean }>).detail;
      const enabled = Boolean(detail?.enabled);
      setMultiAgentsEnabled(enabled);
      if (enabled) {
        api.listAgents().then(setAgents).catch(() => setAgents([]));
      } else {
        setAgents([]);
        setForm((prev) => ({ ...prev, agent_id: '' }));
      }
    };
    window.addEventListener('multiAgentsUpdated', handler);
    return () => window.removeEventListener('multiAgentsUpdated', handler);
  }, []);

  function openCreate(day?: Date) {
    const base = day || cursor;
    const start = new Date(base);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start);
    end.setHours(10, 0, 0, 0);
    setForm({
      ...emptyEvent,
      start_at: toLocalInput(start.toISOString()),
      end_at: toLocalInput(end.toISOString()),
    });
    setEditingId(null);
    setFormOpen(true);
  }

  function openEdit(row: CalendarEvent) {
    setForm({
      customer_id: row.customer_id ? String(row.customer_id) : '',
      agent_id: row.agent_id ? String(row.agent_id) : '',
      title: row.title,
      start_at: toLocalInput(row.start_at),
      end_at: toLocalInput(row.end_at),
      location: row.location || '',
      notes: row.notes || '',
    });
    setEditingId(row.id);
    setFormOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const start = new Date(form.start_at);
      const end = new Date(start);
      end.setHours(end.getHours() + 1);
      const payload = {
        customer_id: form.customer_id ? Number(form.customer_id) : null,
        agent_id: multiAgentsEnabled && form.agent_id ? Number(form.agent_id) : null,
        title: form.title,
        start_at: toIso(form.start_at),
        end_at: end.toISOString(),
        location: form.location,
        notes: form.notes,
      };
      if (editingId) {
        await api.updateCalendarEvent(editingId, payload);
      } else {
        await api.createCalendarEvent(payload);
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(humanizeError((err as Error).message));
    }
  }

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach((event) => {
      const key = new Date(event.start_at).toISOString().slice(0, 10);
      const items = map.get(key) || [];
      items.push(event);
      map.set(key, items);
    });
    return map;
  }, [events]);

  const monthDays = useMemo(() => {
    const start = startOfMonth(cursor);
    const startGrid = startOfWeek(start);
    const end = endOfMonth(cursor);
    const endGrid = endOfWeek(end);
    const days: Date[] = [];
    const current = new Date(startGrid);
    while (current < endGrid) {
      days.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    return days;
  }, [cursor]);

  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: 7 }, (_, i) => now - 3 + i);
  }, []);

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Calendario</h2>
          <p>Pianifica appuntamenti e visite clienti.</p>
        </div>
        <div className="filters calendar-filters">
          <div className="calendar-selects">
            <label className="has-tip" data-tip="Seleziona il mese">
              <select
                value={cursor.getMonth()}
                onChange={(e) => {
                  const d = new Date(cursor);
                  d.setMonth(Number(e.target.value));
                  setCursor(d);
                }}
              >
                {monthNames.map((m, i) => (
                  <option key={m} value={i}>{m}</option>
                ))}
              </select>
            </label>
            <label className="has-tip" data-tip="Seleziona l'anno">
              <select
                value={cursor.getFullYear()}
                onChange={(e) => {
                  const d = new Date(cursor);
                  d.setFullYear(Number(e.target.value));
                  setCursor(d);
                }}
              >
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="has-tip" data-tip="Crea un nuovo appuntamento" onClick={() => openCreate()}>
            Nuovo appuntamento
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <div className="calendar-month-grid">
        {weekDays.map((d) => (
          <div key={d} className="calendar-weekday">{d}</div>
        ))}
        {monthDays.map((day) => {
          const key = day.toISOString().slice(0, 10);
          const isCurrentMonth = day.getMonth() === cursor.getMonth();
          const dayEvents = eventsByDay.get(key) || [];
          const dayLabel = day.toLocaleDateString('it-IT', {
            weekday: 'long',
            day: '2-digit',
            month: 'short',
          });
          return (
            <div
              key={key}
              className={`calendar-day ${isCurrentMonth ? '' : 'calendar-day--muted'}`}
              data-tip="Clicca per aggiungere appuntamento"
              role="button"
              tabIndex={0}
              onClick={() => openCreate(day)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openCreate(day);
                }
              }}
            >
              <span className="calendar-day__date">
                <span className="calendar-day__num">{day.getDate()}</span>
                <span className="calendar-day__label">{dayLabel}</span>
              </span>
              {dayEvents.slice(0, 2).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  className="calendar-day__event"
                  data-tip="Modifica appuntamento"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEdit(ev);
                  }}
                >
                  {ev.title}
                </button>
              ))}
              {dayEvents.length > 2 && (
                <span className="calendar-day__more">+{dayEvents.length - 2} altri</span>
              )}
            </div>
          );
        })}
      </div>

      {formOpen && (
        <div className="modal-backdrop" onClick={() => setFormOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingId ? 'Modifica appuntamento' : 'Nuovo appuntamento'}</h3>
              <button className="ghost" onClick={() => setFormOpen(false)}>Chiudi</button>
            </div>
            <form className="form-grid" onSubmit={submit}>
              <label>
                <span className="field-label" data-tip="Associa l'appuntamento a un cliente">
                  Cliente
                </span>
                <select value={form.customer_id} onChange={(e) => setForm((p) => ({ ...p, customer_id: e.target.value }))}>
                  <option value="">Seleziona cliente</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="field-label" data-tip="Breve descrizione dell'appuntamento">
                  Titolo
                </span>
                <input
                  value={form.title}
                  maxLength={120}
                  onChange={(e) => setForm((p) => ({ ...p, title: sanitizeText(e.target.value, 120) }))}
                  required
                />
              </label>
              <label>
                <span className="field-label" data-tip="Data e ora di inizio">
                  Inizio
                </span>
                <input
                  type="datetime-local"
                  value={form.start_at}
                  onChange={(e) =>
                    setForm((p) => {
                      const start = new Date(e.target.value);
                      const end = new Date(start);
                      end.setHours(end.getHours() + 1);
                      return { ...p, start_at: e.target.value, end_at: toLocalInput(end.toISOString()) };
                    })
                  }
                  required
                />
              </label>
              {multiAgentsEnabled && (
                <label>
                  <span className="field-label" data-tip="Agente assegnato all'appuntamento (opzionale)">
                    Agente
                  </span>
                  <select value={form.agent_id} onChange={(e) => setForm((p) => ({ ...p, agent_id: e.target.value }))}>
                    <option value="">Seleziona agente</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>{agent.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                <span className="field-label" data-tip="Indirizzo o luogo dell'appuntamento">
                  Luogo
                </span>
                <input
                  value={form.location}
                  maxLength={120}
                  onChange={(e) => setForm((p) => ({ ...p, location: sanitizeText(e.target.value, 120) }))}
                />
              </label>
              <label>
                <span className="field-label" data-tip="Note aggiuntive o promemoria">
                  Note
                </span>
                <input
                  value={form.notes}
                  maxLength={200}
                  onChange={(e) => setForm((p) => ({ ...p, notes: sanitizeText(e.target.value, 200) }))}
                />
              </label>
              <div className="form-actions">
                <button type="submit">{editingId ? 'Salva' : 'Crea'}</button>
                {editingId && (
                  <button
                    type="button"
                    className="ghost danger"
                    onClick={async () => {
                      await api.deleteCalendarEvent(editingId);
                      setFormOpen(false);
                      await load();
                    }}
                  >
                    Elimina
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}


