'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { generateInternalSku } from '@/lib/barcode';
import { playScanErrorSound, playScanSuccessSound } from '@/lib/sound';
import type {
  AdjustStockResponse,
  BarcodeLookupResult,
  Product,
  ProductUnit,
} from '@/types/database';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  Loader2,
  Lock,
  Package,
  PlusCircle,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';

type ScanMode = 'stock_in' | 'stock_out' | 'lookup';

interface SessionLogItem {
  id: string;
  time: string;
  barcode: string;
  title: string;
  detail: string;
  status: 'success' | 'error' | 'info';
}

export default function StockScanner({ isAdmin }: { isAdmin: boolean }) {
  const [mode, setMode] = useState<ScanMode>('stock_in');
  const [quantity, setQuantity] = useState<number>(1);
  const [note, setNote] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [keepFocus, setKeepFocus] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [processing, setProcessing] = useState(false);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');

  // Lookup / Add Product state
  const [foundProduct, setFoundProduct] = useState<Product | null>(null);
  const [foundUnit, setFoundUnit] = useState<ProductUnit | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [lookupData, setLookupData] = useState<BarcodeLookupResult | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // New Product Form (Admin)
  const [newName, setNewName] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newCategory, setNewCategory] = useState('General');
  const [newDescription, setNewDescription] = useState('');
  const [newPrice, setNewPrice] = useState('0.00');
  const [newStock, setNewStock] = useState('1');
  const [newReorder, setNewReorder] = useState('5');
  const [newImageUrl, setNewImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Feedback & session log
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    title: string;
    message: string;
  } | null>(null);
  const [sessionLogs, setSessionLogs] = useState<SessionLogItem[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerInstanceRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    isScanning?: boolean;
  } | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const processingRef = useRef(false);

  const pushLog = useCallback(
    (entry: Omit<SessionLogItem, 'id' | 'time'>) => {
      const now = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setSessionLogs((prev) => [
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          time: now,
        },
        ...prev.slice(0, 19),
      ]);
    },
    []
  );

  const runLookupAndPrefill = useCallback(
    async (barcode: string) => {
      setFoundProduct(null);
      setFoundUnit(null);
      setUnknownBarcode(null);
      setLookupData(null);

      const supabase = createClient();

      // 1. Check serialized unit barcodes first
      const { data: unitRow } = await supabase
        .from('product_units')
        .select('*, product:products(*)')
        .eq('unit_barcode', barcode)
        .maybeSingle();

      if (unitRow && (unitRow as ProductUnit).product) {
        const typedUnit = unitRow as ProductUnit;
        const parent = typedUnit.product as Product;
        setFoundUnit(typedUnit);
        setFoundProduct(parent);

        if (typedUnit.status === 'stocked_out') {
          if (soundEnabled) playScanErrorSound();
          setBanner({
            type: 'error',
            title: `${parent.name} — Retired Barcode`,
            message: `Unit barcode ${barcode} was already stocked out${
              typedUnit.stocked_out_at
                ? ` on ${new Date(typedUnit.stocked_out_at).toLocaleString()}`
                : ''
            } and cannot be used again.`,
          });
          pushLog({
            barcode,
            title: parent.name,
            detail: 'Retired unit barcode (already stocked out)',
            status: 'error',
          });
        } else {
          if (soundEnabled) playScanSuccessSound();
          setBanner({
            type: 'success',
            title: `${parent.name} (Unit Ready)`,
            message: `Serialized unit ${barcode} is in stock · Parent total: ${parent.stock_quantity} · $${Number(
              parent.price
            ).toFixed(2)}`,
          });
          pushLog({
            barcode,
            title: parent.name,
            detail: `Serialized unit ready (Parent stock: ${parent.stock_quantity})`,
            status: 'info',
          });
        }
        return;
      }

      // 2. Check master product barcode
      const { data: existing } = await supabase
        .from('products')
        .select('*')
        .eq('barcode', barcode)
        .maybeSingle();

      if (existing) {
        setFoundProduct(existing as Product);
        if (soundEnabled) playScanSuccessSound();
        setBanner({
          type: 'success',
          title: existing.name,
          message: `SKU ${existing.sku || '—'} · In stock: ${existing.stock_quantity} · $${Number(
            existing.price
          ).toFixed(2)}`,
        });
        pushLog({
          barcode,
          title: existing.name,
          detail: `Looked up (Stock: ${existing.stock_quantity})`,
          status: 'info',
        });
        return;
      }

      // Not in local inventory -> query public barcode lookup API
      setUnknownBarcode(barcode);
      setLookupLoading(true);
      setNewSku(generateInternalSku());
      setNewName('');
      setNewCategory('General');
      setNewDescription('');
      setNewPrice('0.00');
      setNewStock('1');
      setNewReorder('5');
      setNewImageUrl(null);

      try {
        const res = await fetch(`/api/barcode-lookup?code=${encodeURIComponent(barcode)}`);
        const data = (await res.json()) as BarcodeLookupResult;
        setLookupData(data);

        if (data.found) {
          setNewName(data.name || '');
          setNewCategory(data.category || 'General');
          setNewDescription(data.description || '');
          setNewImageUrl(data.imageUrl || null);
          if (soundEnabled) playScanSuccessSound();
          setBanner({
            type: 'info',
            title: 'External Product Match Found',
            message: `Auto-filled from ${
              data.source === 'openfoodfacts' ? 'Open Food Facts' : 'UPCitemdb'
            }. Review details below.`,
          });
          pushLog({
            barcode,
            title: data.name || barcode,
            detail: `Auto-filled from ${data.source}`,
            status: 'info',
          });
        } else {
          if (soundEnabled) playScanErrorSound();
          setBanner({
            type: 'info',
            title: 'New Barcode Detected',
            message:
              data.message ||
              'Not found in public APIs. Enter product details manually below.',
          });
          pushLog({
            barcode,
            title: 'Unknown Barcode',
            detail: 'Ready for manual entry',
            status: 'info',
          });
        }
      } catch {
        if (soundEnabled) playScanErrorSound();
        setBanner({
          type: 'error',
          title: 'Lookup Failed',
          message: 'Could not reach barcode lookup service. Enter product details manually.',
        });
      } finally {
        setLookupLoading(false);
      }
    },
    [pushLog, soundEnabled]
  );

  const handleScanCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || processingRef.current) return;

      const now = Date.now();
      if (lastScanRef.current.code === code && now - lastScanRef.current.at < 1600) {
        return;
      }
      lastScanRef.current = { code, at: now };

      processingRef.current = true;
      setProcessing(true);

      try {
        if (mode === 'lookup') {
          await runLookupAndPrefill(code);
          return;
        }

        const qty = Math.max(1, Math.floor(quantity || 1));
        const res = await fetch('/api/stock/adjust', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            barcode: code,
            change: mode === 'stock_in' ? qty : -qty,
            type: mode,
            note: note.trim(),
          }),
        });

        const payload = (await res.json()) as {
          result?: AdjustStockResponse;
          error?: string;
        };

        if (!res.ok || !payload.result) {
          if (soundEnabled) playScanErrorSound();
          const errMsg = payload.error || 'Failed to adjust stock';
          setBanner({
            type: 'error',
            title: res.status === 404 ? `Unknown Barcode: ${code}` : 'Stock Update Blocked',
            message: errMsg,
          });
          if (res.status === 404) {
            setUnknownBarcode(code);
          }
          pushLog({
            barcode: code,
            title: res.status === 404 ? 'Not in catalog' : 'Adjustment failed',
            detail: errMsg,
            status: 'error',
          });
          return;
        }

        const result = payload.result;
        setUnknownBarcode(null);
        if (soundEnabled) playScanSuccessSound();
        const sign = result.change_amount > 0 ? `+${result.change_amount}` : `${result.change_amount}`;
        const prevStock = result.new_stock - result.change_amount;
        setBanner({
          type: 'success',
          title: `${result.product_name} (${sign})`,
          message: `Stock updated: ${prevStock} → ${result.new_stock} units`,
        });
        pushLog({
          barcode: code,
          title: result.product_name,
          detail: `${sign} units → New stock: ${result.new_stock}`,
          status: 'success',
        });
      } finally {
        processingRef.current = false;
        setProcessing(false);
        setManualCode('');
        if (keepFocus && mode !== 'lookup') {
          setTimeout(() => inputRef.current?.focus(), 50);
        }
      }
    },
    [keepFocus, mode, note, pushLog, quantity, runLookupAndPrefill, soundEnabled]
  );

  // Ref keeps latest callback for html5-qrcode listener without restarting camera
  const handleScanRef = useRef(handleScanCode);
  useEffect(() => {
    handleScanRef.current = handleScanCode;
  }, [handleScanCode]);

  const stopCamera = useCallback(async () => {
    const instance = scannerInstanceRef.current;
    if (instance) {
      try {
        await instance.stop();
      } catch {
        // ignore if already stopped
      }
      try {
        instance.clear();
      } catch {
        // ignore
      }
      scannerInstanceRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (preferredCameraId?: string) => {
      setCameraError(null);
      await stopCamera();

      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        const available = await Html5Qrcode.getCameras();
        if (!available || available.length === 0) {
          setCameraError('No camera device found on this device.');
          return;
        }

        const mapped = available.map((c) => ({ id: c.id, label: c.label || `Camera ${c.id}` }));
        setCameras(mapped);

        const backCamera = mapped.find((c) => /back|rear|environment/i.test(c.label));
        const targetId = preferredCameraId || selectedCameraId || backCamera?.id || mapped[0].id;
        setSelectedCameraId(targetId);

        const qr = new Html5Qrcode('qr-reader-region');
        scannerInstanceRef.current = qr;

        await qr.start(
          targetId,
          {
            fps: 10,
            qrbox: { width: 260, height: 140 },
          },
          (decodedText) => {
            void handleScanRef.current(decodedText);
          },
          () => {
            // Ignore per-frame decode misses
          }
        );

        setCameraActive(true);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to access camera. Check browser permissions.';
        setCameraError(msg);
        setCameraActive(false);
      }
    },
    [selectedCameraId, stopCamera]
  );

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  // Auto-focus keyboard-wedge input when in stock_in / stock_out modes
  useEffect(() => {
    if (keepFocus && mode !== 'lookup') {
      inputRef.current?.focus();
    }
  }, [keepFocus, mode]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('stem', newSku || unknownBarcode || 'product');
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as { publicUrl?: string; error?: string };
      if (!res.ok || !data.publicUrl) {
        setBanner({
          type: 'error',
          title: 'Image Upload Failed',
          message: data.error || 'Could not upload image',
        });
        return;
      }
      setNewImageUrl(data.publicUrl);
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!unknownBarcode || !isAdmin) return;
    setSavingProduct(true);

    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barcode: unknownBarcode,
          sku: newSku.trim(),
          name: newName.trim(),
          description: newDescription.trim(),
          category: newCategory.trim() || 'General',
          price: Number(newPrice || 0),
          stockQuantity: Number(newStock || 0),
          reorderLevel: Number(newReorder || 5),
          externalImageUrl: newImageUrl,
        }),
      });

      const data = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !data.product) {
        if (soundEnabled) playScanErrorSound();
        setBanner({
          type: 'error',
          title: 'Could Not Save Product',
          message: data.error || 'Failed to create product',
        });
        return;
      }

      if (soundEnabled) playScanSuccessSound();
      setFoundProduct(data.product);
      setUnknownBarcode(null);
      setBanner({
        type: 'success',
        title: `Added "${data.product.name}"`,
        message: `Saved to catalog with ${data.product.stock_quantity} units in stock.`,
      });
      pushLog({
        barcode: data.product.barcode,
        title: data.product.name,
        detail: `Created product (Stock: ${data.product.stock_quantity})`,
        status: 'success',
      });
    } finally {
      setSavingProduct(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Dual-Mode Stock Scanner
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Scan with a USB/Bluetooth handheld scanner or live device camera.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 self-start"
        >
          {soundEnabled ? (
            <>
              <Volume2 className="h-4 w-4 text-teal-600" />
              Scan Audio On
            </>
          ) : (
            <>
              <VolumeX className="h-4 w-4 text-slate-400" />
              Audio Muted
            </>
          )}
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => {
            setMode('stock_in');
            setFoundProduct(null);
            setUnknownBarcode(null);
          }}
          className={`flex items-center gap-3 p-4 rounded-xl border text-left transition ${
            mode === 'stock_in'
              ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
              : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
          }`}
        >
          <ArrowUpCircle className="h-6 w-6 shrink-0" />
          <div>
            <div className="font-semibold text-sm">Stock-In (+Qty)</div>
            <div
              className={`text-xs ${mode === 'stock_in' ? 'text-teal-100' : 'text-slate-500'}`}
            >
              Receive incoming inventory
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('stock_out');
            setFoundProduct(null);
            setUnknownBarcode(null);
          }}
          className={`flex items-center gap-3 p-4 rounded-xl border text-left transition ${
            mode === 'stock_out'
              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
          }`}
        >
          <ArrowDownCircle className="h-6 w-6 shrink-0" />
          <div>
            <div className="font-semibold text-sm">Stock-Out (-Qty)</div>
            <div
              className={`text-xs ${mode === 'stock_out' ? 'text-slate-300' : 'text-slate-500'}`}
            >
              Dispatch or sell items
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode('lookup')}
          className={`flex items-center gap-3 p-4 rounded-xl border text-left transition ${
            mode === 'lookup'
              ? 'bg-teal-800 text-white border-teal-800 shadow-sm'
              : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
          }`}
        >
          <Search className="h-6 w-6 shrink-0" />
          <div>
            <div className="font-semibold text-sm">
              {isAdmin ? 'Lookup / Add Product' : 'Lookup Product'}
            </div>
            <div
              className={`text-xs ${mode === 'lookup' ? 'text-teal-100' : 'text-slate-500'}`}
            >
              {isAdmin ? 'Inspect or auto-fill new SKU' : 'Check stock & item details'}
            </div>
          </div>
        </button>
      </div>

      {/* Status Feedback Banner */}
      {banner && (
        <div
          className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : banner.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {banner.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
            ) : banner.type === 'error' ? (
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <Sparkles className="h-5 w-5 text-sky-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold text-sm">{banner.title}</p>
              <p className="text-xs opacity-90 mt-0.5">{banner.message}</p>
            </div>
          </div>

          {banner.type === 'error' && unknownBarcode && isAdmin && mode !== 'lookup' && (
            <button
              type="button"
              onClick={() => {
                setMode('lookup');
                void runLookupAndPrefill(unknownBarcode);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Lookup &amp; Add Barcode
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Handheld Wedge + Camera */}
        <div className="lg:col-span-7 space-y-6">
          {/* Keyboard Wedge Input Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Keyboard className="h-5 w-5 text-teal-600" />
                <h2 className="font-semibold text-slate-900 text-sm">
                  USB / Bluetooth Handheld Scanner &amp; Manual Entry
                </h2>
              </div>
              {mode !== 'lookup' && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepFocus}
                    onChange={(e) => setKeepFocus(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  Auto-focus
                </label>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleScanCode(manualCode);
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                ref={inputRef}
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Scan barcode here or type code & press Enter..."
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
              />
              <button
                type="submit"
                disabled={processing || !manualCode.trim()}
                className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0"
              >
                {processing && <Loader2 className="h-4 w-4 animate-spin" />}
                Submit Scan
              </button>
            </form>

            {mode !== 'lookup' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Quantity per Scan
                  </label>
                  <div className="flex items-center gap-2">
                    {[1, 5, 10].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuantity(preset)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border ${
                          quantity === preset
                            ? 'bg-teal-50 border-teal-500 text-teal-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {mode === 'stock_in' ? `+${preset}` : `-${preset}`}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 px-2.5 py-1.5 rounded-md border border-slate-300 text-sm font-semibold text-center"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Optional Audit Note
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. PO #1042 or shelf restock"
                    className="w-full px-3 py-1.5 rounded-md border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Camera Scanner Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-teal-600" />
                <h2 className="font-semibold text-slate-900 text-sm">
                  Live Camera Barcode Scanner
                </h2>
              </div>

              <div className="flex items-center gap-2">
                {cameras.length > 1 && (
                  <select
                    value={selectedCameraId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCameraId(nextId);
                      if (cameraActive) {
                        void startCamera(nextId);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white max-w-[180px]"
                  >
                    {cameras.map((cam) => (
                      <option key={cam.id} value={cam.id}>
                        {cam.label}
                      </option>
                    ))}
                  </select>
                )}

                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Start Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void stopCamera()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    <CameraOff className="h-3.5 w-3.5" />
                    Stop Camera
                  </button>
                )}
              </div>
            </div>

            {cameraError && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                {cameraError}
              </div>
            )}

            <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-800 min-h-[240px] flex items-center justify-center relative">
              <div id="qr-reader-region" className="w-full" />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 p-6 text-center">
                  <Camera className="h-10 w-10 mb-2 opacity-60" />
                  <p className="text-sm font-medium text-slate-200">Camera Standby</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    Click &ldquo;Start Camera&rdquo; to scan EAN-13, UPC, Code 128, or QR codes
                    using your laptop webcam or phone rear camera.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Lookup/Add Result + Session Feed */}
        <div className="lg:col-span-5 space-y-6">
          {/* Found Existing Product Card */}
          {mode === 'lookup' && foundProduct && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-start gap-3.5">
                {foundProduct.image_url ? (
                  <img
                    src={foundProduct.image_url}
                    alt={foundProduct.name}
                    className="h-16 w-16 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="h-7 w-7" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                      In Catalog
                    </span>
                    {foundUnit && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          foundUnit.status === 'stocked_out'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {foundUnit.status === 'stocked_out' && <Lock className="h-2.5 w-2.5" />}
                        {foundUnit.status === 'stocked_out'
                          ? 'Retired (Already Stocked Out)'
                          : 'Unit Ready (Single-Use)'}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-slate-900 text-base leading-snug">
                    {foundProduct.name}
                  </h3>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    SKU: {foundProduct.sku || '—'} ·{' '}
                    {foundUnit ? `Unit: ${foundUnit.unit_barcode}` : `Barcode: ${foundProduct.barcode}`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-3 border border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">Stock</div>
                  <div className="text-lg font-bold text-slate-900">
                    {foundProduct.stock_quantity}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">Price</div>
                  <div className="text-lg font-bold text-slate-900">
                    ${Number(foundProduct.price).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 uppercase font-semibold">Reorder</div>
                  <div className="text-lg font-bold text-slate-900">
                    {foundProduct.reorder_level}
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                {!foundUnit && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/stock/adjust', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          barcode: foundProduct.barcode,
                          change: 1,
                          type: 'stock_in',
                          note: 'Quick lookup +1',
                        }),
                      });
                      const payload = (await res.json()) as {
                        result?: AdjustStockResponse;
                        error?: string;
                      };
                      if (res.ok && payload.result) {
                        setFoundProduct({
                          ...foundProduct,
                          stock_quantity: payload.result.new_stock,
                        });
                        if (soundEnabled) playScanSuccessSound();
                      } else {
                        if (soundEnabled) playScanErrorSound();
                        setBanner({
                          type: 'error',
                          title: 'Cannot Increment Stock',
                          message: payload.error || 'Failed to add stock',
                        });
                      }
                    }}
                    className="flex-1 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    Quick +1 Stock
                  </button>
                )}
                <button
                  type="button"
                  disabled={foundUnit?.status === 'stocked_out'}
                  onClick={async () => {
                    const targetBarcode = foundUnit ? foundUnit.unit_barcode : foundProduct.barcode;
                    const res = await fetch('/api/stock/adjust', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        barcode: targetBarcode,
                        change: -1,
                        type: 'stock_out',
                        note: 'Quick lookup -1',
                      }),
                    });
                    const payload = (await res.json()) as {
                      result?: AdjustStockResponse;
                      error?: string;
                    };
                    if (res.ok && payload.result) {
                      setFoundProduct({
                        ...foundProduct,
                        stock_quantity: payload.result.new_stock,
                      });
                      if (foundUnit) {
                        setFoundUnit({
                          ...foundUnit,
                          status: 'stocked_out',
                          stocked_out_at: new Date().toISOString(),
                        });
                      }
                      if (soundEnabled) playScanSuccessSound();
                    } else {
                      if (soundEnabled) playScanErrorSound();
                      setBanner({
                        type: 'error',
                        title: 'Cannot Decrement Stock',
                        message: payload.error || 'Insufficient stock',
                      });
                    }
                  }}
                  className="flex-1 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  {foundUnit?.status === 'stocked_out' ? 'Barcode Retired' : 'Quick -1 Stock'}
                </button>
              </div>
            </div>
          )}

          {/* Unknown Barcode -> Auto-Fill Add Form (Admin) or Notice (Staff) */}
          {mode === 'lookup' && unknownBarcode && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                    New Barcode
                  </span>
                  <h3 className="font-bold text-slate-900 text-sm font-mono">
                    {unknownBarcode}
                  </h3>
                </div>
                {lookupLoading && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-teal-700 font-medium">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Querying public APIs...
                  </span>
                )}
              </div>

              {!isAdmin ? (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 space-y-2">
                  {lookupData?.found && (
                    <div className="font-semibold text-slate-900">
                      Match found: {lookupData.name} ({lookupData.category})
                    </div>
                  )}
                  <p>
                    This barcode is not yet registered in inventory. Ask an{' '}
                    <strong>Administrator</strong> to add this product and set its pricing.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleCreateProduct} className="space-y-3">
                  <div className="flex items-center gap-3">
                    {newImageUrl ? (
                      <img
                        src={newImageUrl}
                        alt="Product preview"
                        className="h-16 w-16 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                      />
                    ) : (
                      <div className="h-16 w-16 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="flex-1 space-y-1">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
                        {uploadingImage ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        {uploadingImage ? 'Uploading...' : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-slate-400">
                        Preview image is uploaded to Supabase Storage on save.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Product Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Organic Arabica Coffee 500g"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        SKU *
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          required
                          value={newSku}
                          onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setNewSku(generateInternalSku())}
                          className="p-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-600"
                          title="Regenerate SKU"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Category
                      </label>
                      <input
                        type="text"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Price ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Initial Qty
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Reorder At
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={newReorder}
                        onChange={(e) => setNewReorder(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingProduct || uploadingImage}
                    className="w-full py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    {savingProduct && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Product to Inventory
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Session Scan Feed */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 text-sm">Session Scan Log</h2>
              {sessionLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSessionLogs([])}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  Clear
                </button>
              )}
            </div>

            {sessionLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No scans recorded in this session yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {sessionLogs.map((item) => (
                  <li key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {item.title}
                      </p>
                      <p
                        className={`text-xs ${
                          item.status === 'error'
                            ? 'text-rose-600'
                            : item.status === 'success'
                              ? 'text-teal-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {item.detail}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block font-mono text-[11px] text-slate-500">
                        {item.barcode}
                      </span>
                      <span className="block text-[10px] text-slate-400">{item.time}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
