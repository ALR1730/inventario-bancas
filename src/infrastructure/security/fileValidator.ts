import { DOMAIN_LIMITS, DomainError } from '../../domain/entities';
import type { FileSecurityValidatorPort, FileUploadInput } from '../../domain/ports';

const ALLOWED_MIME_TYPES = new Set([
  '',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
  'application/zip',
  'application/x-zip-compressed',
]);

const ZIP_MAGIC_BYTES = [0x50, 0x4b, 0x03, 0x04] as const;

export class XlsxFileSecurityValidator implements FileSecurityValidatorPort {
  validateXlsxUpload(file: FileUploadInput): void {
    const cleanName = typeof file.fileName === 'string' ? file.fileName.trim() : '';
    if (!cleanName || cleanName.includes('..') || cleanName.includes('\0')) {
      throw new DomainError('SECURITY_VIOLATION', 'Nombre de archivo inválido o inseguro.');
    }

    const lowerName = cleanName.toLowerCase();
    if (!lowerName.endsWith('.xlsx')) {
      throw new DomainError(
        'SECURITY_VIOLATION',
        'Solo se permiten archivos Excel con extensión estricta .xlsx (sin macros).'
      );
    }

    if (file.mimeType !== undefined) {
      const normalizedMime = file.mimeType.trim().toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
        throw new DomainError('SECURITY_VIOLATION', 'Tipo MIME no autorizado para importación Excel.');
      }
    }

    if (
      typeof file.sizeBytes !== 'number' ||
      file.sizeBytes <= 0 ||
      file.sizeBytes > DOMAIN_LIMITS.MAX_UPLOAD_BYTES ||
      !(file.bytes instanceof Uint8Array) ||
      file.bytes.byteLength < ZIP_MAGIC_BYTES.length ||
      file.bytes.byteLength > DOMAIN_LIMITS.MAX_UPLOAD_BYTES
    ) {
      throw new DomainError(
        'SECURITY_VIOLATION',
        'El tamaño del archivo es inválido o supera el límite permitido de 15 MB.'
      );
    }

    for (let i = 0; i < ZIP_MAGIC_BYTES.length; i += 1) {
      if (file.bytes[i] !== ZIP_MAGIC_BYTES[i]) {
        throw new DomainError(
          'SECURITY_VIOLATION',
          'La firma binaria (magic bytes) no corresponde a un libro .xlsx OOXML válido.'
        );
      }
    }
  }
}
