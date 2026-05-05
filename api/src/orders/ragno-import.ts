import { query } from '../db';
import { nextProgressiveNumber } from './progressive';

export type RagnoImportRow = {
  customer_code: string;
  customer_name: string;
  total: number;
  quantity?: number;
  linea?: string;
  block_admin?: string;
  block_commercial?: string;
  original_total?: string;
};

type CustomerRow = {
  id: number;
  name: string;
  customer_code?: string | null;
};

type AgentRow = {
  id: number;
};

type SettingRow = {
  value: string | null;
};

type MatchResult = {
  customer: CustomerRow | null;
  reason: 'exact' | 'compact' | 'missing';
};

function normalizeCustomerCode(value: string | null | undefined) {
  return String(value || '').replace(/\D+/g, '').slice(0, 6);
}

function normalizeText(value: string) {
  let text = String(value || '').trim().toUpperCase();
  text = text.replace(/^\([^)]*\)\s*-\s*/g, '');
  text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  text = text.replace(/["']/g, ' ');
  text = text.replace(/&/g, ' ');
  text = text.replace(/[^A-Z0-9]+/g, ' ');
  text = text.replace(/\b(SRL|S R L|SRLS|SAS|SNC|SPA|S P A|S A S|S N C|COOP|SOCIETA|COOPERATIVA|UNIPERSONALE|DI|E|C)\b/g, ' ');
  text = text.replace(/\b(BOUTIQUE|MERCERIA|STORE|SHOP|ABBIGLIAMENTO|MODA)\b/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

function compactNormalizedText(value: string) {
  return normalizeText(value).replace(/\s+/g, '');
}

function matchCustomerByName(name: string, customers: CustomerRow[]): MatchResult {
  const normalized = normalizeText(name);
  if (!normalized) return { customer: null, reason: 'missing' };

  const exact = customers.filter((row) => normalizeText(row.name) === normalized);
  if (exact.length === 1) {
    return { customer: exact[0], reason: 'exact' };
  }

  const compact = compactNormalizedText(name);
  const compactExact = customers.filter((row) => compactNormalizedText(row.name) === compact);
  if (compactExact.length === 1) {
    return { customer: compactExact[0], reason: 'compact' };
  }

  // Token overlap match: require high overlap to avoid false positives.
  const sourceTokens = normalized.split(' ').filter(Boolean);
  if (sourceTokens.length > 0) {
    const scored = customers
      .map((row) => {
        const candidate = normalizeText(row.name);
        const tokens = candidate.split(' ').filter(Boolean);
        if (!tokens.length) return { row, score: 0 };
        const overlap = sourceTokens.filter((t) => tokens.includes(t)).length;
        // Prevent false matches on a single shared surname (e.g. "IANNUZZI ...")
        if (sourceTokens.length >= 2 && overlap < 2) return { row, score: 0 };
        const score = overlap / Math.max(sourceTokens.length, tokens.length);
        return { row, score };
      })
      .filter((item) => item.score >= 0.6)
      .sort((a, b) => b.score - a.score);
    if (scored.length === 1 || (scored.length > 1 && scored[0].score > scored[1].score)) {
      return { customer: scored[0].row, reason: 'compact' };
    }
  }

  return { customer: null, reason: 'missing' };
}

function matchCustomerByCode(code: string, customers: CustomerRow[]) {
  const normalized = normalizeCustomerCode(code);
  if (!normalized) return null;
  const matches = customers.filter((row) => normalizeCustomerCode(row.customer_code) === normalized);
  if (matches.length === 1) return matches[0];
  return null;
}

async function ensureCompany(userId: number, companyName: string) {
  const existing = await query<{ id: number }>(
    'SELECT id FROM mandating_companies WHERE user_id = $1 AND upper(name) = upper($2) LIMIT 1',
    [userId, companyName]
  );
  if (existing[0]) return existing[0].id;

  const created = await query<{ id: number }>(
    'INSERT INTO mandating_companies (user_id, name) VALUES ($1, $2) RETURNING id',
    [userId, companyName]
  );
  return created[0].id;
}

async function ensureSeason(userId: number, season: string) {
  const existing = await query<{ id: number }>(
    'SELECT id FROM seasons WHERE user_id = $1 AND code = $2 LIMIT 1',
    [userId, season]
  );
  if (existing[0]) return existing[0].id;
  const created = await query<{ id: number }>(
    'INSERT INTO seasons (user_id, code) VALUES ($1, $2) RETURNING id',
    [userId, season]
  );
  return created[0].id;
}

async function findFrancescoDiVeceAgent(userId: number) {
  const rows = await query<AgentRow>(
    `SELECT id
     FROM agents
     WHERE user_id = $1
       AND upper(trim(name)) = 'FRANCESCO'
       AND upper(trim(COALESCE(last_name, ''))) = 'DI VECE'
     LIMIT 1`,
    [userId]
  );
  return rows[0]?.id || null;
}

async function isMultiAgentsEnabled(userId: number) {
  const rows = await query<SettingRow>(
    `SELECT value
     FROM settings
     WHERE user_id = $1 AND key = 'multi_agents_enabled'
     LIMIT 1`,
    [userId]
  );
  return String(rows[0]?.value || '').trim() === 'true';
}

export async function importRagnoOrders(params: {
  userId: number;
  season: string;
  date: string;
  sourceLabel: string;
  companyName: string;
  agentId?: number | null;
  globalNote?: string;
  rows: RagnoImportRow[];
}) {
  const { userId, season, date, sourceLabel, companyName, agentId, globalNote, rows } = params;
  const companyId = await ensureCompany(userId, companyName);
  await ensureSeason(userId, season);
  const multiAgentsEnabled = await isMultiAgentsEnabled(userId);
  const francescoAgentId = await findFrancescoDiVeceAgent(userId);
  const effectiveAgentId = agentId ?? francescoAgentId ?? null;
  if (multiAgentsEnabled && !effectiveAgentId) {
    throw new Error('In modalità multi agente devi prima creare l\'agente Francesco Di Vece.');
  }

  const customers = await query<CustomerRow>(
    `SELECT id, name, customer_code
     FROM customers
     WHERE user_id = $1
     ORDER BY id`,
    [userId]
  );

  const existing = await query<{ id: number; customer_id: number; agent_id: number | null; total: string; notes: string | null }>(
    `SELECT id, customer_id, agent_id, total::text, quantity, COALESCE(linea, '') AS linea, COALESCE(notes, '') AS notes
     FROM orders
     WHERE user_id = $1 AND mandating_company_id = $2 AND season = $3`,
    [userId, companyId, season]
  );
  const existingByCustomer = new Map(
    existing.map((row) => [
      `${row.customer_id}|${(row as any).linea || ''}`,
      {
        id: row.id,
        agent_id: row.agent_id,
        total: Number(row.total || 0),
        quantity: Number((row as any).quantity || 1),
        linea: String((row as any).linea || ''),
        notes: row.notes || '',
      },
    ])
  );

  const missing: string[] = [];
  const failed: string[] = [];
  const skipped: string[] = [];
  let created = 0;
  let updated = 0;
  let matched = 0;
  let duplicates = 0;

  for (const row of rows) {
    const rowCode = String(row.customer_code || '').trim();
    const total = Number(row.total || 0);
    if (!row.customer_name) {
      skipped.push('Riga saltata: ragione sociale mancante');
      continue;
    }
    if (!Number.isFinite(total)) {
      skipped.push(`${row.customer_name}: totale non valido`);
      continue;
    }
    if (total <= 0) {
      skipped.push(`${row.customer_name}: totale zero o mancante`);
      continue;
    }

    const codeMatched = matchCustomerByCode(rowCode, customers);
    const nameMatched = matchCustomerByName(row.customer_name, customers);
    const matchedCustomer = codeMatched || nameMatched.customer;
    if (!matchedCustomer) {
      missing.push(`${row.customer_name} [codice ${rowCode || 'N/D'}]`);
      continue;
    }
    matched += 1;

    const customer = matchedCustomer;
    const normalizedRowCode = normalizeCustomerCode(rowCode);
    const currentCustomerCode = normalizeCustomerCode(customer.customer_code);
    if (normalizedRowCode && currentCustomerCode !== normalizedRowCode) {
      await query(
        'UPDATE customers SET customer_code = $1 WHERE id = $2 AND user_id = $3',
        [normalizedRowCode, customer.id, userId]
      );
      customer.customer_code = normalizedRowCode;
    }
    const rowLinea = String(row.linea || '').trim();
    const rowQuantity = Number(row.quantity || 1);
    const safeQuantity = Number.isFinite(rowQuantity) && rowQuantity > 0 ? Math.round(rowQuantity) : 1;
    const rowKey = `${customer.id}|${rowLinea}`;

    const notesParts = [
      `Import Ragno ${sourceLabel}`,
      globalNote ? `Nota: ${globalNote}` : '',
      rowCode ? `Codice cliente file: ${rowCode}` : '',
      row.block_admin ? `Blocco amm.: ${row.block_admin}` : '',
      row.block_commercial ? `Blocco comm.: ${row.block_commercial}` : '',
    ].filter(Boolean);
    const notes = notesParts.join(' | ');
    const existingOrder = existingByCustomer.get(rowKey);
    if (
      existingOrder &&
      Number(existingOrder.total.toFixed(2)) === Number(total.toFixed(2)) &&
      existingOrder.quantity === safeQuantity &&
      existingOrder.notes === notes
    ) {
      if (multiAgentsEnabled && existingOrder.agent_id !== effectiveAgentId) {
        await query(
          `UPDATE orders
           SET agent_id = $1
           WHERE id = $2 AND user_id = $3`,
          [effectiveAgentId, existingOrder.id, userId]
        );
        existingByCustomer.set(rowKey, { ...existingOrder, agent_id: effectiveAgentId });
        updated += 1;
        continue;
      }
      duplicates += 1;
      continue;
    }

    try {
      if (existingOrder) {
        await query(
          `UPDATE orders
           SET date = $1,
               total = $2,
               quantity = $3,
               notes = $4,
               status = 'CLOSED',
               agent_id = $5,
               linea = $6
           WHERE id = $7 AND user_id = $8`,
          [date, total, safeQuantity, notes, effectiveAgentId, rowLinea || null, existingOrder.id, userId]
        );
        existingByCustomer.set(rowKey, {
          id: existingOrder.id,
          agent_id: effectiveAgentId,
          total,
          quantity: safeQuantity,
          linea: rowLinea,
          notes,
        });
        updated += 1;
      } else {
        const progressiveNumber = await nextProgressiveNumber(userId);
        const inserted = await query<{ id: number }>(
          `INSERT INTO orders (
            user_id, customer_id, mandating_company_id, order_number, date, total, notes, status, agent_id, season, brand_id, line_id, linea, quantity, progressive_number
          ) VALUES (
            $1, $2, $3, NULL, $4, $5, $6, 'CLOSED', $7, $8, NULL, NULL, $9, $10, $11
          )
          RETURNING id`,
          [userId, customer.id, companyId, date, total, notes, effectiveAgentId, season, rowLinea || null, safeQuantity, progressiveNumber]
        );
        existingByCustomer.set(rowKey, {
          id: inserted[0].id,
          agent_id: effectiveAgentId,
          total,
          quantity: safeQuantity,
          linea: rowLinea,
          notes,
        });
        created += 1;
      }

    } catch (error) {
      failed.push(`${row.customer_name}: ${(error as Error).message}`);
    }
  }

  return {
    companyId,
    created,
    updated,
    matched,
    duplicates,
    missing: Array.from(new Set(missing)),
    failed,
    skipped: Array.from(new Set(skipped)),
    totalRows: rows.length,
  };
}

function parseItNumber(raw: string) {
  const cleaned = String(raw || '').trim().replace(/\./g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseLeadingMoney(value: string) {
  const match = String(value || '').match(/^(\d{1,3}(?:\.\d{3})*,\d{2})/);
  if (!match) return null;
  return { token: match[1], number: parseItNumber(match[1]), rest: String(value).slice(match[1].length) };
}

function parseTailQuantityAndTotal(tailRaw: string): { quantity: number; total: number } | null {
  const tail = String(tailRaw || '').replace(/\s+/g, '');
  if (!tail) return null;

  // Prefer deterministic split between quantity and first money token.
  // Example: "47417.175,10..." -> quantity 474, total 17.175,10
  let best: { quantity: number; total: number; score: number } | null = null;
  for (let start = 1; start < tail.length; start += 1) {
    const qText = tail.slice(0, start);
    if (!/^\d{1,4}$/.test(qText)) continue;
    const moneyText = tail.slice(start);
    const firstMoney = parseLeadingMoney(moneyText);
    if (!firstMoney) continue;
    const quantity = Number(qText);
    const total = firstMoney.number;
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 5000) continue;
    if (!Number.isFinite(total) || total <= 0) continue;
    const unitPrice = total / quantity;
    const score =
      (quantity <= 1500 ? 3 : 0) +
      (total >= 100 && total <= 200000 ? 2 : 0) +
      (unitPrice >= 2 && unitPrice <= 300 ? 6 : 0) +
      (unitPrice >= 5 && unitPrice <= 150 ? 3 : 0) +
      (start <= 3 ? 2 : 0);
    if (!best || score > best.score) best = { quantity, total, score };
  }

  return best ? { quantity: best.quantity, total: best.total } : null;
}

export function parseRagnoPdfRows(pdfText: string): RagnoImportRow[] {
  const rows: RagnoImportRow[] = [];
  const raw = String(pdfText || '').replace(/\r/g, '\n');
  const starts = Array.from(raw.matchAll(/^\d{6,8}\*?.*$/gm)).map((m) => m.index || 0);

  for (let i = 0; i < starts.length; i += 1) {
    const from = starts[i];
    const to = i + 1 < starts.length ? starts[i + 1] : raw.length;
    const chunk = raw.slice(from, to).trim();
    if (!chunk) continue;
    const lines = chunk.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;

    const first = lines[0];
    const head = first.match(/^(\d{6,8})(\*?)(.*)$/);
    if (!head) continue;
    const customerCode = normalizeCustomerCode(head[1]);
    if (!customerCode) continue;

    let customerName = String(head[3] || '').trim();
    let qtyFromHead: number | null = null;
    const tailQty = customerName.match(/(\d{1,4})$/);
    const endsWithMoney = /,\d{2}$/.test(customerName);
    if (!endsWithMoney && tailQty && tailQty.index !== undefined && tailQty.index > 8) {
      qtyFromHead = Number(tailQty[1]);
      customerName = customerName.slice(0, tailQty.index).trim();
    }
    customerName = customerName.replace(/[\d\.,\s]+$/g, '').replace(/\.+$/, '').trim();

    const flat = chunk.replace(/\n+/g, ' ').replace(/\s+/g, ' ');
    const namePos = flat.toUpperCase().indexOf(customerName.toUpperCase());
    const suffix = namePos >= 0 ? flat.slice(namePos + customerName.length) : flat;
    const compactSuffix = suffix.replace(/\s+/g, '').replace(/^[^\d]+/, '');
    const parsedTail = parseTailQuantityAndTotal(compactSuffix);
    let total = parsedTail?.total || 0;
    let fallbackMoneyToken = '';
    if (!total) {
      const normalizedSuffix = compactSuffix.replace(/(^|[^\d])(\d{1,4})(\d{1,3}\.\d{3},\d{2})/g, '$1$2 $3');
      const moneyMatches = normalizedSuffix.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) || [];
      fallbackMoneyToken = moneyMatches.find((token) => parseItNumber(token) > 0) || moneyMatches[0] || '';
      total = fallbackMoneyToken ? parseItNumber(fallbackMoneyToken) : 0;
    }
    if (!Number.isFinite(total) || total <= 0) continue;

    let quantity = qtyFromHead && qtyFromHead > 0 ? qtyFromHead : (parsedTail?.quantity || 0);
    if (!quantity) {
      const normalizedSuffix = compactSuffix.replace(/(^|[^\d])(\d{1,4})(\d{1,3}\.\d{3},\d{2})/g, '$1$2 $3');
      const moneyIndex = fallbackMoneyToken
        ? normalizedSuffix.indexOf(fallbackMoneyToken)
        : -1;
      const preTotal = moneyIndex > 0 ? normalizedSuffix.slice(0, moneyIndex) : normalizedSuffix;
      const numericTokens = preTotal.match(/\d{1,4}(?:\.\d{3})?/g) || [];
      if (numericTokens.length > 0) {
        const picked = numericTokens[0];
        quantity = Number(String(picked || '').replace(/\./g, ''));
      }
    }
    if (!quantity || !Number.isFinite(quantity) || quantity <= 0) quantity = 1;
    if (!customerName) continue;

    rows.push({
      customer_code: customerCode,
      customer_name: customerName.replace(/\s+/g, ' ').trim(),
      total,
      quantity,
      linea: '',
    });
  }

  return rows;
}

