import type { AdminUser, AuditLog, Agent, BrandLine, CalendarEvent, CompanyBrand, Customer, CustomerStats, DashboardSummary, Expense, Invoice, Mandate, MandatingCompany, Order, OrderImport, RagnoImportResult, RagnoPreviewRow, Season, Setting, SdiImport } from './types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

function getToken() {
  return localStorage.getItem('flowagent_token') || '';
}

type RequestOptions = RequestInit & {
  timeoutMs?: number;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('Content-Type', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs;
  const timeoutId = timeoutMs ? window.setTimeout(() => controller.abort(), timeoutMs) : null;
  const { timeoutMs: _timeoutMs, signal: _signal, ...rest } = options;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...rest, headers, signal: controller.signal });
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new Error('Timeout richiesta API');
    }
    throw error;
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }

  if (!res.ok) {
    const message = await res.text();
    throw new Error(message || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  async login(email: string, password: string) {
    return request<{ token: string; user: { id: number; email: string } }>(`/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  async register(email: string, password: string, privacyAccepted: boolean) {
    return request<{ token: string; user: { id: number; email: string } }>(`/auth/register`, {
      method: 'POST',
      body: JSON.stringify({ email, password, privacy_accepted: privacyAccepted }),
    });
  },
  listAdminUsers() {
    return request<AdminUser[]>('/admin/users');
  },
  listAuditLogs() {
    return request<AuditLog[]>('/admin/audit-logs');
  },
  resetUserPassword(payload: { email: string; password: string }) {
    return request<{ ok: true }>('/admin/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  listCustomers() {
    return request<Customer[]>('/customers');
  },
  createCustomer(payload: Omit<Customer, 'id'>, timeoutMs?: number) {
    return request<Customer>('/customers', { method: 'POST', body: JSON.stringify(payload), timeoutMs });
  },
  importCustomers(payload: Omit<Customer, 'id'>[]) {
    return request<{ created: number; failed: string[] }>('/customers/import', {
      method: 'POST',
      body: JSON.stringify({ items: payload }),
    });
  },
  updateCustomer(id: number, payload: Omit<Customer, 'id'>) {
    return request<Customer>(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteCustomer(id: number) {
    return request<{ ok: true }>(`/customers/${id}`, { method: 'DELETE' });
  },
  listAgents() {
    return request<Agent[]>('/agents');
  },
  createAgent(payload: AgentPayload) {
    return request<Agent>('/agents', { method: 'POST', body: JSON.stringify(payload) });
  },
  updateAgent(id: number, payload: AgentPayload) {
    return request<Agent>(`/agents/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteAgent(id: number) {
    return request<{ ok: true }>(`/agents/${id}`, { method: 'DELETE' });
  },
  getCustomerStats(id: number) {
    return request<CustomerStats>(`/customers/${id}/stats`);
  },
  listInvoices(year?: number) {
    const query = year ? `?year=${year}` : '';
    return request<Invoice[]>(`/invoices${query}`);
  },
  createInvoice(payload: Omit<Invoice, 'id' | 'mandating_company' | 'total_with_vat'>) {
    return request<Invoice>('/invoices', { method: 'POST', body: JSON.stringify(payload) });
  },
  updateInvoice(id: number, payload: Omit<Invoice, 'id' | 'mandating_company' | 'total_with_vat'>) {
    return request<Invoice>(`/invoices/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteInvoice(id: number) {
    return request<{ ok: true }>(`/invoices/${id}`, { method: 'DELETE' });
  },
  listExpenses() {
    return request<Expense[]>('/expenses');
  },
  createExpense(payload: Omit<Expense, 'id'>) {
    return request<Expense>('/expenses', { method: 'POST', body: JSON.stringify(payload) });
  },
  updateExpense(
    id: number,
    payload: Omit<Expense, 'id'> & { createRule?: boolean; ruleText?: string }
  ) {
    return request<Expense>(`/expenses/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteExpense(id: number) {
    return request<{ ok: true }>(`/expenses/${id}`, { method: 'DELETE' });
  },
  listMandates() {
    return request<Mandate[]>('/mandates');
  },
  listMandatingCompanies() {
    return request<MandatingCompany[]>('/mandating-companies');
  },
  listCompanyBrands(companyId: number) {
    return request<CompanyBrand[]>(`/mandating-companies/${companyId}/brands`);
  },
  createCompanyBrand(companyId: number, payload: { name: string }) {
    return request<CompanyBrand>(`/mandating-companies/${companyId}/brands`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateCompanyBrand(companyId: number, brandId: number, payload: { name: string }) {
    return request<CompanyBrand>(`/mandating-companies/${companyId}/brands/${brandId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  deleteCompanyBrand(companyId: number, brandId: number) {
    return request<{ ok: true }>(`/mandating-companies/${companyId}/brands/${brandId}`, { method: 'DELETE' });
  },
  listBrandLines(brandId: number) {
    return request<BrandLine[]>(`/mandating-companies/brands/${brandId}/lines`);
  },
  createBrandLine(brandId: number, payload: { name: string }) {
    return request<BrandLine>(`/mandating-companies/brands/${brandId}/lines`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateBrandLine(brandId: number, lineId: number, payload: { name: string }) {
    return request<BrandLine>(`/mandating-companies/brands/${brandId}/lines/${lineId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  deleteBrandLine(brandId: number, lineId: number) {
    return request<{ ok: true }>(`/mandating-companies/brands/${brandId}/lines/${lineId}`, { method: 'DELETE' });
  },
  createMandatingCompany(payload: Omit<MandatingCompany, 'id'>) {
    return request<MandatingCompany>('/mandating-companies', { method: 'POST', body: JSON.stringify(payload) });
  },
  updateMandatingCompany(id: number, payload: Omit<MandatingCompany, 'id'>) {
    return request<MandatingCompany>(`/mandating-companies/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteMandatingCompany(id: number) {
    return request<{ ok: true }>(`/mandating-companies/${id}`, { method: 'DELETE' });
  },
  listOrders() {
    return request<Order[]>('/orders');
  },
  listSeasons() {
    return request<Season[]>('/seasons');
  },
  createSeason(payload: { code: string; description?: string }) {
    return request<Season>('/seasons', { method: 'POST', body: JSON.stringify(payload) });
  },
  listCalendarEvents(range?: { start: string; end: string }) {
    const query = range ? `?start=${encodeURIComponent(range.start)}&end=${encodeURIComponent(range.end)}` : '';
    return request<CalendarEvent[]>(`/calendar-events${query}`);
  },
  createCalendarEvent(payload: Omit<CalendarEvent, 'id' | 'customer'>) {
    return request<CalendarEvent>('/calendar-events', { method: 'POST', body: JSON.stringify(payload) });
  },
  updateCalendarEvent(id: number, payload: Omit<CalendarEvent, 'id' | 'customer'>) {
    return request<CalendarEvent>(`/calendar-events/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteCalendarEvent(id: number) {
    return request<{ ok: true }>(`/calendar-events/${id}`, { method: 'DELETE' });
  },
  createOrder(payload: Omit<Order, 'id' | 'customer' | 'mandating_company'>) {
    return request<Order>('/orders', { method: 'POST', body: JSON.stringify(payload) });
  },
  importRagnoOrders(payload: {
    season: string;
    date: string;
    sourceLabel: string;
    companyName: string;
    agent_id?: number | null;
    global_note?: string;
    rows: Array<{
      customer_code: string;
      customer_name: string;
      total: number;
      block_admin?: string;
      block_commercial?: string;
    }>;
  }) {
    return request<RagnoImportResult>('/orders/import-ragno', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 120000,
    });
  },
  importRagnoPdf(payload: {
    season: string;
    date: string;
    sourceLabel: string;
    companyName: string;
    agent_id?: number | null;
    pdfBase64: string;
  }) {
    return request<RagnoImportResult>('/orders/import-ragno-pdf', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 120000,
    });
  },
  previewRagnoPdf(payload: { pdfBase64: string }) {
    return request<{ rows: RagnoPreviewRow[]; totalRows: number; skipped: string[] }>('/orders/preview-ragno-pdf', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 120000,
    });
  },
  updateOrder(id: number, payload: Omit<Order, 'id' | 'customer' | 'mandating_company'>) {
    return request<Order>(`/orders/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteOrder(id: number) {
    return request<{ ok: true }>(`/orders/${id}`, { method: 'DELETE' });
  },
  createMandate(payload: Omit<Mandate, 'id' | 'customer'>) {
    return request<Mandate>('/mandates', { method: 'POST', body: JSON.stringify(payload) });
  },
  updateMandate(id: number, payload: Omit<Mandate, 'id' | 'customer'>) {
    return request<Mandate>(`/mandates/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deleteMandate(id: number) {
    return request<{ ok: true }>(`/mandates/${id}`, { method: 'DELETE' });
  },
  getSetting(key: string) {
    return request<Setting>(`/settings/${key}`);
  },
  setSetting(payload: Setting) {
    return request<Setting>('/settings', { method: 'POST', body: JSON.stringify(payload) });
  },
  deleteAllOrders() {
    return request<{ ok: true; deleted: number }>('/settings/data/orders', { method: 'DELETE' });
  },
  deleteAllCustomers() {
    return request<{ ok: true; deleted: number }>('/settings/data/customers', { method: 'DELETE' });
  },
  getSummary(season: 'FW' | 'SS', year: number) {
    return request<DashboardSummary>(`/dashboard/summary?season=${season}&year=${year}`);
  },
  listSdiImports() {
    return request<SdiImport[]>('/sdi/imports');
  },
  listOrderImports() {
    return request<OrderImport[]>('/order-imports');
  },
  applyOrderImport(
    id: number,
    payload: {
      customer_id: number;
      mandating_company_id: number;
      brand_id?: number;
      line_id?: number;
      season: string;
      total: number;
      date: string;
      notes?: string;
      linea?: string;
    }
  ) {
    return request<{ ok: true; order_id: number | null }>(`/order-imports/${id}/apply`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
type AgentPayload = {
  name: string;
  last_name?: string;
  commission_percent?: string | number | null;
  email?: string;
  phone?: string;
};
