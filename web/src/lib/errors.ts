type ZodIssue = {
  code?: string;
  message?: string;
  minimum?: number;
  type?: string;
  expected?: string;
  received?: string;
  path?: Array<string | number>;
};

type ErrorPayload = {
  statusCode?: number;
  code?: string | number;
  message?: string;
};

const fieldLabels: Record<string, string> = {
  email: 'Email',
  password: 'Password',
  date: 'Data',
  customer_id: 'Cliente',
  mandating_company_id: 'Azienda mandante',
  name: 'Nome',
  total: 'Totale',
};

function labelFor(path?: Array<string | number>) {
  const key = String(path?.[0] ?? '');
  return fieldLabels[key] || 'Campo';
}

function normalizeMessage(raw: string, entity?: string) {
  if (!raw) return 'Si è verificato un errore';
  if (raw.includes('Failed to fetch')) {
    return 'Impossibile contattare il server. Riprova.';
  }
  if (raw.includes('"password"') && raw.includes('8')) {
    return 'La password deve essere almeno 8 caratteri';
  }
  if (raw.toLowerCase().includes('email') && raw.toLowerCase().includes('invalid')) {
    return 'Email non valida';
  }
  if (raw.includes('duplicate key') || raw.includes('23505')) {
    return `${entity || 'Elemento'} già inserito`;
  }
  return raw;
}

export function humanizeError(raw: string, options?: { entity?: string }) {
  const normalized = normalizeMessage(raw, options?.entity);
  if (normalized !== raw) return normalized;

  try {
    const payload = JSON.parse(raw) as ErrorPayload;
    if (payload?.code === '23505') {
      return `${options?.entity || 'Elemento'} già inserito`;
    }
    const msg = payload?.message ?? '';
    if (msg.trim().startsWith('[')) {
      const issues = JSON.parse(msg) as ZodIssue[];
      const issue = issues?.[0];
      if (issue) {
        const label = labelFor(issue.path);
        if (issue.code === 'too_small' && issue.minimum && issue.type === 'string') {
          return `${label} deve contenere almeno ${issue.minimum} caratteri`;
        }
        if (issue.code === 'invalid_type' && issue.received === 'undefined') {
          return `${label} obbligatorio`;
        }
        return issue.message || `${label} non valido`;
      }
    }
    if (msg) return normalizeMessage(msg, options?.entity);
  } catch {
    // ignore
  }

  return normalized || 'Si è verificato un errore';
}
