import { DOMAIN_LIMITS, DomainError } from './entities';

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\r']);

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInMonth(year: number, month: number): number {
  const monthDays = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return monthDays[month - 1] ?? 0;
}

export function validateIsoDate(date: string, fieldName = 'fecha'): string {
  if (typeof date !== 'string') {
    throw new DomainError('VALIDATION_ERROR', `El campo ${fieldName} debe ser una fecha válida.`);
  }
  const trimmed = date.trim();
  const match = ISO_DATE_REGEX.exec(trimmed);
  if (!match) {
    throw new DomainError(
      'VALIDATION_ERROR',
      `El campo ${fieldName} debe tener formato YYYY-MM-DD.`
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 2000 || year > 2100 || month < 1 || month > 12) {
    throw new DomainError('VALIDATION_ERROR', `El campo ${fieldName} contiene una fecha fuera de rango.`);
  }

  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new DomainError('VALIDATION_ERROR', `El campo ${fieldName} no es una fecha calendario válida.`);
  }

  return trimmed;
}

export function validateBoundedText(
  value: string,
  fieldName: string,
  maxLength: number,
  required = true
): string {
  if (typeof value !== 'string') {
    if (!required) {
      return '';
    }
    throw new DomainError('VALIDATION_ERROR', `El campo ${fieldName} es obligatorio.`);
  }

  const trimmed = value.trim();
  if (required && trimmed.length === 0) {
    throw new DomainError('VALIDATION_ERROR', `El campo ${fieldName} no puede estar vacío.`);
  }

  if (trimmed.length > maxLength) {
    throw new DomainError(
      'VALIDATION_ERROR',
      `El campo ${fieldName} excede el máximo permitido de ${maxLength} caracteres.`
    );
  }

  return trimmed;
}

export function validatePositiveInteger(
  value: number,
  fieldName: string,
  max: number = DOMAIN_LIMITS.MAX_QUANTITY
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
    throw new DomainError(
      'VALIDATION_ERROR',
      `El campo ${fieldName} debe ser un entero entre 1 y ${max}.`
    );
  }
  return value;
}

export function validateNonNegativeInteger(
  value: number,
  fieldName: string,
  max: number = DOMAIN_LIMITS.MAX_QUANTITY
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
    throw new DomainError(
      'VALIDATION_ERROR',
      `El campo ${fieldName} debe ser un entero entre 0 y ${max}.`
    );
  }
  return value;
}

export function sanitizeForExcelCell(value: string): string {
  if (!value) {
    return '';
  }
  const firstChar = value[0];
  if (firstChar !== undefined && FORMULA_TRIGGERS.has(firstChar)) {
    return `'${value}`;
  }
  return value;
}

export function unsanitizeFromExcelCell(value: string): string {
  if (value.length >= 2 && value[0] === "'" && FORMULA_TRIGGERS.has(value[1]!)) {
    return value.slice(1);
  }
  return value;
}
