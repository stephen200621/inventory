'use client';

import { useMemo, useState } from 'react';
import {
  generateInternalCode128,
  generateInternalEan13,
  normalizeToEan13,
} from '@/lib/barcode';
import type { BarcodeFormat, Product, ProductUnit } from '@/types/database';
import BarcodeSvg from '@/components/barcodes/BarcodeSvg';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Printer,
  RefreshCw,
  ShieldCheck,
  Tag,
} from 'lucide-react';

type PrintLayout = 'thermal' | 'a4';

export default function BarcodeGenerator({
  products,
  initialUnits,
  initialProductId,
}: {
  products: Product[];
  initialUnits: ProductUnit[];
  initialProductId: string;
}) {
  const initialProduct = products.find((p) => p.id === initialProductId) || products[0] || null;

  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProduct?.id || ''
  );
  const [units, setUnits] = useState<ProductUnit[]>(initialUnits);
  const [serializedMode, setSerializedMode] = useState<boolean>(true);
  const [generatedPreviewCodes, setGeneratedPreviewCodes] = useState<string[]>([]);

  const [customMode, setCustomMode] = useState<boolean>(products.length === 0);
  const [customTitle, setCustomTitle] = useState<string>('Internal Stock Item');
  const [customCode, setCustomCode] = useState<string>(() => generateInternalCode128());
  const [customSku, setCustomSku] = useState<string>('INT-001');
  const [customPrice, setCustomPrice] = useState<string>('0.00');

  const [format, setFormat] = useState<BarcodeFormat>('CODE128');
  const [quantity, setQuantity] = useState<number>(6);
  const [printLayout, setPrintLayout] = useState<PrintLayout>('a4');
  const [showName, setShowName] = useState<boolean>(true);
  const [showSku, setShowSku] = useState<boolean>(true);
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [printing, setPrinting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const productUnits = useMemo(
    () => units.filter((u) => u.product_id === selectedProductId),
    [units, selectedProductId]
  );

  const inStockUnits = useMemo(
    () => productUnits.filter((u) => u.status === 'in_stock'),
    [productUnits]
  );

  const stockedOutUnits = useMemo(
    () => productUnits.filter((u) => u.status === 'stocked_out'),
    [productUnits]
  );

  const rawBarcodeValue = customMode
    ? customCode
    : selectedProduct?.barcode || customCode;

  const labelTitle = customMode
    ? customTitle
    : selectedProduct?.name || 'Product Label';

  const labelSku = customMode ? customSku : selectedProduct?.sku || '';
  const labelPrice = customMode
    ? Number(customPrice || 0)
    : Number(selectedProduct?.price || 0);

  const eanValidation = useMemo(() => {
    if (format !== 'EAN13') return { valid: true, value: rawBarcodeValue };
    // In serialized mode for an inventory product, we mint valid internal EAN-13 per unit
    if (!customMode && serializedMode) {
      return { valid: true, value: rawBarcodeValue };
    }
    return normalizeToEan13(rawBarcodeValue);
  }, [format, rawBarcodeValue, customMode, serializedMode]);

  const effectiveBarcodeValue =
    format === 'EAN13' && eanValidation.valid ? eanValidation.value : rawBarcodeValue;

  const safeQuantity = Math.min(200, Math.max(1, Math.floor(quantity || 1)));

  // Build exact array of barcode values to render on screen & print sheet
  const labelCodes = useMemo(() => {
    if (!customMode && serializedMode) {
      if (generatedPreviewCodes.length === safeQuantity) {
        return generatedPreviewCodes;
      }
      // Show clear preview placeholders until "Generate & Print" mints real unique codes
      const stem = (selectedProduct?.sku || selectedProduct?.name || 'ITEM')
        .toUpperCase()
        .replace(/[^A-Z0-9-]+/g, '')
        .slice(0, 10);
      return Array.from({ length: safeQuantity }, (_, idx) =>
        format === 'EAN13'
          ? `200000000${String(idx + 1).padStart(3, '0')}${
              normalizeToEan13(`200000000${String(idx + 1).padStart(3, '0')}`).value.slice(-1)
            }`
          : `${stem}-U${String(idx + 1).padStart(3, '0')}`
      );
    }
    return Array.from({ length: safeQuantity }, () => effectiveBarcodeValue);
  }, [
    customMode,
    serializedMode,
    generatedPreviewCodes,
    safeQuantity,
    selectedProduct,
    format,
    effectiveBarcodeValue,
  ]);

  function handleGenerateInternalCode() {
    setCustomMode(true);
    setGeneratedPreviewCodes([]);
    if (format === 'EAN13') {
      setCustomCode(generateInternalEan13());
    } else {
      setCustomCode(generateInternalCode128());
    }
  }

  async function handlePrint() {
    setStatusMsg(null);

    if (!customMode && !selectedProduct) {
      setStatusMsg({ type: 'error', text: 'Select a product first.' });
      return;
    }

    if ((customMode || !serializedMode) && !effectiveBarcodeValue.trim()) {
      setStatusMsg({ type: 'error', text: 'Enter or select a barcode value first.' });
      return;
    }

    if ((customMode || !serializedMode) && format === 'EAN13' && !eanValidation.valid) {
      setStatusMsg({
        type: 'error',
        text: eanValidation.reason || 'Invalid EAN-13 barcode value.',
      });
      return;
    }

    setPrinting(true);
    try {
      if (!customMode && selectedProduct && serializedMode) {
        // Mint N unique single-use unit barcodes in product_units + log print run
        const res = await fetch('/api/barcodes/generate-units', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: selectedProduct.id,
            barcodeFormat: format,
            quantity: safeQuantity,
          }),
        });

        const data = (await res.json()) as { units?: ProductUnit[]; error?: string };
        if (!res.ok || !data.units) {
          setStatusMsg({
            type: 'error',
            text: data.error || 'Failed to generate unique unit barcodes.',
          });
          return;
        }

        const mintedUnits = data.units;
        setUnits((prev) => [...mintedUnits, ...prev]);
        setGeneratedPreviewCodes(mintedUnits.map((u) => u.unit_barcode));
        setStatusMsg({
          type: 'success',
          text: `Generated ${mintedUnits.length} unique single-use ${format} unit barcode(s) for ${selectedProduct.name}. Each label can be stocked out once.`,
        });
      } else if (!customMode && selectedProduct) {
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
            text: data.error || 'Failed to record barcode print log.',
          });
          return;
        }

        setStatusMsg({
          type: 'success',
          text: `Logged ${safeQuantity} ${format} label(s) for ${selectedProduct.name}.`,
        });
      }

      // Allow JsBarcode SVG elements to paint newly minted codes before printing
      setTimeout(() => {
        window.print();
      }, 220);
    } finally {
      setPrinting(false);
    }
  }

  function handleReprintExistingInStock() {
    if (!selectedProduct || inStockUnits.length === 0) return;
    const codes = inStockUnits.slice(0, safeQuantity).map((u) => u.unit_barcode);
    setGeneratedPreviewCodes(codes);
    setQuantity(codes.length);
    setStatusMsg({
      type: 'success',
      text: `Loaded ${codes.length} existing in-stock unit label(s) for printing.`,
    });
    setTimeout(() => {
      window.print();
    }, 220);
  }

  return (
    <div className="space-y-6">
      {/* Dynamic @page size for selected print layout */}
      <style media="print">{`
        @page {
          size: ${printLayout === 'thermal' ? '50mm 25mm' : 'A4 portrait'};
          margin: ${printLayout === 'thermal' ? '0' : '10mm'};
        }
      `}</style>

      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Barcode Generator &amp; Label Printer
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Generate unique single-use unit barcodes per physical item or master SKU labels.
          </p>
        </div>

        <button
          type="button"
          onClick={handlePrint}
          disabled={
            printing ||
            ((customMode || !serializedMode) && format === 'EAN13' && !eanValidation.valid)
          }
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition"
        >
          <Printer className="h-4 w-4" />
          {printing
            ? 'Generating & Preparing...'
            : !customMode && serializedMode
              ? `Generate & Print ${safeQuantity} Unique Label${safeQuantity > 1 ? 's' : ''}`
              : `Print ${safeQuantity} Label${safeQuantity > 1 ? 's' : ''}`}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`no-print rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5 ${
            statusMsg.type === 'success'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Controls Panel */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                <Barcode className="h-4 w-4 text-teal-600" />
                Label Configuration
              </h2>
              <button
                type="button"
                onClick={handleGenerateInternalCode}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Generate Internal Code
              </button>
            </div>

            <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setCustomMode(false);
                  setGeneratedPreviewCodes([]);
                }}
                disabled={products.length === 0}
                className={`py-1.5 text-xs font-semibold rounded-md transition ${
                  !customMode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 disabled:opacity-40'
                }`}
              >
                Inventory Product
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomMode(true);
                  setGeneratedPreviewCodes([]);
                }}
                className={`py-1.5 text-xs font-semibold rounded-md transition ${
                  customMode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Internal / Custom Code
              </button>
            </div>

            {!customMode ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Select Product
                  </label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => {
                      setSelectedProductId(e.target.value);
                      setGeneratedPreviewCodes([]);
                    }}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku || p.barcode}) — Stock: {p.stock_quantity}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Single-Use Serialized Toggle */}
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-teal-50/70 border border-teal-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={serializedMode}
                    onChange={(e) => {
                      setSerializedMode(e.target.checked);
                      setGeneratedPreviewCodes([]);
                    }}
                    className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-teal-950 flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                      Unique Single-Use Barcode Per Item (Recommended)
                    </span>
                    <span className="text-teal-800/80 block mt-0.5">
                      Each printed label receives a distinct barcode registered in inventory. Once
                      scanned as Stock-Out, that barcode is retired and cannot be used again.
                    </span>
                  </div>
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Label Title
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Barcode Value
                    </label>
                    <input
                      type="text"
                      value={customCode}
                      onChange={(e) => setCustomCode(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      SKU Text
                    </label>
                    <input
                      type="text"
                      value={customSku}
                      onChange={(e) => setCustomSku(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Display Price ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Barcode Format
                </label>
                <select
                  value={format}
                  onChange={(e) => {
                    setFormat(e.target.value as BarcodeFormat);
                    setGeneratedPreviewCodes([]);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="CODE128">CODE 128 (Any SKU/Text)</option>
                  <option value="EAN13">EAN-13 (12-13 Digits)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Label Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(Math.min(200, Math.max(1, Number(e.target.value) || 1)));
                    setGeneratedPreviewCodes([]);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
                />
              </div>
            </div>

            {(customMode || !serializedMode) && format === 'EAN13' && !eanValidation.valid && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-2">
                <p>{eanValidation.reason}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFormat('CODE128')}
                    className="px-2.5 py-1 rounded bg-white border border-amber-300 font-semibold"
                  >
                    Switch to CODE128
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomMode(true);
                      setCustomCode(generateInternalEan13());
                    }}
                    className="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold"
                  >
                    Generate Internal EAN-13
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Print Sheet Template
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPrintLayout('thermal')}
                  className={`flex items-center gap-2 p-3 rounded-lg border text-left text-xs transition ${
                    printLayout === 'thermal'
                      ? 'border-teal-500 bg-teal-50 text-teal-900 font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Tag className="h-4 w-4 shrink-0" />
                  <div>
                    <div>50 × 25 mm</div>
                    <div className="text-[10px] opacity-75 font-normal">Thermal Roll</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPrintLayout('a4')}
                  className={`flex items-center gap-2 p-3 rounded-lg border text-left text-xs transition ${
                    printLayout === 'a4'
                      ? 'border-teal-500 bg-teal-50 text-teal-900 font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <FileSpreadsheet className="h-4 w-4 shrink-0" />
                  <div>
                    <div>A4 Sticker Sheet</div>
                    <div className="text-[10px] opacity-75 font-normal">3-Col Grid</div>
                  </div>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showName}
                  onChange={(e) => setShowName(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                Show Name
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSku}
                  onChange={(e) => setShowSku(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                Show SKU
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                Show Price
              </label>
            </div>
          </div>

          {/* Serialized Unit Status Card */}
          {!customMode && selectedProduct && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 text-sm">
                  Serialized Unit Barcodes
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 font-semibold">
                    {inStockUnits.length} Active
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
                    {stockedOutUnits.length} Used
                  </span>
                </div>
              </div>

              {inStockUnits.length > 0 && (
                <button
                  type="button"
                  onClick={handleReprintExistingInStock}
                  className="w-full py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Re-print {Math.min(safeQuantity, inStockUnits.length)} Existing Active Unit
                  Label(s)
                </button>
              )}

              {productUnits.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No serialized unit labels generated for this product yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-44 overflow-y-auto text-xs">
                  {productUnits.slice(0, 20).map((u) => (
                    <li key={u.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-slate-800 truncate">{u.unit_barcode}</span>
                      {u.status === 'in_stock' ? (
                        <span className="text-teal-700 font-semibold shrink-0">Ready</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-600 font-semibold shrink-0">
                          <Lock className="h-3 w-3" />
                          Retired
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Live Screen Preview */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-semibold text-slate-900 text-sm">
                Print Preview ({printLayout === 'thermal' ? '50×25mm Thermal' : 'A4 3-Column Sheet'})
              </h2>
              {!customMode && serializedMode && generatedPreviewCodes.length !== safeQuantity && (
                <p className="text-[11px] text-amber-700 mt-0.5">
                  Preview layout shown below — clicking &ldquo;Generate &amp; Print&rdquo; mints{' '}
                  {safeQuantity} unique database-tracked barcodes before printing.
                </p>
              )}
            </div>
            <span className="text-xs text-slate-500">
              Showing {safeQuantity} label{safeQuantity > 1 ? 's' : ''}
            </span>
          </div>

          <div className="bg-slate-100 rounded-xl p-4 max-h-[540px] overflow-y-auto">
            <div
              className={
                printLayout === 'a4'
                  ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3'
                  : 'flex flex-col items-center gap-3'
              }
            >
              {labelCodes.slice(0, 24).map((code, idx) => (
                <div
                  key={`${code}-${idx}`}
                  className={`bg-white border border-slate-300 rounded-md flex flex-col items-center justify-center p-2.5 text-center shadow-2xs ${
                    printLayout === 'thermal' ? 'w-[50mm] min-h-[25mm]' : 'w-full'
                  }`}
                >
                  {showName && (
                    <div className="text-[10px] font-bold text-slate-900 truncate max-w-full leading-tight">
                      {labelTitle}
                    </div>
                  )}
                  <BarcodeSvg
                    value={code}
                    format={format}
                    height={printLayout === 'thermal' ? 28 : 38}
                    width={printLayout === 'thermal' ? 1.25 : 1.4}
                    fontSize={printLayout === 'thermal' ? 9 : 10}
                  />
                  {(showSku || showPrice) && (
                    <div className="flex items-center justify-between w-full px-1 text-[9px] text-slate-600 font-mono">
                      <span>{showSku ? labelSku : ''}</span>
                      <span className="font-bold text-slate-900">
                        {showPrice ? `$${labelPrice.toFixed(2)}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {safeQuantity > 24 && (
              <p className="text-center text-xs text-slate-500 mt-3">
                Preview capped at 24 labels; all {safeQuantity} labels will print.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Print-Only Sheet */}
      <div className="hidden print:block print-only-container">
        <div className={printLayout === 'a4' ? 'a4-grid' : ''}>
          {labelCodes.map((code, idx) => (
            <div
              key={`${code}-${idx}`}
              className={printLayout === 'thermal' ? 'thermal-label' : 'a4-label'}
            >
              {showName && (
                <div className="text-[8pt] font-bold text-black truncate max-w-full leading-tight mb-0.5">
                  {labelTitle}
                </div>
              )}
              <BarcodeSvg
                value={code}
                format={format}
                height={printLayout === 'thermal' ? 26 : 36}
                width={printLayout === 'thermal' ? 1.2 : 1.35}
                fontSize={printLayout === 'thermal' ? 8 : 9}
              />
              {(showSku || showPrice) && (
                <div className="flex items-center justify-between w-full px-1 text-[7pt] text-black font-mono mt-0.5">
                  <span>{showSku ? labelSku : ''}</span>
                  <span className="font-bold">
                    {showPrice ? `$${labelPrice.toFixed(2)}` : ''}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
