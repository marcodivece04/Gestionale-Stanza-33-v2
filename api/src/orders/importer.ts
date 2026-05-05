import fs from 'fs';
import path from 'path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse: any = require('pdf-parse');
import { query } from '../db';

type ImportInput = {
  userId: number;
  source: 'imap' | 'watch';
  sourceId: string;
  filename: string;
  subject?: string;
  receivedAt?: Date;
  buffer: Buffer;
};

type CustomerRow = { id: number; name: string };
type CompanyRow = { id: number; name: string };

function safeName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function ensureDir(dir: string) {
  await fs.promises.mkdir(dir, { recursive: true });
}

function parseDate(value: string | null) {
  if (!value) return null;
  const parts = value.split(/[\/\-\.]/).map((p) => p.trim());
  if (parts.length < 3) return null;
  const [d, m, y] = parts;
  const year = y.length === 2 ? `20${y}` : y;
  const iso = `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return iso;
}

function detectTotal(text: string) {
  const regexes = [
    /totale\s*[:\-]?\s*€?\s*([\d\.\,]+)/i,
    /totale\s*ordine\s*[:\-]?\s*€?\s*([\d\.\,]+)/i,
    /importo\s*totale\s*[:\-]?\s*€?\s*([\d\.\,]+)/i,
    /totale\s*documento\s*[:\-]?\s*€?\s*([\d\.\,]+)/i,
    /tot\.\s*documento\s*[:\-]?\s*€?\s*([\d\.\,]+)/i,
    /totale\s*complessivo\s*[:\-]?\s*€?\s*([\d\.\,]+)/i,
  ];
  for (const re of regexes) {
    const match = text.match(re);
    if (match?.[1]) {
      const cleaned = match[1].replace(/\./g, '').replace(',', '.');
      const num = Number(cleaned);
      if (Number.isFinite(num)) return num;
    }
  }
  // Fallback: find all currency-like numbers and pick the largest.
  const candidates: number[] = [];
  const fallbackRegex = /\b(?:€\s*)?(\d{1,3}(?:[\.\s]\d{3})*(?:,\d{2})?)\b/g;
  let match: RegExpExecArray | null;
  while ((match = fallbackRegex.exec(text)) !== null) {
    const raw = match[1];
    const cleaned = raw.replace(/[\.\s]/g, '').replace(',', '.');
    const num = Number(cleaned);
    if (Number.isFinite(num)) candidates.push(num);
  }
  if (candidates.length) {
    return Math.max(...candidates);
  }
  return null;
}

function detectDate(text: string) {
  const labeled = text.match(/data\s*(ordine|documento)?\s*[:\-]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/i);
  if (labeled?.[2]) return parseDate(labeled[2]);
  const match = text.match(/\b(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\b/);
  return match?.[1] ? parseDate(match[1]) : null;
}

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripCompanySuffix(name: string) {
  const suffixes = [
    'srl',
    's r l',
    'srls',
    's r l s',
    'spa',
    's p a',
    'snc',
    's n c',
    'sas',
    's a s',
    'societa',
  ];
  let clean = normalizeText(name);
  for (const suffix of suffixes) {
    clean = clean.replace(new RegExp(`\\b${suffix}\\b`, 'g'), '');
  }
  return clean.replace(/\s+/g, ' ').trim();
}

function scoreMatch(name: string, text: string) {
  const normalizedName = stripCompanySuffix(name);
  if (!normalizedName) return 0;
  if (text.includes(normalizedName)) return 1;
  const tokens = normalizedName.split(' ').filter((t) => t.length >= 3);
  if (!tokens.length) return 0;
  const hits = tokens.filter((t) => text.includes(t)).length;
  return hits / tokens.length;
}

function bestMatch<T extends { id: number; name: string }>(items: T[], rawText: string) {
  const text = normalizeText(rawText);
  let best: { item: T; score: number } | null = null;
  for (const item of items) {
    const score = scoreMatch(item.name, text);
    if (!best || score > best.score) best = { item, score };
  }
  if (best && best.score >= 0.6) return best.item;
  return null;
}

async function createOrderFromImport(params: {
  userId: number;
  customerId: number;
  companyId: number;
  total: number;
  date: string;
  notes: string;
}) {
  const rows = await query<{ id: number }>(
    `INSERT INTO orders (user_id, customer_id, mandating_company_id, brand_id, line_id, order_number, linea, season, date, total, quantity, notes, status)
     VALUES ($1, $2, $3, NULL, NULL, NULL, NULL, '', $4, $5, $6, $7, 'OPEN')
     RETURNING id`,
    [params.userId, params.customerId, params.companyId, params.date, params.total, 1, params.notes]
  );
  return rows[0]?.id ?? null;
}

export async function handleOrderImport(input: ImportInput, storageDir: string) {
  const userId = input.userId;
  const fileBase = `${Date.now()}-${safeName(input.filename)}`;
  const userDir = path.join(storageDir, String(userId));
  await ensureDir(userDir);
  const storagePath = path.join(userDir, fileBase);
  await fs.promises.writeFile(storagePath, input.buffer);

  let extractedText = '';
  try {
    const parsed = await pdfParse(input.buffer);
    extractedText = parsed.text || '';
  } catch {
    extractedText = '';
  }

  const customers = await query<CustomerRow>(
    'SELECT id, name FROM customers WHERE user_id = $1',
    [userId]
  );
  const companies = await query<CompanyRow>(
    'SELECT id, name FROM mandating_companies WHERE user_id = $1',
    [userId]
  );

  const combinedText = [extractedText, input.subject || '', input.filename].join(' ');
  const detectedCustomer = bestMatch(customers, combinedText);
  const detectedCompany = bestMatch(companies, combinedText);
  const detectedTotal = detectTotal(combinedText);
  const detectedDate = detectDate(combinedText);

  const baseNotes = `Import ordine da ${input.source.toUpperCase()}: ${input.filename}`;
  let createdOrderId: number | null = null;
  let status = 'NEEDS_REVIEW';
  let error: string | null = null;

  if (detectedCustomer && detectedCompany && detectedTotal && detectedDate) {
    createdOrderId = await createOrderFromImport({
      userId,
      customerId: detectedCustomer.id,
      companyId: detectedCompany.id,
      total: detectedTotal,
      date: detectedDate,
      notes: baseNotes,
    });
    status = createdOrderId ? 'CREATED' : 'NEEDS_REVIEW';
  }

  await query(
    `INSERT INTO order_imports
      (user_id, source, source_id, filename, storage_path, subject, received_at, status,
       detected_customer_id, detected_mandating_company_id, detected_total, detected_date, order_id, error)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT (user_id, source, source_id) DO NOTHING`,
    [
      userId,
      input.source,
      input.sourceId,
      input.filename,
      storagePath,
      input.subject || null,
      input.receivedAt || null,
      status,
      detectedCustomer?.id || null,
      detectedCompany?.id || null,
      detectedTotal || null,
      detectedDate || null,
      createdOrderId,
      error,
    ]
  );

  console.log('[orders-import] processed', input.filename, status);
  return { status, createdOrderId };
}




