const REPEATING_DIGITS_RE = /^(\d)\1+$/;
const OBVIOUS_FAKE_SEQUENCES = new Set([
  '0123456789',
  '1234567890',
  '9876543210',
  '0987654321',
  '1122334455',
  '1212121212',
  '9988776655',
  '9898989898',
  '1020304050',
]);

export interface NormalizedPhone {
  fullPhone: string;
  dial: string;
  local: string;
}

export function isFakePhoneDigits(digits: string): boolean {
  if (!digits || digits.length < 10) return true;
  const tail10 = digits.slice(-10);
  if (REPEATING_DIGITS_RE.test(digits) || REPEATING_DIGITS_RE.test(tail10)) {
    return true;
  }
  if (OBVIOUS_FAKE_SEQUENCES.has(tail10)) {
    return true;
  }
  return false;
}

export function validateAndNormalizePhone(
  dialCodeOrRaw: string,
  localNumber?: string
): NormalizedPhone | null {
  if (typeof localNumber === 'string') {
    const cleanDial = dialCodeOrRaw.replace(/[^\d+]/g, '');
    const finalDial = cleanDial.startsWith('+') ? cleanDial : `+${cleanDial || '91'}`;
    const digits = localNumber.replace(/\D/g, '');
    if (finalDial === '+91') {
      if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) return null;
      if (isFakePhoneDigits(digits)) return null;
    } else {
      if (digits.length < 7 || digits.length > 14) return null;
      if (REPEATING_DIGITS_RE.test(digits)) return null;
    }
    return {
      fullPhone: `${finalDial} ${digits}`,
      dial: finalDial,
      local: digits,
    };
  }

  const trimmed = dialCodeOrRaw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    if (!/^[6-9]\d{9}$/.test(digits) || isFakePhoneDigits(digits)) return null;
    return { fullPhone: `+91 ${digits}`, dial: '+91', local: digits };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    const local = digits.slice(2);
    if (!/^[6-9]\d{9}$/.test(local) || isFakePhoneDigits(local)) return null;
    return { fullPhone: `+91 ${local}`, dial: '+91', local };
  }
  if (digits.length >= 11 && digits.length <= 15 && !isFakePhoneDigits(digits)) {
    const dialMatch = trimmed.match(/^\+(\d{1,3})\s*(.+)$/);
    if (dialMatch) {
      const dial = `+${dialMatch[1]}`;
      const local = digits.slice(dialMatch[1].length);
      if (local.length >= 7 && !isFakePhoneDigits(local)) {
        return { fullPhone: `${dial} ${local}`, dial, local };
      }
    }
    const dial = `+${digits.slice(0, digits.length - 10)}`;
    const local = digits.slice(-10);
    return { fullPhone: `${dial} ${local}`, dial, local };
  }
  return null;
}

export function normalizeCompactPhone(phoneInput: string): string {
  const digits = phoneInput.replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2)}`;
  }
  return phoneInput.trim();
}

export function deduplicateRealPhones(rawPhones: string[]): {
  valid: string[];
  invalid: string[];
  duplicatesCount: number;
} {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let duplicatesCount = 0;

  for (const raw of rawPhones) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const normalized = validateAndNormalizePhone(trimmed);
    if (!normalized) {
      invalid.push(trimmed);
      continue;
    }
    if (seen.has(normalized.fullPhone)) {
      duplicatesCount += 1;
      continue;
    }
    seen.add(normalized.fullPhone);
    valid.push(normalized.fullPhone);
  }

  return { valid, invalid, duplicatesCount };
}
