'use client';

import { useMemo, useState } from 'react';
import { formatInr } from '@/lib/format';
import type { BarcodeFormat, InventoryUnit, Product } from '@/types/database';
import BarcodeSvg from '@/components/barcodes/BarcodeSvg';
import QrCodeSvg from '@/components/barcodes/QrCodeSvg';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Printer,
  QrCode,
  ShieldCheck,
  Tag,
} from 'lucide-react';

type PrintLayout = 'thermal' | 'a4';
type LabelFormat = Extract<BarcodeFormat, 'QRCODE' | 'CODE128'>;

export default function BarcodeGenerator({
  products,
  initialGeneratedUnits,
  initialProductId,
}: {
  products: Product[];
  initialGeneratedUnits: InventoryUnit[];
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

  const [generatedUnits, setGeneratedUnits] = useState<InventoryUnit[]>(initialGeneratedUnits);
  const [activeBatchCodes, setActiveBatchCodes] = useState<string[]>([]);
  const [generating, setGenerating] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const safeQuantity = Math.min(200, Math.max(1, Math.floor(quantity || 1)));

  const pendingGeneratedForProduct = useMemo(
    () => generatedUnits.filter((u) => u.product_id === selectedProductId && u.status === 'generated'),
    [generatedUnits, selectedProductId]
  );

  // Preview placeholder codes before clicking Generate & Print, or exact minted DB codes after
  const displayCodes = useMemo(() => {
    if (activeBatchCodes.length > 0) {
      return activeBatchCodes;
    }
    const stem = (selectedProduct?.sku || selectedProduct?.name || 'ITEM')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 12) || 'ITEM';
    return Array.from(
      { length: safeQuantity },
      (_, idx) => `${stem}-PREVIEW${String(idx + 1).padStart(2, '0')}`
    );
  }, [activeBatchCodes, selectedProduct, safeQuantity]);

  const isMintedBatch = activeBatchCodes.length > 0;

  async function handleGenerateAndPrint() {
    setStatusMsg(null);
    if (!selectedProduct) {
      setStatusMsg({ type: 'error', text: 'Select a product first.' });
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch('/api/labels/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: selectedProduct.id,
          barcodeFormat: format,
          quantity: safeQuantity,
        }),
      });

      const data = (await res.json()) as {
        units?: InventoryUnit[];
        unitCodes?: string[];
        error?: string;
      };

      if (!res.ok || !data.unitCodes || !data.units) {
        setStatusMsg({
          type: 'error',
          text: data.error || 'Failed to generate unique single-use labels.',
        });
        return;
      }

      setGeneratedUnits((prev) => [...data.units!, ...prev]);
      setActiveBatchCodes(data.unitCodes);
      setStatusMsg({
        type: 'success',
        text: `Generated ${data.unitCodes.length} distinct single-use ${
          format === 'QRCODE' ? 'QR' : 'Code 128'
        } label(s) in inventory_units (status: generated). Scan each label once in Stock-In to add to stock.`,
      });

      setTimeout(() => {
        window.print();
      }, 220);
    } finally {
      setGenerating(false);
    }
  }

  function handleReprintPending() {
    if (pendingGeneratedForProduct.length === 0) return;
    const codes = pendingGeneratedForProduct.slice(0, safeQuantity).map((u) => u.unit_code);
    setActiveBatchCodes(codes);
    setStatusMsg({
      type: 'success',
      text: `Loaded ${codes.length} existing un-scanned generated label(s) for printing.`,
    });
    setTimeout(() => {
      window.print();
    }, 220);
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
            SINGLE-USE SERIALIZED LABEL STUDIO
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            UNIQUE QR &amp; BARCODE LABELS
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Generates N distinct database-registered labels (<code className="font-mono text-xs bg-white border border-[#E5E5E5] px-1.5 py-0.5 rounded">SKU-XXXXXX</code>). Each label can be stocked in once and stocked out once.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateAndPrint}
          disabled={generating || !selectedProduct}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-extrabold uppercase tracking-[0.1em] rounded-md transition shrink-0"
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Printer className="h-4 w-4" />
          )}
          {generating
            ? 'MINTING UNIQUE LABELS...'
            : `GENERATE & PRINT ${safeQuantity} UNIQUE LABEL${safeQuantity > 1 ? 'S' : ''}`}
        </button>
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

      {/* Controls + Preview */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-md border border-[#E5E5E5] p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
                Label Settings
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200">
                <ShieldCheck className="h-3 w-3" />
                DB-Tracked Single-Use
              </span>
            </div>

            {products.length === 0 ? (
              <div className="p-4 bg-[#F6F6F6] border border-[#E5E5E5] rounded-md text-xs text-neutral-600">
                No products in catalog yet. An administrator must add products before generating
                labels.
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                  Target Product
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    setActiveBatchCodes([]);
                  }}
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
                      Recommended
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
                      Linear Barcode
                    </div>
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                  Quantity (N Unique)
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(Math.min(200, Math.max(1, Number(e.target.value) || 1)));
                    setActiveBatchCodes([]);
                  }}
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
          </div>

          {/* Unused 'generated' Labels Card */}
          {selectedProduct && (
            <div className="bg-white rounded-md border border-[#E5E5E5] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
                  Un-Scanned Generated Labels
                </h3>
                <span className="px-2 py-0.5 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] text-[10px] font-extrabold tabular-nums">
                  {pendingGeneratedForProduct.length} READY FOR STOCK-IN
                </span>
              </div>

              {pendingGeneratedForProduct.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={handleReprintPending}
                    className="w-full py-2 px-3 rounded-md border border-[#E5E5E5] hover:border-[#0A0A0A] text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]"
                  >
                    Re-Print {Math.min(safeQuantity, pendingGeneratedForProduct.length)} Existing
                    Generated Label(s)
                  </button>
                  <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                    {pendingGeneratedForProduct.slice(0, 20).map((u) => (
                      <span
                        key={u.id}
                        className="font-mono text-[10px] bg-[#F6F6F6] border border-[#E5E5E5] px-2 py-0.5 rounded-sm"
                      >
                        {u.unit_code}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-neutral-400">
                  No pending generated labels for this SKU yet. Click Generate &amp; Print above.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Live Label Sheet Preview */}
        <div className="lg:col-span-7 bg-white rounded-md border border-[#E5E5E5] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
            <div>
              <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
                Print Sheet Preview (
                {printLayout === 'thermal' ? '50×25mm Thermal Roll' : 'A4 3-Column Grid'})
              </h2>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                {isMintedBatch
                  ? `Showing ${displayCodes.length} minted single-use codes registered in inventory_units.`
                  : 'Preview layout — click "Generate & Print" to mint unique database-tracked codes.'}
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider ${
                isMintedBatch ? 'bg-emerald-500 text-white' : 'bg-[#F6F6F6] text-neutral-600'
              }`}
            >
              {isMintedBatch ? 'MINTED' : 'PREVIEW'}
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
              {displayCodes.slice(0, 24).map((code) => (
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
          </div>
        </div>
      </div>

      {/* Print-Only Sheet */}
      <div className="hidden print:block print-only-container">
        <div className={printLayout === 'a4' ? 'a4-grid' : ''}>
          {displayCodes.map((code) => (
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
