'use client';

import { useEffect, useMemo, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { normalizeToEan13 } from '@/lib/barcode';
import type { BarcodeFormat } from '@/types/database';

export default function BarcodeSvg({
  value,
  format,
  height = 42,
  width = 1.6,
  fontSize = 11,
}: {
  value: string;
  format: BarcodeFormat;
  height?: number;
  width?: number;
  fontSize?: number;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const validationError = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Enter a barcode value.';
    }
    if (format === 'EAN13') {
      const check = normalizeToEan13(trimmed);
      if (!check.valid) {
        return (
          check.reason ||
          'Invalid EAN-13 value (must be 12 or 13 numeric digits with valid check digit).'
        );
      }
    } else if (/[^\x00-\x7F]/.test(trimmed)) {
      return 'CODE128 supports standard ASCII characters only.';
    }
    return null;
  }, [value, format]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || validationError) {
      return;
    }

    try {
      JsBarcode(svg, value.trim(), {
        format: format === 'EAN13' ? 'EAN13' : 'CODE128',
        lineColor: '#0f172a',
        background: '#ffffff',
        width,
        height,
        displayValue: true,
        fontSize,
        margin: 2,
      });
    } catch {
      // Handled declaratively via validationError
    }
  }, [value, format, height, width, fontSize, validationError]);

  if (validationError) {
    return (
      <div className="text-[10px] text-rose-600 font-medium px-2 py-1 text-center">
        {validationError}
      </div>
    );
  }

  return <svg ref={svgRef} className="max-w-full h-auto" />;
}
