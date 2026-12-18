export const MIME_XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MIME_DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function toBlobBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

export function triggerBinaryDownload(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): void {
  const blob = new Blob([toBlobBuffer(bytes)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export async function shareOrDownloadBinary(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  title: string
): Promise<'shared' | 'downloaded'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([toBlobBuffer(bytes)], fileName, { type: mimeType });
    const shareData: ShareData = { files: [file], title };
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare(shareData) : false;

    if (canShareFiles) {
      await navigator.share(shareData);
      return 'shared';
    }
  }

  triggerBinaryDownload(bytes, fileName, mimeType);
  return 'downloaded';
}
