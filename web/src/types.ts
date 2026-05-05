export type Customer = {
  id: number;
  name: string;
  customer_code?: string | null;
  city?: string | null;
  province?: string | null;
  cap?: string | null;
  state?: string | null;
  store_signage?: string | null;
  legal_address?: string | null;
  store_location?: string | null;
  payment_method?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  piva?: string | null;
  fiscal_code?: string | null;
  address?: string | null;
  iban?: string | null;
  pec?: string | null;
  unique_code?: string | null;
};

export type CustomerStats = {
  count: number;
  total: number;
  yearTotal: number;
  monthTotal: number;
  average: number;
  lastOrder: { date: string; total: number; mandating_company: string } | null;
  byCompany: {
    name: string;
    total: number;
    monthTotal: number;
    yearTotal: number;
    budget: number | null;
    percentTotal: number | null;
  }[];
};

export type Invoice = {
  id: number;
  number: string;
  date: string;
  mandating_company_id: number | null;
  mandating_company?: string | null;
  total: number;
  description?: string | null;
  vat_rate: string;
  status: string;
  total_with_vat?: number;
};

export type Expense = {
  id: number;
  date: string;
  amount: number;
  category: string;
  note?: string | null;
  agent_id?: number | null;
  agent_name?: string | null;
};

export type Mandate = {
  id: number;
  customer_id: number;
  mandating_company_id: number;
  mandating_company?: string;
  code: string;
  start_date?: string | null;
  end_date?: string | null;
  notes?: string | null;
  customer?: string;
};

export type MandatingCompany = {
  id: number;
  name: string;
  address?: string | null;
  legal_address?: string | null;
  operational_address?: string | null;
  city?: string | null;
  province?: string | null;
  email?: string | null;
  phone?: string | null;
  piva?: string | null;
  pec?: string | null;
  unique_code?: string | null;
  commission_rate?: number | null;
  budget?: number | null;
  notes?: string | null;
};

export type CompanyBrand = {
  id: number;
  mandating_company_id: number;
  name: string;
};

export type BrandLine = {
  id: number;
  brand_id: number;
  name: string;
};

export type Order = {
  id: number;
  customer_id: number;
  mandating_company_id: number;
  brand_id?: number | null;
  line_id?: number | null;
  agent_id?: number | null;
  customer?: string;
  mandating_company?: string;
  agent_name?: string | null;
  brand_name?: string | null;
  line_name?: string | null;
  order_number?: string | null;
  linea?: string | null;
  quantity?: number | null;
  progressive_number?: number | null;
  season: string;
  date: string;
  total: number;
  notes?: string | null;
  status: string;
};

export type RagnoImportResult = {
  companyId: number;
  created: number;
  updated: number;
  matched: number;
  duplicates: number;
  missing: string[];
  failed: string[];
  skipped: string[];
  totalRows: number;
};

export type RagnoPreviewRow = {
  customer_code: string;
  customer_name: string;
  quantity: number;
  total: number;
  linea?: string;
};

export type Season = {
  id: number;
  code: string;
  description?: string | null;
  created_at: string;
};

export type Agent = {
  id: number;
  name: string;
  last_name?: string | null;
  commission_percent?: number | null;
  email?: string | null;
  phone?: string | null;
};

export type CalendarEvent = {
  id: number;
  customer_id: number | null;
  agent_id?: number | null;
  customer?: string | null;
  agent_name?: string | null;
  title: string;
  start_at: string;
  end_at: string;
  location?: string | null;
  notes?: string | null;
};

export type Setting = { key: string; value: string };

export type DashboardSummary = {
  invoicesMonth: { count: number; total: number };
  invoicesYear: { count: number; total: number };
  invoicesPending: { count: number; total: number };
  expensesMonth: { count: number; total: number };
  topCustomers: { customer: string; total: number }[];
  mandatesByCustomer: { customer: string; total: number }[];
  monthlyTotals: { month: number; total: number }[];
  donut: { status: string; total: number }[];
  overdue: { customer: string; total: number; vat_rate: string; date: string; days: number }[];
  todayEvents: number;
  upcomingEvents: { id: number; title: string; start_at: string; end_at: string; customer: string | null }[];
};

export type SdiImport = {
  id: number;
  provider: string;
  source_id: string;
  status: string;
  message?: string | null;
  created_at: string;
  received_at?: string | null;
};

export type OrderImport = {
  id: number;
  source: string;
  source_id: string;
  filename: string;
  subject?: string | null;
  status: string;
  created_at: string;
  received_at?: string | null;
  detected_total?: number | null;
  detected_date?: string | null;
  detected_customer?: string | null;
  detected_mandating_company?: string | null;
  order_id?: number | null;
  error?: string | null;
};

export type AdminUser = {
  id: number;
  email: string;
  role: string;
  subscription_status?: string;
  created_at: string;
};

export type AuditLog = {
  id: number;
  user_id?: number | null;
  action: string;
  entity?: string | null;
  entity_id?: number | null;
  ip?: string | null;
  metadata?: unknown | null;
  created_at: string;
};



