/**
 * Barcode generation and EAN-13 validation/check-digit helpers.
 */

export function generateInternalCode128(prefix = 'INV'): string {
  const timestampPart = Date.now().toString(36).toUpperCase().slice(-5);
  const randomPart = Math.floor(1000 + Math.random() * 9000).toString();
  return `${prefix}-${timestampPart}-${randomPart}`;
}

export function generateInternalSku(prefix = 'SKU'): string {
  const randomPart = Math.floor(100000 + Math.random() * 900000).toString();
  return `${prefix}-${randomPart}`;
}

const ALPHANUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateUniqueUnitCode(skuOrStem: string): string {
  const cleanSku =
    skuOrStem
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 12) || 'ITEM';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += ALPHANUM.charAt(Math.floor(Math.random() * ALPHANUM.length));
  }
  return `${cleanSku}-${suffix}`;
}

export function computeEan13CheckDigit(twelveDigits: string): string {
  const digits = twelveDigits.replace(/\D/g, '').slice(0, 12).padStart(12, '0');
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(digits[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? '0' : String(10 - mod);
}

export function normalizeToEan13(rawValue: string): { valid: boolean; value: string; reason?: string } {
  const digitsOnly = rawValue.replace(/\D/g, '');

  if (digitsOnly.length === 12) {
    return {
      valid: true,
      value: `${digitsOnly}${computeEan13CheckDigit(digitsOnly)}`,
    };
  }

  if (digitsOnly.length === 13) {
    const expected = computeEan13CheckDigit(digitsOnly.slice(0, 12));
    if (digitsOnly[12] !== expected) {
      return {
        valid: false,
        value: digitsOnly,
        reason: `Invalid EAN-13 check digit (expected ${expected}, got ${digitsOnly[12]}).`,
      };
    }
    return { valid: true, value: digitsOnly };
  }

  return {
    valid: false,
    value: rawValue,
    reason: 'EAN-13 requires exactly 12 or 13 numeric digits. Use CODE128 for alphanumeric barcodes.',
  };
}

export function generateInternalEan13(): string {
  // '200'–'299' GS1 prefix is reserved for internal / in-store numbering
  const body = `200${Math.floor(100000000 + Math.random() * 899999999).toString()}`;
  return `${body}${computeEan13CheckDigit(body)}`;
}
