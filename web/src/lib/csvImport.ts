import type { Customer, MandatingCompany } from '../types';

type CsvRecord = Record<string, string>;

type ImportResult<T> = {
  items: T[];
  errors: string[];
};

export type CsvMandatingCompany = Omit<MandatingCompany, 'id' | 'commission_rate' | 'budget'> & {
  commission_rate?: string | number | null;
  budget?: string | number | null;
};

function normalizeHeader(value: string) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function detectDelimiter(line: string) {
  const delimiters = [';', ',', '\t'];
  return delimiters
    .map((delimiter) => ({ delimiter, count: line.split(delimiter).length }))
    .sort((a, b) => b.count - a.count)[0].delimiter;
}

function parseCsvRows(text: string) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = cleanText.split('\n').find((line) => line.trim()) || '';
  const delimiter = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const char = cleanText[i];
    const next = cleanText[i + 1];

    if (char === '"' && inQuotes && next === '"') {
      field += '"';
      i += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      row.push(field.trim());
      field = '';
      continue;
    }

    if (char === '\n' && !inQuotes) {
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      continue;
    }

    field += char;
  }

  row.push(field.trim());
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

function parseCsv(text: string): CsvRecord[] {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return [];
  const headers = rows[0].map(normalizeHeader);
  return rows.slice(1).map((row) => {
    const record: CsvRecord = {};
    headers.forEach((header, index) => {
      if (header) record[header] = row[index] || '';
    });
    return record;
  });
}

function getValue(record: CsvRecord, aliases: string[]) {
  for (const alias of aliases) {
    const value = record[normalizeHeader(alias)];
    if (value !== undefined && String(value).trim() !== '') return String(value).trim();
  }
  return '';
}

function onlyDigits(value: string, max?: number) {
  const digits = String(value || '').replace(/\D/g, '');
  return max ? digits.slice(0, max) : digits;
}

function code(value: string, max?: number) {
  const normalized = String(value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return max ? normalized.slice(0, max) : normalized;
}

function normalizeEmailValue(value: string) {
  const normalized = String(value || '').trim().replace(/\s+/g, '');
  if (!normalized) return '';
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailPattern.test(normalized) ? normalized : '';
}

export function parseCustomerCsv(text: string): ImportResult<Omit<Customer, 'id'>> {
  const records = parseCsv(text);
  const errors: string[] = [];
  const items: Omit<Customer, 'id'>[] = [];

  records.forEach((record, index) => {
    const name = getValue(record, [
      'nome',
      'cliente',
      'ragione sociale',
      'ragionesociale',
      'denominazione',
      'nominativo',
    ]);

    if (!name) {
      errors.push(`Riga ${index + 2}: manca il nome cliente.`);
      return;
    }

    items.push({
      name,
      city: getValue(record, ['localita', 'comune', 'city', 'citta']),
      province: code(getValue(record, ['provincia', 'prov', 'sigla provincia']), 2),
      cap: onlyDigits(getValue(record, ['cap', 'zip', 'codice postale']), 5),
      state: getValue(record, ['stato', 'paese', 'nazione']),
      store_signage: '',
      legal_address: '',
      store_location: '',
      payment_method: '',
      address: getValue(record, ['indirizzo', 'via', 'indirizzo completo']),
      iban: code(getValue(record, ['iban'])),
      unique_code: code(
        getValue(record, ['codice univoco', 'codice sdi', 'sdi', 'cod destinatario', 'codsdi', 'cod_sdi']),
        7
      ),
      mobile: getValue(record, ['cellulare', 'cell', 'mobile']),
      fiscal_code: code(getValue(record, ['codice fiscale', 'cf', 'codfisc']), 16),
      email: normalizeEmailValue(getValue(record, ['email', 'mail', 'e-mail', 'referenteemail', 'email referente'])),
      phone: getValue(record, ['telefono', 'tel', 'phone']),
      piva: onlyDigits(getValue(record, ['piva', 'p.iva', 'partita iva', 'partitaiva']), 11),
      pec: getValue(record, ['pec']),
    });
  });

  return { items, errors };
}

export function parseMandatingCompanyCsv(text: string): ImportResult<CsvMandatingCompany> {
  const records = parseCsv(text);
  const errors: string[] = [];
  const items: CsvMandatingCompany[] = [];

  records.forEach((record, index) => {
    const name = getValue(record, [
      'azienda mandante',
      'azienda',
      'nome',
      'ragione sociale',
      'ragionesociale',
      'denominazione',
      'agenzia',
    ]);

    if (!name) {
      errors.push(`Riga ${index + 2}: manca il nome azienda.`);
      return;
    }

    items.push({
      name,
      address: getValue(record, ['indirizzo', 'via', 'indirizzo completo']),
      legal_address: '',
      operational_address: getValue(record, ['sede operativa', 'punto vendita']),
      city: getValue(record, ['localita', 'comune', 'city', 'citta']),
      province: code(getValue(record, ['provincia', 'prov', 'sigla provincia']), 2),
      email: normalizeEmailValue(getValue(record, ['email', 'mail', 'e-mail', 'referenteemail', 'email referente'])),
      phone: getValue(record, ['telefono', 'tel', 'phone']),
      piva: onlyDigits(getValue(record, ['piva', 'p.iva', 'partita iva', 'partitaiva']), 11),
      pec: getValue(record, ['pec']),
      unique_code: code(
        getValue(record, ['codice univoco', 'codice sdi', 'sdi', 'cod destinatario', 'codsdi', 'cod_sdi']),
        7
      ),
      commission_rate: getValue(record, ['provvigione', 'provvigione %', 'percentuale', 'commissione', 'commission rate']),
      budget: onlyDigits(getValue(record, ['budget', 'budget annuale', 'fatturato previsto'])),
      notes: getValue(record, ['note', 'notes']),
    });
  });

  return { items, errors };
}
