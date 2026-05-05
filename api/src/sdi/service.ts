import crypto from 'crypto';
import { query } from '../db';
import { parseFatturaPA } from './parser';
import { IncomingInvoice, SdiProvider } from './provider';

export type SdiImportRow = {
  id: number;
  user_id: number;
  provider: string;
  source_id: string;
  status: string;
  message?: string | null;
  created_at: string;
  received_at?: string | null;
};

type CategoryRule = { pattern: string; category: string };

async function saveImportLog(
  userId: number,
  provider: string,
  sourceId: string,
  status: string,
  message?: string
): Promise<SdiImportRow> {
  const rows = await query<SdiImportRow>(
    `INSERT INTO sdi_imports (user_id, provider, source_id, status, message)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [userId, provider, sourceId, status, message || null]
  );
  return rows[0];
}

async function alreadyImported(userId: number, provider: string, sourceId: string): Promise<boolean> {
  const rows = await query<{ id: number }>(
    'SELECT id FROM sdi_imports WHERE user_id=$1 AND provider=$2 AND source_id=$3',
    [userId, provider, sourceId]
  );
  return rows.length > 0;
}

async function saveRaw(importId: number, xml: string) {
  const parsed = parseFatturaPA(xml);
  const hash = crypto.createHash('sha256').update(xml).digest('hex');
  await query(
    `INSERT INTO sdi_raw_invoices (import_id, xml, hash, invoice_date, supplier_name, supplier_vat, total, currency)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      importId,
      xml,
      hash,
      parsed.date || null,
      parsed.supplierName || null,
      parsed.supplierVat || null,
      parsed.total ?? null,
      parsed.currency || 'EUR',
    ]
  );
  return parsed;
}

function normalizeText(text: string) {
  return text.toLowerCase().trim();
}

async function loadCategoryRules(userId: number): Promise<CategoryRule[]> {
  return query<CategoryRule>(
    `SELECT pattern, category
     FROM expense_category_rules
     WHERE user_id = $1
     ORDER BY id DESC`,
    [userId]
  );
}

async function insertExpense(
  userId: number,
  parsed: ReturnType<typeof parseFatturaPA>,
  rules: CategoryRule[]
) {
  const date = parsed.date || new Date().toISOString().slice(0, 10);
  const amount = Number(parsed.total || 0);
  const noteParts = [parsed.number, parsed.supplierName, parsed.descriptionText].filter(Boolean);
  const note = noteParts.join(' - ');
  const category = classifyCategory(noteParts.join(' '), rules);
  await query(
    `INSERT INTO expenses (user_id, date, amount, category, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, date, amount, category, note]
  );
}

function classifyCategory(text: string, rules: CategoryRule[]) {
  const value = normalizeText(text);
  for (const rule of rules) {
    if (value.includes(normalizeText(rule.pattern))) return rule.category;
  }

  const baseRules: Array<{ category: string; keywords: string[] }> = [
    {
      category: 'Auto',
      keywords: [
        'benzina',
        'carburante',
        'gasolio',
        'diesel',
        'gpl',
        'metano',
        'autostrada',
        'parcheggio',
        'telepass',
        'bollo',
        'assicurazione',
        'rca',
        'kasko',
        'gomme',
        'tagliando',
        'manutenzione',
        'noleggio',
        'leasing',
      ],
    },
    {
      category: 'Pranzi/Cene',
      keywords: ['ristorante', 'pizzeria', 'bar', 'trattoria', 'osteria', 'cena', 'pranzo', 'colazione'],
    },
    {
      category: 'Telefonia & Connettivita',
      keywords: ['telefonia', 'telefono', 'sim', 'internet', 'fibra', 'dati', 'mobile'],
    },
    {
      category: 'Strumenti di lavoro',
      keywords: ['software', 'licenza', 'crm', 'pc', 'computer', 'laptop', 'tablet', 'pec', 'firma digitale', 'cloud', 'saas'],
    },
    { category: 'Commercialista', keywords: ['commercialista', 'studio', 'consulenza fiscale', 'contabilita'] },
    { category: 'Ufficio', keywords: ['cancelleria', 'cartoleria', 'stampante', 'toner', 'carta', 'ufficio', 'energia', 'elettricita'] },
    { category: 'Viaggi', keywords: ['hotel', 'albergo', 'b&b', 'volo', 'treno', 'taxi', 'ncc'] },
  ];

  for (const rule of baseRules) {
    if (rule.keywords.some((k) => value.includes(k))) return rule.category;
  }
  return 'Altro';
}

export async function importIncoming(
  userId: number,
  provider: SdiProvider,
  invoice: IncomingInvoice
) {
  if (await alreadyImported(userId, provider.name, invoice.sourceId)) return;

  const log = await saveImportLog(userId, provider.name, invoice.sourceId, 'PROCESSING');
  try {
    const parsed = await saveRaw(log.id, invoice.xml);
    const rules = await loadCategoryRules(userId);
    await insertExpense(userId, parsed, rules);
    await query('UPDATE sdi_imports SET status=$1, received_at=$2 WHERE id=$3', [
      'IMPORTED',
      invoice.receivedAt || null,
      log.id,
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Errore importazione';
    await query('UPDATE sdi_imports SET status=$1, message=$2 WHERE id=$3', [
      'FAILED',
      message,
      log.id,
    ]);
  }
}

export async function runSdiSync(provider: SdiProvider) {
  const users = await query<{ id: number }>('SELECT id FROM users');
  for (const user of users) {
    const incoming = await provider.listIncoming(user.id);
    for (const invoice of incoming) {
      await importIncoming(user.id, provider, invoice);
    }
  }
}
