export function sanitizeText(value: string, maxLen: number) {
  return String(value || '').slice(0, maxLen);
}

export function sanitizeDigits(value: string, maxLen: number) {
  return String(value || '').replace(/\D/g, '').slice(0, maxLen);
}

export function sanitizeCode(value: string, maxLen: number) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, maxLen);
}

export function isValidPiva(value: string) {
  return /^\d{11}$/.test(String(value || ''));
}

export function isValidSdiCode(value: string) {
  return /^[A-Z0-9]{6,7}$/.test(String(value || ''));
}

export function isValidIban(value: string) {
  const raw = String(value || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{15,34}$/.test(raw)) return false;
  const rearranged = raw.slice(4) + raw.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of code) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

const fiscalOddMap: Record<string, number> = {
  '0': 1, '1': 0, '2': 5, '3': 7, '4': 9, '5': 13, '6': 15, '7': 17, '8': 19, '9': 21,
  'A': 1, 'B': 0, 'C': 5, 'D': 7, 'E': 9, 'F': 13, 'G': 15, 'H': 17, 'I': 19, 'J': 21,
  'K': 2, 'L': 4, 'M': 18, 'N': 20, 'O': 11, 'P': 3, 'Q': 6, 'R': 8, 'S': 12, 'T': 14,
  'U': 16, 'V': 10, 'W': 22, 'X': 25, 'Y': 24, 'Z': 23,
};

const fiscalEvenMap: Record<string, number> = {
  '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  'A': 0, 'B': 1, 'C': 2, 'D': 3, 'E': 4, 'F': 5, 'G': 6, 'H': 7, 'I': 8, 'J': 9,
  'K': 10, 'L': 11, 'M': 12, 'N': 13, 'O': 14, 'P': 15, 'Q': 16, 'R': 17, 'S': 18, 'T': 19,
  'U': 20, 'V': 21, 'W': 22, 'X': 23, 'Y': 24, 'Z': 25,
};

export function isValidFiscalCode(value: string) {
  const raw = String(value || '').toUpperCase();
  if (!/^[A-Z0-9]{16}$/.test(raw)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    const ch = raw[i];
    const map = i % 2 === 0 ? fiscalOddMap : fiscalEvenMap;
    sum += map[ch] ?? 0;
  }
  const check = String.fromCharCode((sum % 26) + 65);
  return check === raw[15];
}
