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

      <div className="no-print flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#D8CFC2]/70 pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
            Single-Use Serialized Label Studio
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-0.5">
            Unique QR &amp; Barcode Labels
          </h1>
          <p className="text-sm text-[#78716C] mt-1">
            Generates N distinct database-registered labels (
            <code className="font-mono text-xs bg-[#F3EFE9] border border-[#D8CFC2]/75 text-[#B45309] px-1.5 py-0.5 rounded">
              SKU-XXXXXX
            </code>
            ). Printable stickers remain pure black-on-white.
          </p>
        </div>

        <button suppressHydrationWarning
          type="button"
          onClick={handleGenerateAndPrint}
          disabled={generating || !selectedProduct}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#18181B] hover:bg-[#27272A] disabled:opacity-40 text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 transition shrink-0"
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Printer className="h-4 w-4" />
          )}
          {generating
            ? 'Minting Unique Labels...'
            : `Generate & Print ${safeQuantity} Unique Label${safeQuantity > 1 ? 's' : ''}`}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`no-print rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2.5 backdrop-blur-md ${
            statusMsg.type === 'success'
              ? 'bg-[#E6F2EC] border-[#2F6B4F]/25 text-[#2F6B4F]'
              : 'bg-[#FDE8E8] border-[#B91C1C]/25 text-[#B91C1C]'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-[#2F6B4F] shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-[#B91C1C] shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-[#D8CFC2]/65 pb-3">
              <h2 className="font-bold text-sm text-[#1C1917]">Label Settings</h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#E6F2EC] text-[#2F6B4F]">
                <ShieldCheck className="h-3 w-3" />
                DB-Tracked Single-Use
              </span>
            </div>

            {products.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#F3EFE9] border border-[#D8CFC2]/75 text-xs text-[#78716C]">
                No products in catalog yet. An administrator must add products before generating
                labels.
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                  Target Product
                </label>
                <select suppressHydrationWarning
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    setActiveBatchCodes([]);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm font-medium text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku || p.barcode}) — {p.stock_quantity} in stock
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                Tag Format
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button suppressHydrationWarning
                  type="button"
                  onClick={() => setFormat('QRCODE')}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition ${
                    format === 'QRCODE'
                      ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                      : 'bg-[#FFFDF9]/80 text-[#1C1917] border-[#D8CFC2]/75 hover:border-[#18181B]'
                  }`}
                >
                  <QrCode className="h-4 w-4 shrink-0" />
                  <div>
                    <div className="text-xs font-bold">QR Code</div>
                    <div
                      className={`text-[10px] ${
                        format === 'QRCODE' ? 'text-[#FAF8F5]/75' : 'text-[#78716C]'
                      }`}
                    >
                      Recommended
                    </div>
                  </div>
                </button>

                <button suppressHydrationWarning
                  type="button"
                  onClick={() => setFormat('CODE128')}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition ${
                    format === 'CODE128'
                      ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                      : 'bg-[#FFFDF9]/80 text-[#1C1917] border-[#D8CFC2]/75 hover:border-[#18181B]'
                  }`}
                >
                  <Barcode className="h-4 w-4 shrink-0" />
                  <div>
                    <div className="text-xs font-bold">Code 128</div>
                    <div
                      className={`text-[10px] ${
                        format === 'CODE128' ? 'text-[#FAF8F5]/75' : 'text-[#78716C]'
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
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                  Quantity (N Unique)
                </label>
                <input suppressHydrationWarning
                  type="number"
                  min={1}
                  max={200}
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(Math.min(200, Math.max(1, Number(e.target.value) || 1)));
                    setActiveBatchCodes([]);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm font-bold tabular-nums text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                  Print Media
                </label>
                <div className="grid grid-cols-2 gap-1.5 h-[42px]">
                  <button suppressHydrationWarning
                    type="button"
                    onClick={() => setPrintLayout('thermal')}
                    className={`flex items-center justify-center gap-1 rounded-xl border text-xs font-bold ${
                      printLayout === 'thermal'
                        ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                        : 'bg-[#FFFDF9]/80 text-[#78716C] border-[#D8CFC2]/75'
                    }`}
                  >
                    <Tag className="h-3 w-3" />
                    50×25
                  </button>
                  <button suppressHydrationWarning
                    type="button"
                    onClick={() => setPrintLayout('a4')}
                    className={`flex items-center justify-center gap-1 rounded-xl border text-xs font-bold ${
                      printLayout === 'a4'
                        ? 'bg-[#18181B] text-[#FAF8F5] border-[#18181B]'
                        : 'bg-[#FFFDF9]/80 text-[#78716C] border-[#D8CFC2]/75'
                    }`}
                  >
                    <FileSpreadsheet className="h-3 w-3" />
                    A4
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#D8CFC2]/65 flex flex-wrap gap-4 text-xs font-medium text-[#78716C]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input suppressHydrationWarning
                  type="checkbox"
                  checked={showName}
                  onChange={(e) => setShowName(e.target.checked)}
                  className="accent-[#18181B]"
                />
                Product Name
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input suppressHydrationWarning
                  type="checkbox"
                  checked={showSku}
                  onChange={(e) => setShowSku(e.target.checked)}
                  className="accent-[#18181B]"
                />
                SKU
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input suppressHydrationWarning
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="accent-[#18181B]"
                />
                Price (₹)
              </label>
            </div>
          </div>

          {selectedProduct && (
            <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-xs text-[#1C1917]">
                  Un-Scanned Generated Labels
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-[#FCEFD9] text-[#B45309] text-[10px] font-bold tabular-nums">
                  {pendingGeneratedForProduct.length} ready for In
                </span>
              </div>

              {pendingGeneratedForProduct.length > 0 ? (
                <>
                  <button suppressHydrationWarning
                    type="button"
                    onClick={handleReprintPending}
                    className="w-full py-2 px-3 rounded-full border border-[#D8CFC2]/80 bg-[#FFFDF9]/85 hover:border-[#18181B] text-xs font-semibold text-[#1C1917] transition"
                  >
                    Re-Print {Math.min(safeQuantity, pendingGeneratedForProduct.length)} Existing
                    Generated Label(s)
                  </button>
                  <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                    {pendingGeneratedForProduct.slice(0, 20).map((u) => (
                      <span
                        key={u.id}
                        className="font-mono text-[10px] bg-[#F3EFE9] border border-[#D8CFC2]/75 text-[#B45309] px-2 py-0.5 rounded-md"
                      >
                        {u.unit_code}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#78716C]">
                  No pending generated labels for this SKU yet. Click Generate &amp; Print above.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#D8CFC2]/65 pb-3">
            <div>
              <h2 className="font-bold text-sm text-[#1C1917]">
                Print Sheet Preview (
                {printLayout === 'thermal' ? '50×25mm Thermal Roll' : 'A4 3-Column Grid'})
              </h2>
              <p className="text-[11px] text-[#78716C] mt-0.5">
                {isMintedBatch
                  ? `Showing ${displayCodes.length} minted single-use codes registered in inventory_units.`
                  : 'Preview layout — click "Generate & Print" to mint unique database-tracked codes.'}
              </p>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                isMintedBatch
                  ? 'bg-[#E6F2EC] text-[#2F6B4F]'
                  : 'bg-[#F3EFE9] text-[#78716C]'
              }`}
            >
              {isMintedBatch ? 'Minted' : 'Preview'}
            </span>
          </div>

          <div className="bg-[#F3EFE9]/80 border border-[#D8CFC2]/75 rounded-xl p-4 max-h-[560px] overflow-y-auto">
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
                  className={`bg-white text-black border border-neutral-300 rounded-sm flex flex-col items-center justify-center p-2.5 text-center shadow-md ${
                    printLayout === 'thermal' ? 'w-[50mm] min-h-[25mm]' : 'w-full'
                  }`}
                >
                  {showName && selectedProduct && (
                    <div className="text-[10px] font-extrabold uppercase tracking-tight text-black truncate max-w-full leading-tight mb-1">
                      {selectedProduct.name}
                    </div>
                  )}

                  {format === 'QRCODE' ? (
                    <div className="flex items-center justify-center gap-2.5 w-full">
                      <QrCodeSvg value={code} size={printLayout === 'thermal' ? 42 : 58} />
                      <div className="text-left min-w-0">
                        <div className="font-mono text-[9px] font-bold text-black break-all leading-tight">
                          {code}
                        </div>
                        {showSku && selectedProduct?.sku && (
                          <div className="font-mono text-[8px] text-neutral-600 mt-0.5">
                            SKU: {selectedProduct.sku}
                          </div>
                        )}
                        {showPrice && selectedProduct && (
                          <div className="text-[10px] font-extrabold text-black tabular-nums mt-0.5">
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
                        <div className="flex items-center justify-between w-full px-1 text-[9px] text-neutral-700 font-mono">
                          <span>{showSku ? selectedProduct.sku : ''}</span>
                          <span className="font-extrabold text-black tabular-nums">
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

      {/* Print-Only Sheet (pure black-on-white) */}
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
