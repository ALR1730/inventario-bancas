import { describe, expect, it } from 'vitest';
import { DOMAIN_LIMITS, DomainError } from '../../src/domain/entities';
import {
  sanitizeForExcelCell,
  unsanitizeFromExcelCell,
  validateBoundedText,
  validateIsoDate,
  validateNonNegativeInteger,
  validatePositiveInteger,
} from '../../src/domain/validation';

describe('Domain Validation & DELTA Excel Sanitization', () => {
  it('validates strict ISO dates (YYYY-MM-DD) and rejects impossible calendar dates', () => {
    expect(validateIsoDate('2026-12-18')).toBe('2026-12-18');
    expect(validateIsoDate('  2024-02-29  ')).toBe('2024-02-29');

    const invalidDates = [
      '',
      '   ',
      '18-12-2026',
      '2026/12/18',
      '2026-13-01',
      '2026-00-10',
      '2026-02-30',
      '2025-02-29',
      '2026-12-18T10:00:00Z',
    ];

    for (const invalid of invalidDates) {
      expect(() => validateIsoDate(invalid, 'fechaEntrega')).toThrow(DomainError);
    }
  });

  it('enforces DOMAIN_LIMITS text bounds and required/optional rules', () => {
    expect(validateBoundedText('  B-045  ', 'codigo', DOMAIN_LIMITS.MAX_CODE_LENGTH)).toBe('B-045');
    expect(validateBoundedText('   ', 'notas', DOMAIN_LIMITS.MAX_NOTES_LENGTH, false)).toBe('');

    expect(() =>
      validateBoundedText('   ', 'nombre', DOMAIN_LIMITS.MAX_NAME_LENGTH, true)
    ).toThrow(DomainError);

    const oversizedName = 'X'.repeat(DOMAIN_LIMITS.MAX_NAME_LENGTH + 1);
    expect(() =>
      validateBoundedText(oversizedName, 'nombre', DOMAIN_LIMITS.MAX_NAME_LENGTH, true)
    ).toThrow(DomainError);
  });

  it('validates positive and non-negative integer bounds within MAX_QUANTITY', () => {
    expect(validatePositiveInteger(1, 'cantidad')).toBe(1);
    expect(validatePositiveInteger(DOMAIN_LIMITS.MAX_QUANTITY, 'cantidad')).toBe(
      DOMAIN_LIMITS.MAX_QUANTITY
    );

    for (const badPositive of [0, -1, -50, 2.5, Number.NaN, Number.POSITIVE_INFINITY, DOMAIN_LIMITS.MAX_QUANTITY + 1]) {
      expect(() => validatePositiveInteger(badPositive, 'cantidad')).toThrow(DomainError);
    }

    expect(validateNonNegativeInteger(0, 'stock')).toBe(0);
    expect(validateNonNegativeInteger(DOMAIN_LIMITS.MAX_QUANTITY, 'stock')).toBe(
      DOMAIN_LIMITS.MAX_QUANTITY
    );

    for (const badNonNeg of [-1, -0.5, 3.14, Number.NaN, Number.NEGATIVE_INFINITY, DOMAIN_LIMITS.MAX_QUANTITY + 1]) {
      expect(() => validateNonNegativeInteger(badNonNeg, 'stock')).toThrow(DomainError);
    }
  });

  it('neutralizes Excel formula injection triggers (=, +, -, @) on cell sanitization', () => {
    const payloads = [
      "=CMD|' /C calc'!A0",
      '+1+1',
      '-1+2',
      '@SUM(A1:A10)',
    ];

    for (const payload of payloads) {
      const sanitized = sanitizeForExcelCell(payload);
      expect(sanitized.startsWith("'")).toBe(true);
      expect(sanitized).toBe(`'${payload}`);
    }

    expect(sanitizeForExcelCell('Banca Central 045')).toBe('Banca Central 045');
    expect(sanitizeForExcelCell('SN-IMP-001')).toBe('SN-IMP-001');
    expect(sanitizeForExcelCell('')).toBe('');
  });

  it('reverses sanitized Excel cells safely without corrupting legitimate values', () => {
    const dangerousPayloads = [
      "=CMD|' /C calc'!A0",
      '+1+1',
      '-1',
      '@SUM(A1:A10)',
    ];

    for (const payload of dangerousPayloads) {
      const sanitized = sanitizeForExcelCell(payload);
      expect(unsanitizeFromExcelCell(sanitized)).toBe(payload);
    }

    expect(unsanitizeFromExcelCell('-15')).toBe('-15');
    expect(unsanitizeFromExcelCell("Banca D'Or")).toBe("Banca D'Or");
    expect(unsanitizeFromExcelCell('Zona Norte')).toBe('Zona Norte');
  });
});
