import { useEffect, useMemo, useState } from 'react';
import { create as createQrCode } from 'qrcode';

export type QrCodeModalProps = {
  isOpen: boolean;
  roomCode: string;
  inviteUrl: string;
  onClose: () => void;
};

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea selection copy
    }
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function QrCodeModal({ isOpen, roomCode, inviteUrl, onClose }: QrCodeModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCopied(false);

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const qrSvg = useMemo(() => {
    if (!isOpen || !inviteUrl) {
      return null;
    }
    const qr = createQrCode(inviteUrl, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const margin = 3;
    const totalSize = size + margin * 2;
    const segments: string[] = [];

    for (let row = 0; row < size; row += 1) {
      let col = 0;
      while (col < size) {
        if (qr.modules.get(row, col)) {
          const startCol = col;
          while (col < size && qr.modules.get(row, col)) {
            col += 1;
          }
          const runLength = col - startCol;
          segments.push(`M${startCol + margin} ${row + margin}h${runLength}v1h-${runLength}z`);
        } else {
          col += 1;
        }
      }
    }

    return {
      viewBox: `0 0 ${totalSize} ${totalSize}`,
      totalSize,
      pathData: segments.join(''),
    };
  }, [isOpen, inviteUrl]);

  if (!isOpen || !qrSvg) {
    return null;
  }

  const handleCopy = async (): Promise<void> => {
    const ok = await copyTextSafe(inviteUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="luxury-modal qr-modal">
        <div className="luxury-modal-header">
          <div>
            <span className="eyebrow-tag">Table Invitation</span>
            <h2 id="qr-modal-title">Scan to Join Table {roomCode}</h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close invite QR modal"
          >
            ✕
          </button>
        </div>

        <div className="qr-frame-card">
          <svg
            className="qr-vector-svg"
            viewBox={qrSvg.viewBox}
            shapeRendering="crispEdges"
            role="img"
            aria-label={`QR code for room ${roomCode}`}
          >
            <rect width={qrSvg.totalSize} height={qrSvg.totalSize} fill="#fbf6eb" rx="2" />
            <path d={qrSvg.pathData} fill="#121820" />
          </svg>
        </div>

        <div className="qr-code-pill">
          <span className="qr-code-label">Room Code</span>
          <strong className="qr-code-value">{roomCode}</strong>
        </div>

        <p className="qr-url-preview" title={inviteUrl}>
          {inviteUrl}
        </p>

        <div className="qr-modal-actions">
          <button type="button" className="btn-gold-primary" onClick={handleCopy}>
            {copied ? 'Copied Invite Link ✓' : 'Copy Invite Link'}
          </button>
          <button type="button" className="btn-ghost-brass" onClick={onClose}>
            Done
          </button>
        </div>

        {copied ? (
          <div className="inline-toast" role="status" aria-live="polite">
            Invite link copied to clipboard
          </div>
        ) : null}
      </div>
    </div>
  );
}
