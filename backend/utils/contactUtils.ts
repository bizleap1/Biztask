/**
 * Helpers for normalizing and validating employee contact details
 * (working WhatsApp numbers and emails) synced across portals.
 */

export const normalizeWhatsAppNumber = (raw?: string | null): string | null => {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;
  // Auto-prepend India country code for 10-digit local mobile numbers
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
};

export const isValidWhatsAppNumber = (raw?: string | null): boolean => {
  const normalized = normalizeWhatsAppNumber(raw);
  if (!normalized) return false;
  return normalized.length >= 10 && normalized.length <= 15;
};

export const isValidEmailAddress = (raw?: string | null): boolean => {
  if (!raw) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
};

export const isAuthenticatedGmail = (raw?: string | null): boolean => {
  if (!isValidEmailAddress(raw)) return false;
  return raw!.trim().toLowerCase().endsWith('@gmail.com');
};
