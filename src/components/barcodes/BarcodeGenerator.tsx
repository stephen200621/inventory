'use client';

import { useMemo, useState } from 'react';
import { generateUniqueUnitCode } from '@/lib/barcode';
import { formatInr } from '@/lib/format';
import type { BarcodeFormat, Product } from '@/types/database';
import BarcodeSvg from '@/components/barcodes/BarcodeSvg';
import QrCodeSvg from '@/components/barcodes/QrCodeSvg';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  FileSpreadsheet,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Tag,
} from 'lucide-react';

type PrintLayout = 'thermal' | 'a4';
type LabelFormat = Extract<BarcodeFormat, 'QRCODE' | 'CODE128'>;

function buildBatchCodes(stem: string, count: number): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  let guard = 0;
  while (list.length < count && guard < count * 15) {
    guard++;
    const code = generateUniqueUnitCode(stem);
    if (!seen.has(code)) {
      seen.add(code);
      list.push(code);
    }
  }
  return list;
}

export default function BarcodeGenerator({
  products,
  initialProductId,
}: {
  products: Product[];
  initialProductId: string;
}) {
  const initialProduct = products.find((p) => p.id === initialProductId) || products[0] || null;

  const [selectedProductId, setSelectedProductId] = useState<string>(initialProduct?.id || '');
  const [format, setFormat] = useState<LabelFormat>('QRCODE');
  const [quantity, setQuantity] = useState<number>(6);
  const [printLayout, setPrintLayout] = useState<PrintLayout>('a4');
  const [showName, setShowName] = useState<boolean>(true);
  const [showSku, setShowSku] = useState<boolean>(true);
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [batchSeed, setBatchSeed] = useState<number>(1);
  const [printing, setPrinting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const safeQuantity = Math.min(200, Math.max(1, Math.floor(quantity || 1)));

  const uniqueCodes = useMemo(() => {
    const stem = selectedProduct?.sku || selectedProduct?.name || 'UNIT';
    // batchSeed intentionally triggers fresh batch generation on demand
    void batchSeed;
    return buildBatchCodes(stem, safeQuantity);
  }, [selectedProduct, safeQuantity, batchSeed]);

  async function handlePrint() {
    setStatusMsg(null);
    if (!selectedProduct) {
      setStatusMsg({ type: 'error', text: 'Select a product first.' });
      return;
    }

    setPrinting(true);
    try {
      const res = await fetch('/api/barcodes/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: selectedProduct.id,
          barcodeFormat: format,
          quantityPrinted: safeQuantity,
        }),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setStatusMsg({
          type: 'error',
          text: data.error || 'Failed to log label print run.',
        });
        return;
      }

      setStatusMsg({
        type: 'success',
        text: `Generated ${safeQuantity} unique ${
          format === 'QRCODE' ? 'QR' : 'Code 128'
        } labels for ${selectedProduct.name}. Scan each label once during Stock-In to activate.`,
      });

      setTimeout(() => {
        window.print();
      }, 150);
    } finally {
      setPrinting(false);
    }
  }

  return (
    <div className="space-y-6">
      <style media="print">{`
        @page {
          size: ${printLayout === 'thermal' ? '50mm 25mm' : 'A4 portrait'};
          margin: ${printLayout === 'thermal' ? '0' : '10mm'};
        }
      `}</style>

      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">
            SERIALIZED TAG STUDIO
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            UNIQUE QR &amp; BARCODE LABELS
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Every generated sticker gets a distinct single-use code (e.g.{' '}
            <code className="font-mono text-xs bg-white border border-[#E5E5E5] px-1.5 py-0.5 rounded">
              SKU-A9F2K1
            </code>
            ) — never duplicates.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setBatchSeed((s) => s + 1)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-neutral-100 border border-[#E5E5E5] text-xs font-bold uppercase tracking-wider rounded-md transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Regenerate Codes
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={printing || !selectedProduct}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-extrabold uppercase tracking-[0.1em] rounded-md transition"
          >
            <Printer className="h-4 w-4" />
            {printing ? 'PREPARING...' : `PRINT ${safeQuantity} UNIQUE LABELS`}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`no-print rounded-md border px-4 py-3 text-xs font-semibold flex items-center gap-2.5 ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Controls + Preview Grid */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white rounded-md border border-[#E5E5E5] p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
            <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
              Label Settings
            </h2>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="h-3 w-3" />
              Single-Use Serialization
            </span>
          </div>

          {products.length === 0 ? (
            <div className="p-4 bg-[#F6F6F6] border border-[#E5E5E5] rounded-md text-xs text-neutral-600">
              No products in catalog yet. An administrator must add products before printing unit
              labels.
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                Target Product
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku || p.barcode}) — {p.stock_quantity} IN STOCK
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Code Format Switcher */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
              Tag Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormat('QRCODE')}
                className={`flex items-center gap-2.5 p-3 rounded-md border text-left transition ${
                  format === 'QRCODE'
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#0A0A0A] border-[#E5E5E5] hover:border-[#0A0A0A]'
                }`}
              >
                <QrCode className="h-4 w-4 shrink-0" />
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider">QR Code</div>
                  <div
                    className={`text-[10px] ${
                      format === 'QRCODE' ? 'text-neutral-300' : 'text-neutral-500'
                    }`}
                  >
                    Recommended Default
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setFormat('CODE128')}
                className={`flex items-center gap-2.5 p-3 rounded-md border text-left transition ${
                  format === 'CODE128'
                    ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                    : 'bg-white text-[#0A0A0A] border-[#E5E5E5] hover:border-[#0A0A0A]'
                }`}
              >
                <Barcode className="h-4 w-4 shrink-0" />
                <div>
                  <div className="text-xs font-extrabold uppercase tracking-wider">Code 128</div>
                  <div
                    className={`text-[10px] ${
                      format === 'CODE128' ? 'text-neutral-300' : 'text-neutral-500'
                    }`}
                  >
                    1D Linear Tag
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                Quantity (Unique Tags)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={quantity}
                onChange={(e) => setQuantity(Math.min(200, Math.max(1, Number(e.target.value) || 1)))}
                className="w-full px-3 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-extrabold tabular-nums focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                Print Media
              </label>
              <div className="grid grid-cols-2 gap-1.5 h-[42px]">
                <button
                  type="button"
                  onClick={() => setPrintLayout('thermal')}
                  className={`flex items-center justify-center gap-1 rounded-md border text-[11px] font-bold uppercase ${
                    printLayout === 'thermal'
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#E5E5E5]'
                  }`}
                >
                  <Tag className="h-3 w-3" />
                  50×25
                </button>
                <button
                  type="button"
                  onClick={() => setPrintLayout('a4')}
                  className={`flex items-center justify-center gap-1 rounded-md border text-[11px] font-bold uppercase ${
                    printLayout === 'a4'
                      ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#E5E5E5]'
                  }`}
                >
                  <FileSpreadsheet className="h-3 w-3" />
                  A4
                </button>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5E5E5] flex flex-wrap gap-4 text-xs font-semibold text-[#0A0A0A]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showName}
                onChange={(e) => setShowName(e.target.checked)}
                className="accent-[#0A0A0A]"
              />
              Product Name
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showSku}
                onChange={(e) => setShowSku(e.target.checked)}
                className="accent-[#0A0A0A]"
              />
              SKU
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="accent-[#0A0A0A]"
              />
              Price (₹)
            </label>
          </div>

          <div className="bg-[#F6F6F6] border border-[#E5E5E5] rounded-md p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                Batch Codes ({uniqueCodes.length})
              </span>
              <span className="text-[10px] font-mono text-neutral-500">100% DISTINCT</span>
            </div>
            <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5">
              {uniqueCodes.slice(0, 30).map((code) => (
                <span
                  key={code}
                  className="font-mono text-[11px] bg-white border border-[#E5E5E5] px-2 py-0.5 rounded-sm"
                >
                  {code}
                </span>
              ))}
              {uniqueCodes.length > 30 && (
                <span className="text-[11px] text-neutral-500 px-1">
                  +{uniqueCodes.length - 30} more
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Live Label Sheet Preview */}
        <div className="lg:col-span-7 bg-white rounded-md border border-[#E5E5E5] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
            <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
              Print Sheet Preview (
              {printLayout === 'thermal' ? '50×25mm Thermal Roll' : 'A4 3-Column Grid'})
            </h2>
            <span className="text-xs font-mono text-neutral-500 tabular-nums">
              {safeQuantity} UNIQUE TAG{safeQuantity > 1 ? 'S' : ''}
            </span>
          </div>

          <div className="bg-[#F6F6F6] border border-[#E5E5E5] rounded-md p-4 max-h-[560px] overflow-y-auto">
            <div
              className={
                printLayout === 'a4'
                  ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3'
                  : 'flex flex-col items-center gap-3'
              }
            >
              {uniqueCodes.slice(0, 24).map((code) => (
                <div
                  key={code}
                  className={`bg-white border border-[#E5E5E5] rounded-sm flex flex-col items-center justify-center p-2.5 text-center ${
                    printLayout === 'thermal' ? 'w-[50mm] min-h-[25mm]' : 'w-full'
                  }`}
                >
                  {showName && selectedProduct && (
                    <div className="text-[10px] font-extrabold uppercase tracking-tight text-[#0A0A0A] truncate max-w-full leading-tight mb-1">
                      {selectedProduct.name}
                    </div>
                  )}

                  {format === 'QRCODE' ? (
                    <div className="flex items-center justify-center gap-2.5 w-full">
                      <QrCodeSvg value={code} size={printLayout === 'thermal' ? 42 : 58} />
                      <div className="text-left min-w-0">
                        <div className="font-mono text-[9px] font-bold text-[#0A0A0A] break-all leading-tight">
                          {code}
                        </div>
                        {showSku && selectedProduct?.sku && (
                          <div className="font-mono text-[8px] text-neutral-500 mt-0.5">
                            SKU: {selectedProduct.sku}
                          </div>
                        )}
                        {showPrice && selectedProduct && (
                          <div className="text-[10px] font-extrabold text-[#0A0A0A] tabular-nums mt-0.5">
                            {formatInr(selectedProduct.price)}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <BarcodeSvg
                        value={code}
                        format="CODE128"
                        height={printLayout === 'thermal' ? 26 : 36}
                        width={printLayout === 'thermal' ? 1.15 : 1.3}
                        fontSize={printLayout === 'thermal' ? 8 : 9}
                      />
                      {(showSku || showPrice) && selectedProduct && (
                        <div className="flex items-center justify-between w-full px-1 text-[9px] text-neutral-600 font-mono">
                          <span>{showSku ? selectedProduct.sku : ''}</span>
                          <span className="font-extrabold text-[#0A0A0A] tabular-nums">
                            {showPrice ? formatInr(selectedProduct.price) : ''}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
            {safeQuantity > 24 && (
              <p className="text-center text-xs text-neutral-500 mt-3 font-medium">
                Showing first 24 labels in preview; all {safeQuantity} unique labels will print.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Print-Only Container */}
      <div className="hidden print:block print-only-container">
        <div className={printLayout === 'a4' ? 'a4-grid' : ''}>
          {uniqueCodes.map((code) => (
            <div
              key={code}
              className={printLayout === 'thermal' ? 'thermal-label' : 'a4-label'}
            >
              {showName && selectedProduct && (
                <div className="text-[7.5pt] font-extrabold uppercase text-black truncate max-w-full leading-tight mb-0.5">
                  {selectedProduct.name}
                </div>
              )}

              {format === 'QRCODE' ? (
                <div className="flex items-center justify-center gap-2 w-full">
                  <QrCodeSvg value={code} size={printLayout === 'thermal' ? 40 : 54} />
                  <div className="text-left min-w-0">
                    <div className="font-mono text-[6.5pt] font-bold text-black break-all leading-tight">
                      {code}
                    </div>
                    {showSku && selectedProduct?.sku && (
                      <div className="font-mono text-[6pt] text-black mt-0.5">
                        {selectedProduct.sku}
                      </div>
                    )}
                    {showPrice && selectedProduct && (
                      <div className="text-[7.5pt] font-extrabold text-black tabular-nums mt-0.5">
                        {formatInr(selectedProduct.price)}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <BarcodeSvg
                    value={code}
                    format="CODE128"
                    height={printLayout === 'thermal' ? 24 : 34}
                    width={printLayout === 'thermal' ? 1.1 : 1.25}
                    fontSize={printLayout === 'thermal' ? 7.5 : 8.5}
                  />
                  {(showSku || showPrice) && selectedProduct && (
                    <div className="flex items-center justify-between w-full px-1 text-[6.5pt] text-black font-mono mt-0.5">
                      <span>{showSku ? selectedProduct.sku : ''}</span>
                      <span className="font-extrabold">
                        {showPrice ? formatInr(selectedProduct.price) : ''}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
