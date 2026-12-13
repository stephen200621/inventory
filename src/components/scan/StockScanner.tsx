'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { generateInternalSku } from '@/lib/barcode';
import { formatInr } from '@/lib/format';
import { playScanErrorSound, playScanSuccessSound } from '@/lib/sound';
import type {
  BarcodeLookupResult,
  InventoryUnit,
  Product,
  ScanUnitResult,
} from '@/types/database';
import {
  AlertOctagon,
  ArrowDownCircle,
  ArrowUpCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';

type ScanMode = 'stock_in' | 'stock_out' | 'lookup';
type FeedBadge = 'STOCKED IN' | 'STOCKED OUT' | 'DUPLICATE BLOCKED' | 'ERROR' | 'INFO';

interface SessionLogItem {
  id: string;
  time: string;
  code: string;
  title: string;
  detail: string;
  badge: FeedBadge;
}

export default function StockScanner({
  isAdmin,
  products: initialProducts,
}: {
  isAdmin: boolean;
  products: Product[];
}) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [mode, setMode] = useState<ScanMode>('stock_in');
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProducts[0]?.id || ''
  );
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
  const [foundUnit, setFoundUnit] = useState<InventoryUnit | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [lookupData, setLookupData] = useState<BarcodeLookupResult | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // New Product Form (Admin)
  const [newName, setNewName] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newCategory, setNewCategory] = useState('General');
  const [newDescription, setNewDescription] = useState('');
  const [newPrice, setNewPrice] = useState('0.00');
  const [newStock, setNewStock] = useState('0');
  const [newReorder, setNewReorder] = useState('5');
  const [newImageUrl, setNewImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // Instant tactile scan result card & live feed
  const [resultCard, setResultCard] = useState<{
    tone: 'emerald' | 'dark' | 'crimson' | 'amber';
    badge: string;
    title: string;
    code: string;
    message: string;
    newStock?: number;
  } | null>(null);
  const [sessionLogs, setSessionLogs] = useState<SessionLogItem[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerInstanceRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
  } | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const processingRef = useRef(false);

  const pushLog = useCallback((entry: Omit<SessionLogItem, 'id' | 'time'>) => {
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
      ...prev.slice(0, 29),
    ]);
  }, []);

  const runLookupAndPrefill = useCallback(
    async (barcode: string) => {
      setFoundProduct(null);
      setFoundUnit(null);
      setUnknownBarcode(null);
      setLookupData(null);

      const supabase = createClient();

      // 1. Check serialized inventory_units first
      const { data: unitRow } = await supabase
        .from('inventory_units')
        .select('*, product:products(*)')
        .eq('unit_code', barcode)
        .maybeSingle();

      if (unitRow && (unitRow as InventoryUnit).product) {
        const typedUnit = unitRow as InventoryUnit;
        const parent = typedUnit.product as Product;
        setFoundUnit(typedUnit);
        setFoundProduct(parent);

        if (typedUnit.status === 'stocked_out') {
          if (soundEnabled) playScanErrorSound();
          const msg = `Code ${barcode} was stocked out on ${new Date(
            typedUnit.stocked_out_at || typedUnit.stocked_in_at
          ).toLocaleString()} and cannot be reused.`;
          setResultCard({
            tone: 'crimson',
            badge: 'RETIRED UNIT',
            title: parent.name,
            code: barcode,
            message: msg,
            newStock: parent.stock_quantity,
          });
          pushLog({
            code: barcode,
            title: parent.name,
            detail: 'Already stocked out (retired)',
            badge: 'DUPLICATE BLOCKED',
          });
        } else {
          if (soundEnabled) playScanSuccessSound();
          setResultCard({
            tone: 'emerald',
            badge: 'IN STOCK UNIT',
            title: parent.name,
            code: barcode,
            message: `Active serialized unit · ${formatInr(parent.price)}`,
            newStock: parent.stock_quantity,
          });
          pushLog({
            code: barcode,
            title: parent.name,
            detail: `Active unit (Total stock: ${parent.stock_quantity})`,
            badge: 'INFO',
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
        setResultCard({
          tone: 'emerald',
          badge: 'CATALOG MATCH',
          title: existing.name,
          code: barcode,
          message: `SKU ${existing.sku || '—'} · ${formatInr(existing.price)}`,
          newStock: existing.stock_quantity,
        });
        pushLog({
          code: barcode,
          title: existing.name,
          detail: `Catalog SKU (${existing.stock_quantity} in stock)`,
          badge: 'INFO',
        });
        return;
      }

      // 3. Unknown barcode -> query public APIs for auto-fill
      setUnknownBarcode(barcode);
      setLookupLoading(true);
      setNewSku(generateInternalSku());
      setNewName('');
      setNewCategory('General');
      setNewDescription('');
      setNewPrice('0.00');
      setNewStock('0');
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
          setResultCard({
            tone: 'amber',
            badge: 'EXTERNAL MATCH',
            title: data.name || barcode,
            code: barcode,
            message: `Auto-filled from ${
              data.source === 'openfoodfacts' ? 'Open Food Facts' : 'UPCitemdb'
            }. Review and save below.`,
          });
          pushLog({
            code: barcode,
            title: data.name || barcode,
            detail: `Auto-filled from ${data.source}`,
            badge: 'INFO',
          });
        } else {
          if (soundEnabled) playScanErrorSound();
          setResultCard({
            tone: 'amber',
            badge: 'NEW PRODUCT',
            title: 'Unregistered Barcode',
            code: barcode,
            message: data.message || 'Not found in public databases. Enter product details manually.',
          });
          pushLog({
            code: barcode,
            title: 'Unknown Barcode',
            detail: 'Ready for manual entry',
            badge: 'INFO',
          });
        }
      } catch {
        if (soundEnabled) playScanErrorSound();
        setResultCard({
          tone: 'crimson',
          badge: 'LOOKUP ERROR',
          title: 'Lookup Unavailable',
          code: barcode,
          message: 'Could not reach barcode lookup API. Enter details manually.',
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

      // 2-second per-code cooldown prevents rapid duplicate camera scans
      const now = Date.now();
      if (lastScanRef.current.code === code && now - lastScanRef.current.at < 2000) {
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

        if (mode === 'stock_in') {
          const res = await fetch('/api/units/scan-in', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              unitCode: code,
              productId: selectedProductId || undefined,
              note: note.trim(),
            }),
          });

          const payload = (await res.json()) as {
            result?: ScanUnitResult;
            error?: string;
            code?: string;
          };

          if (!res.ok || !payload.result) {
            if (soundEnabled) playScanErrorSound();
            const isDup = res.status === 409 || payload.code === 'DUPLICATE_STOCK_IN';
            const errMsg = payload.error || 'Stock-In blocked';
            setResultCard({
              tone: 'crimson',
              badge: isDup ? 'DUPLICATE BLOCKED' : 'STOCK-IN ERROR',
              title: isDup ? 'Already Scanned Code' : 'Stock-In Rejected',
              code,
              message: errMsg,
            });
            pushLog({
              code,
              title: isDup ? 'Duplicate Stock-In Blocked' : 'Stock-In Failed',
              detail: errMsg,
              badge: isDup ? 'DUPLICATE BLOCKED' : 'ERROR',
            });
            return;
          }

          const result = payload.result;
          if (soundEnabled) playScanSuccessSound();
          setProducts((prev) =>
            prev.map((p) =>
              p.id === result.product_id ? { ...p, stock_quantity: result.new_stock } : p
            )
          );
          setResultCard({
            tone: 'emerald',
            badge: 'STOCKED IN (+1)',
            title: result.product_name,
            code: result.unit_code,
            message: `Registered single-use unit. New stock: ${result.new_stock} units.`,
            newStock: result.new_stock,
          });
          pushLog({
            code: result.unit_code,
            title: result.product_name,
            detail: `+1 unit → Stock: ${result.new_stock}`,
            badge: 'STOCKED IN',
          });
          return;
        }

        // mode === 'stock_out'
        const res = await fetch('/api/units/scan-out', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            unitCode: code,
            note: note.trim(),
          }),
        });

        const payload = (await res.json()) as {
          result?: ScanUnitResult;
          error?: string;
          code?: string;
        };

        if (!res.ok || !payload.result) {
          if (soundEnabled) playScanErrorSound();
          const isDup = res.status === 409 || payload.code === 'DUPLICATE_STOCK_OUT';
          const errMsg = payload.error || 'Stock-Out blocked';
          setResultCard({
            tone: 'crimson',
            badge: isDup ? 'DUPLICATE BLOCKED' : 'STOCK-OUT ERROR',
            title: isDup
              ? 'Already Stocked Out'
              : res.status === 404
                ? 'Unregistered Code'
                : 'Stock-Out Rejected',
            code,
            message: errMsg,
          });
          pushLog({
            code,
            title: isDup ? 'Duplicate Stock-Out Blocked' : 'Stock-Out Failed',
            detail: errMsg,
            badge: isDup ? 'DUPLICATE BLOCKED' : 'ERROR',
          });
          return;
        }

        const result = payload.result;
        if (soundEnabled) playScanSuccessSound();
        setProducts((prev) =>
          prev.map((p) =>
            p.id === result.product_id ? { ...p, stock_quantity: result.new_stock } : p
          )
        );
        setResultCard({
          tone: 'dark',
          badge: 'STOCKED OUT (-1)',
          title: result.product_name,
          code: result.unit_code,
          message: `Unit retired permanently. Remaining stock: ${result.new_stock} units.`,
          newStock: result.new_stock,
        });
        pushLog({
          code: result.unit_code,
          title: result.product_name,
          detail: `-1 unit → Stock: ${result.new_stock}`,
          badge: 'STOCKED OUT',
        });
      } finally {
        processingRef.current = false;
        setProcessing(false);
        setManualCode('');
        if (keepFocus && mode !== 'lookup') {
          setTimeout(() => inputRef.current?.focus(), 60);
        }
      }
    },
    [keepFocus, mode, note, pushLog, runLookupAndPrefill, selectedProductId, soundEnabled]
  );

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
          setCameraError('No camera device detected on this device.');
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
            qrbox: { width: 240, height: 180 },
          },
          (decodedText) => {
            void handleScanRef.current(decodedText);
          },
          () => {
            // ignore frame decode misses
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
      const res = await fetch('/api/admin/upload', { method: 'POST', body: formData });
      const data = (await res.json()) as { publicUrl?: string; error?: string };
      if (!res.ok || !data.publicUrl) {
        setResultCard({
          tone: 'crimson',
          badge: 'UPLOAD FAILED',
          title: 'Image Upload Error',
          code: unknownBarcode || '',
          message: data.error || 'Could not upload image.',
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
        setResultCard({
          tone: 'crimson',
          badge: 'SAVE FAILED',
          title: 'Could Not Save Product',
          code: unknownBarcode,
          message: data.error || 'Failed to create product.',
        });
        return;
      }

      if (soundEnabled) playScanSuccessSound();
      setProducts((prev) => [data.product!, ...prev]);
      setSelectedProductId(data.product.id);
      setFoundProduct(data.product);
      setUnknownBarcode(null);
      setResultCard({
        tone: 'emerald',
        badge: 'PRODUCT CREATED',
        title: data.product.name,
        code: data.product.barcode,
        message: `Saved to catalog · ${formatInr(data.product.price)}`,
        newStock: data.product.stock_quantity,
      });
      pushLog({
        code: data.product.barcode,
        title: data.product.name,
        detail: `Added to catalog (Stock: ${data.product.stock_quantity})`,
        badge: 'INFO',
      });
    } finally {
      setSavingProduct(false);
    }
  }

  function feedBadgeClasses(badge: FeedBadge): string {
    switch (badge) {
      case 'STOCKED IN':
        return 'bg-emerald-500 text-white';
      case 'STOCKED OUT':
        return 'bg-[#0A0A0A] text-white';
      case 'DUPLICATE BLOCKED':
        return 'bg-[#EF4444] text-white';
      case 'ERROR':
        return 'bg-rose-100 text-rose-800 border border-rose-300';
      default:
        return 'bg-[#F6F6F6] text-[#0A0A0A] border border-[#E5E5E5]';
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header + Segmented Pill Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">
            STRICT SINGLE-USE SERIALIZATION
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            UNIT SCANNER TERMINAL
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Bold Segmented Pill Switcher */}
          <div className="inline-flex bg-white border border-[#E5E5E5] p-1 rounded-md">
            <button
              type="button"
              onClick={() => {
                setMode('stock_in');
                setFoundProduct(null);
                setFoundUnit(null);
                setUnknownBarcode(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-sm text-xs font-extrabold uppercase tracking-[0.08em] transition ${
                mode === 'stock_in'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />
              STOCK IN
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('stock_out');
                setFoundProduct(null);
                setFoundUnit(null);
                setUnknownBarcode(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-sm text-xs font-extrabold uppercase tracking-[0.08em] transition ${
                mode === 'stock_out'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              <ArrowDownCircle className="h-3.5 w-3.5" />
              STOCK OUT
            </button>

            <button
              type="button"
              onClick={() => setMode('lookup')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-sm text-xs font-extrabold uppercase tracking-[0.08em] transition ${
                mode === 'lookup'
                  ? 'bg-[#0A0A0A] text-white'
                  : 'text-neutral-500 hover:text-[#0A0A0A]'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              {isAdmin ? 'ADD PRODUCT' : 'LOOKUP'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-md border border-[#E5E5E5] bg-white hover:border-[#0A0A0A] text-xs font-bold uppercase tracking-wider transition"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                AUDIO ON
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5 text-neutral-400" />
                MUTED
              </>
            )}
          </button>
        </div>
      </div>

      {/* Sharp Split Layout: Left = Dark Camera Frame + Wedge Input, Right = Tactile Result + Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-5">
          {/* Dark-Framed Camera Viewfinder */}
          <div className="bg-[#0A0A0A] text-white rounded-md border border-[#0A0A0A] overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-extrabold uppercase tracking-[0.1em]">
                  OPTICAL VIEWFINDER · 2S DEBOUNCE LOCK
                </span>
              </div>

              <div className="flex items-center gap-2">
                {cameras.length > 1 && (
                  <select
                    value={selectedCameraId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCameraId(nextId);
                      if (cameraActive) void startCamera(nextId);
                    }}
                    className="px-2.5 py-1 rounded-sm bg-neutral-900 border border-neutral-700 text-[11px] text-white max-w-[160px]"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-white text-[#0A0A0A] hover:bg-neutral-200 text-[11px] font-extrabold uppercase tracking-wider"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    START CAMERA
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void stopCamera()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#EF4444] text-white hover:bg-red-600 text-[11px] font-extrabold uppercase tracking-wider"
                  >
                    <CameraOff className="h-3.5 w-3.5" />
                    STOP CAMERA
                  </button>
                )}
              </div>
            </div>

            {cameraError && (
              <div className="bg-[#EF4444]/15 border-b border-[#EF4444]/40 px-4 py-2.5 text-xs text-red-200">
                {cameraError}
              </div>
            )}

            <div className="min-h-[260px] flex items-center justify-center relative bg-black">
              <div id="qr-reader-region" className="w-full" />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                  <div className="h-12 w-12 rounded-sm border border-neutral-700 flex items-center justify-center mb-3 text-neutral-400">
                    <Camera className="h-6 w-6" />
                  </div>
                  <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-white">
                    CAMERA STANDBY
                  </p>
                  <p className="text-xs text-neutral-400 mt-1 max-w-xs">
                    Activate webcam or rear phone camera to scan single-use QR tags and Code 128
                    barcodes.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Handheld Wedge & Product Selector Card */}
          <div className="bg-white rounded-md border border-[#E5E5E5] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[#0A0A0A]" />
                <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
                  USB / BLUETOOTH HANDHELD WEDGE &amp; MANUAL INPUT
                </h2>
              </div>
              {mode !== 'lookup' && (
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepFocus}
                    onChange={(e) => setKeepFocus(e.target.checked)}
                    className="accent-[#0A0A0A]"
                  />
                  Auto-Focus
                </label>
              )}
            </div>

            {mode === 'stock_in' && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1.5">
                  Target Product for Stock-In (Optional if scanning SKU-XXXXXX)
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                >
                  <option value="">Auto-detect from SKU prefix (SKU::ID or SKU-XXXXXX)</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku || p.barcode}) — {p.stock_quantity} IN STOCK
                    </option>
                  ))}
                </select>
              </div>
            )}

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
                placeholder={
                  mode === 'stock_in'
                    ? 'Scan unique unit QR/barcode to Stock-In (+1)...'
                    : mode === 'stock_out'
                      ? 'Scan registered unit QR/barcode to Stock-Out (-1)...'
                      : 'Scan barcode to inspect unit or auto-fill new product...'
                }
                className="flex-1 px-4 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] font-mono text-sm focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
              />
              <button
                type="submit"
                disabled={processing || !manualCode.trim()}
                className="px-5 py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-extrabold uppercase tracking-[0.1em] inline-flex items-center justify-center gap-2 shrink-0"
              >
                {processing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                SUBMIT SCAN
              </button>
            </form>

            {mode !== 'lookup' && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Optional Audit Note
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Drop #04 receiving or order dispatch"
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-xs font-medium focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Instant Tactile Scan Result + Add Product + Recent Scan Feed */}
        <div className="lg:col-span-5 space-y-5">
          {/* Instant Tactile Scan Result Card */}
          {resultCard && (
            <div
              className={`rounded-md border p-5 space-y-2 ${
                resultCard.tone === 'emerald'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                  : resultCard.tone === 'crimson'
                    ? 'bg-red-50 border-[#EF4444] text-red-950'
                    : resultCard.tone === 'amber'
                      ? 'bg-amber-50 border-amber-400 text-amber-950'
                      : 'bg-[#0A0A0A] border-[#0A0A0A] text-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-[0.12em] ${
                    resultCard.tone === 'emerald'
                      ? 'bg-emerald-600 text-white'
                      : resultCard.tone === 'crimson'
                        ? 'bg-[#EF4444] text-white'
                        : resultCard.tone === 'amber'
                          ? 'bg-amber-500 text-black'
                          : 'bg-white text-[#0A0A0A]'
                  }`}
                >
                  {resultCard.tone === 'crimson' ? (
                    <AlertOctagon className="h-3 w-3" />
                  ) : resultCard.tone === 'emerald' ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  {resultCard.badge}
                </span>

                {typeof resultCard.newStock === 'number' && (
                  <span className="font-mono text-xs font-extrabold tabular-nums">
                    STOCK: {resultCard.newStock}
                  </span>
                )}
              </div>

              <h3 className="text-lg font-extrabold uppercase tracking-tight leading-snug">
                {resultCard.title}
              </h3>
              {resultCard.code && (
                <p className="font-mono text-xs opacity-80 break-all">{resultCard.code}</p>
              )}
              <p className="text-xs font-medium leading-relaxed">{resultCard.message}</p>
            </div>
          )}

          {/* Lookup Existing Product Card */}
          {mode === 'lookup' && foundProduct && (
            <div className="bg-white rounded-md border border-[#E5E5E5] p-5 space-y-4">
              <div className="flex items-start gap-3.5">
                {foundProduct.image_url ? (
                  <img
                    src={foundProduct.image_url}
                    alt={foundProduct.name}
                    className="h-16 w-16 rounded-sm object-cover border border-[#E5E5E5] shrink-0 bg-[#F6F6F6]"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] flex items-center justify-center text-neutral-400 shrink-0">
                    <Package className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  {foundUnit && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider mb-1 ${
                        foundUnit.status === 'stocked_out'
                          ? 'bg-[#EF4444] text-white'
                          : 'bg-emerald-500 text-white'
                      }`}
                    >
                      {foundUnit.status === 'stocked_out' && <Lock className="h-2.5 w-2.5" />}
                      {foundUnit.status === 'stocked_out' ? 'STOCKED OUT (RETIRED)' : 'IN STOCK UNIT'}
                    </span>
                  )}
                  <h3 className="font-extrabold uppercase tracking-tight text-sm text-[#0A0A0A]">
                    {foundProduct.name}
                  </h3>
                  <p className="text-xs font-mono text-neutral-500 mt-0.5">
                    SKU: {foundProduct.sku || '—'} ·{' '}
                    {foundUnit ? foundUnit.unit_code : foundProduct.barcode}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#F6F6F6] border border-[#E5E5E5] rounded-sm p-3 text-center">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    Stock
                  </div>
                  <div className="text-lg font-extrabold tabular-nums">
                    {foundProduct.stock_quantity}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    Price
                  </div>
                  <div className="text-lg font-extrabold tabular-nums">
                    {formatInr(foundProduct.price)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    Reorder
                  </div>
                  <div className="text-lg font-extrabold tabular-nums">
                    {foundProduct.reorder_level}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Unknown Barcode -> Add Product Auto-Fill Form (Admin) */}
          {mode === 'lookup' && unknownBarcode && (
            <div className="bg-white rounded-md border border-[#E5E5E5] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 block">
                    UNREGISTERED BARCODE
                  </span>
                  <h3 className="font-mono font-bold text-sm text-[#0A0A0A]">{unknownBarcode}</h3>
                </div>
                {lookupLoading && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Lookup...
                  </span>
                )}
              </div>

              {!isAdmin ? (
                <div className="bg-[#F6F6F6] border border-[#E5E5E5] rounded-sm p-4 text-xs text-neutral-600 space-y-1.5">
                  {lookupData?.found && (
                    <p className="font-bold text-[#0A0A0A]">
                      External Match: {lookupData.name} ({lookupData.category})
                    </p>
                  )}
                  <p>
                    Only Administrators can create new SKUs in the catalog. Ask an Admin to add this
                    product.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleCreateProduct} className="space-y-3">
                  <div className="flex items-center gap-3">
                    {newImageUrl ? (
                      <img
                        src={newImageUrl}
                        alt="Preview"
                        className="h-14 w-14 rounded-sm object-cover border border-[#E5E5E5] shrink-0"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-sm bg-[#F6F6F6] border border-[#E5E5E5] flex items-center justify-center text-neutral-400 shrink-0">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#E5E5E5] bg-[#F6F6F6] hover:border-[#0A0A0A] text-xs font-bold uppercase tracking-wider cursor-pointer">
                        {uploadingImage ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        {uploadingImage ? 'UPLOADING...' : 'UPLOAD PHOTO'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                      Product Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="OVERSIZED HEAVYWEIGHT TEE"
                      className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                        SKU *
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          required
                          value={newSku}
                          onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                          className="w-full px-2.5 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setNewSku(generateInternalSku())}
                          className="p-2 rounded-md border border-[#E5E5E5] hover:border-[#0A0A0A]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                        Category
                      </label>
                      <input
                        type="text"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                        Price (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                        Initial Qty
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                        Reorder At
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={newReorder}
                        onChange={(e) => setNewReorder(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold tabular-nums"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingProduct || uploadingImage}
                    className="w-full py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-extrabold uppercase tracking-[0.1em] inline-flex items-center justify-center gap-2"
                  >
                    {savingProduct && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    SAVE PRODUCT TO CATALOG
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Live Recent Scan Feed */}
          <div className="bg-white rounded-md border border-[#E5E5E5] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-3">
              <h2 className="font-extrabold uppercase tracking-wider text-xs text-[#0A0A0A]">
                RECENT SCAN FEED
              </h2>
              {sessionLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSessionLogs([])}
                  className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 hover:text-[#0A0A0A]"
                >
                  Clear
                </button>
              )}
            </div>

            {sessionLogs.length === 0 ? (
              <p className="text-xs text-neutral-400 py-8 text-center uppercase tracking-wider font-semibold">
                NO SCANS IN THIS SESSION YET
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E5E5] max-h-96 overflow-y-auto">
                {sessionLogs.map((item) => (
                  <li key={item.id} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider ${feedBadgeClasses(
                          item.badge
                        )}`}
                      >
                        {item.badge}
                      </span>
                      <span className="font-mono text-[10px] text-neutral-400">{item.time}</span>
                    </div>
                    <p className="text-xs font-extrabold uppercase tracking-tight text-[#0A0A0A] truncate">
                      {item.title}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-neutral-600 truncate">{item.detail}</span>
                      <span className="font-mono text-neutral-500 shrink-0">{item.code}</span>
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
