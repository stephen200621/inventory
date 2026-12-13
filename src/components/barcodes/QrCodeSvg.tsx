'use client';

import { useMemo } from 'react';
import QRCode from 'qrcode';

export default function QrCodeSvg({
  value,
  size = 64,
}: {
  value: string;
  size?: number;
}) {
  const qrData = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return null;

    try {
      const qr = QRCode.create(trimmed, { errorCorrectionLevel: 'M' });
      const moduleCount = qr.modules.size;
      const paths: string[] = [];

      for (let r = 0; r < moduleCount; r++) {
        for (let c = 0; c < moduleCount; c++) {
          if (qr.modules.get(r, c)) {
            paths.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }

      return {
        moduleCount,
        d: paths.join(''),
      };
    } catch {
      return null;
    }
  }, [value]);

  if (!qrData) {
    return (
      <div className="text-[10px] text-rose-600 font-bold px-2 py-1 text-center">
        INVALID QR CODE
      </div>
    );
  }

  const quiet = 1;
  const viewBoxSize = qrData.moduleCount + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`-${quiet} -${quiet} ${viewBoxSize} ${viewBoxSize}`}
      shapeRendering="crispEdges"
      className="block mx-auto bg-white"
      aria-label={`QR code for ${value}`}
    >
      <rect
        x={-quiet}
        y={-quiet}
        width={viewBoxSize}
        height={viewBoxSize}
        fill="#ffffff"
      />
      <path d={qrData.d} fill="#0a0a0a" />
    </svg>
  );
}
