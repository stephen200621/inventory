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

export default function StockScanner({ isAdmin }: { isAdmin: boolean }) {
  const [mode, setMode] = useState<ScanMode>('stock_in');
  const [note, setNote] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [keepFocus, setKeepFocus] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [processing, setProcessing] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');

  const [foundProduct, setFoundProduct] = useState<Product | null>(null);
  const [foundUnit, setFoundUnit] = useState<InventoryUnit | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [lookupData, setLookupData] = useState<BarcodeLookupResult | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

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

  const [resultCard, setResultCard] = useState<{
    tone: 'emerald' | 'copper' | 'crimson';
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

  const isScanningLockedRef = useRef(false);
  const continuousCameraCodeRef = useRef('');
  const lastFrameSeenAtRef = useRef(0);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const processingRef = useRef(false);
  const cameraActiveRef = useRef(false);

  useEffect(() => {
    cameraActiveRef.current = cameraActive;
    if (cameraActive) {
      inputRef.current?.blur();
    }
  }, [cameraActive]);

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
          const msg = `Label ${barcode} was already stocked out on ${new Date(
            typedUnit.stocked_out_at || typedUnit.created_at
          ).toLocaleString()} and cannot be reused.`;
          setResultCard({
            tone: 'crimson',
            badge: 'ALREADY USED',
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
        } else if (typedUnit.status === 'generated') {
          if (soundEnabled) playScanSuccessSound();
          setResultCard({
            tone: 'copper',
            badge: 'GENERATED LABEL',
            title: parent.name,
            code: barcode,
            message: 'Printed label ready for first-time Stock-In scan.',
            newStock: parent.stock_quantity,
          });
          pushLog({
            code: barcode,
            title: parent.name,
            detail: 'Generated label (ready for Stock-In)',
            badge: 'INFO',
          });
        } else {
          if (soundEnabled) playScanSuccessSound();
          setResultCard({
            tone: 'emerald',
            badge: 'IN STOCK UNIT',
            title: parent.name,
            code: barcode,
            message: `Active single-use unit · ${formatInr(parent.price)}`,
            newStock: parent.stock_quantity,
          });
          pushLog({
            code: barcode,
            title: parent.name,
            detail: `In stock (Total stock: ${parent.stock_quantity})`,
            badge: 'INFO',
          });
        }
        return;
      }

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
            tone: 'copper',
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
            tone: 'copper',
            badge: 'NEW PRODUCT',
            title: 'Unregistered Barcode',
            code: barcode,
            message: data.message || 'Not found in public databases. Enter details manually.',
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
    async (rawCode: string, fromCamera = false) => {
      const code = rawCode.trim();
      if (!code || processingRef.current) return;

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
            const isDup =
              res.status === 409 ||
              payload.code === 'DUPLICATE_SCAN' ||
              payload.code === 'ALREADY_USED';
            const isUnknown = res.status === 404 || payload.code === 'UNKNOWN_LABEL';
            const errMsg = payload.error || 'Stock-In blocked';

            setResultCard({
              tone: 'crimson',
              badge: isDup
                ? 'DUPLICATE BLOCKED'
                : isUnknown
                  ? 'UNKNOWN LABEL'
                  : 'STOCK-IN BLOCKED',
              title:
                payload.code === 'ALREADY_USED'
                  ? 'Label Already Used'
                  : isDup
                    ? 'Duplicate Stock-In Blocked'
                    : isUnknown
                      ? 'Unrecognized Label'
                      : 'Stock-In Rejected',
              code,
              message: errMsg,
            });
            pushLog({
              code,
              title: isDup ? 'Duplicate Stock-In Blocked' : 'Stock-In Blocked',
              detail: errMsg,
              badge: isDup ? 'DUPLICATE BLOCKED' : 'ERROR',
            });
            return;
          }

          const result = payload.result;
          if (soundEnabled) playScanSuccessSound();
          setResultCard({
            tone: 'emerald',
            badge: 'STOCKED IN (+1)',
            title: result.product_name,
            code: result.unit_code,
            message: `Label activated in stock. Updated stock: ${result.new_stock} units.`,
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
          const isNotInStock = payload.code === 'NOT_IN_STOCK';
          const isUnknown = res.status === 404 || payload.code === 'UNKNOWN_LABEL';
          const errMsg = payload.error || 'Stock-Out blocked';

          setResultCard({
            tone: 'crimson',
            badge: isDup
              ? 'DUPLICATE BLOCKED'
              : isNotInStock
                ? 'NOT IN STOCK'
                : isUnknown
                  ? 'UNKNOWN LABEL'
                  : 'STOCK-OUT BLOCKED',
            title: isDup
              ? 'Duplicate Stock-Out Blocked'
              : isNotInStock
                ? 'Not Stocked In Yet'
                : isUnknown
                  ? 'Unregistered Label'
                  : 'Stock-Out Rejected',
            code,
            message: errMsg,
          });
          pushLog({
            code,
            title: isDup ? 'Duplicate Stock-Out Blocked' : 'Stock-Out Blocked',
            detail: errMsg,
            badge: isDup ? 'DUPLICATE BLOCKED' : 'ERROR',
          });
          return;
        }

        const result = payload.result;
        if (soundEnabled) playScanSuccessSound();
        setResultCard({
          tone: 'copper',
          badge: 'STOCKED OUT (-1)',
          title: result.product_name,
          code: result.unit_code,
          message: `Label permanently retired. Remaining stock: ${result.new_stock} units.`,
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

        if (fromCamera) {
          if (cooldownTimerRef.current) {
            clearTimeout(cooldownTimerRef.current);
          }
          cooldownTimerRef.current = setTimeout(() => {
            isScanningLockedRef.current = false;
          }, 2500);
        }

        if (keepFocus && !cameraActiveRef.current && mode !== 'lookup') {
          setTimeout(() => inputRef.current?.focus(), 60);
        }
      }
    },
    [keepFocus, mode, note, pushLog, runLookupAndPrefill, soundEnabled]
  );

  const handleScanRef = useRef(handleScanCode);
  useEffect(() => {
    handleScanRef.current = handleScanCode;
  }, [handleScanCode]);

  const stopCamera = useCallback(async () => {
    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
    isScanningLockedRef.current = false;
    continuousCameraCodeRef.current = '';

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
      inputRef.current?.blur();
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
            const code = decodedText.trim();
            if (!code) return;

            lastFrameSeenAtRef.current = Date.now();
            if (isScanningLockedRef.current) return;
            if (code === continuousCameraCodeRef.current) return;

            isScanningLockedRef.current = true;
            continuousCameraCodeRef.current = code;
            void handleScanRef.current(code, true);
          },
          () => {
            if (
              continuousCameraCodeRef.current &&
              Date.now() - lastFrameSeenAtRef.current > 900
            ) {
              continuousCameraCodeRef.current = '';
            }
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
    if (keepFocus && !cameraActive && mode !== 'lookup') {
      inputRef.current?.focus();
    }
  }, [keepFocus, cameraActive, mode]);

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
        return 'bg-[#E6F2EC] text-[#2F6B4F]';
      case 'STOCKED OUT':
        return 'bg-[#FCEFD9] text-[#B45309]';
      case 'DUPLICATE BLOCKED':
        return 'bg-[#FDE8E8] text-[#B91C1C]';
      case 'ERROR':
        return 'bg-[#FDE8E8] text-[#B91C1C]';
      default:
        return 'bg-[#F3EFE9] text-[#78716C]';
    }
  }

  const isDuplicateOrError = resultCard?.tone === 'crimson';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-[#D8CFC2]/70 pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
            1 Label = 1 Physical Unit · Single-Use Enforced
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-0.5">
            Unit Scanner Terminal
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-[#FFFDF9]/75 backdrop-blur-md border border-[#D8CFC2]/75 p-1 rounded-xl">
            <button suppressHydrationWarning
              type="button"
              onClick={() => {
                setMode('stock_in');
                setFoundProduct(null);
                setFoundUnit(null);
                setUnknownBarcode(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'stock_in'
                  ? 'bg-[#18181B] text-[#FAF8F5]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />
              Stock In
            </button>

            <button suppressHydrationWarning
              type="button"
              onClick={() => {
                setMode('stock_out');
                setFoundProduct(null);
                setFoundUnit(null);
                setUnknownBarcode(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'stock_out'
                  ? 'bg-[#18181B] text-[#FAF8F5]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              <ArrowDownCircle className="h-3.5 w-3.5" />
              Stock Out
            </button>

            <button suppressHydrationWarning
              type="button"
              onClick={() => setMode('lookup')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                mode === 'lookup'
                  ? 'bg-[#18181B] text-[#FAF8F5]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              {isAdmin ? 'Add Product' : 'Lookup'}
            </button>
          </div>

          <button suppressHydrationWarning
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full border border-[#D8CFC2]/80 bg-[#FFFDF9]/75 hover:border-[#18181B] text-xs font-semibold text-[#1C1917] transition"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-[#2F6B4F]" />
                Audio On
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5 text-[#78716C]" />
                Muted
              </>
            )}
          </button>
        </div>
      </div>

      {resultCard && resultCard.tone === 'crimson' && (
        <div className="rounded-2xl border border-[#B91C1C]/30 bg-[#FDE8E8] px-5 py-4 flex items-start gap-3.5 text-[#B91C1C] shadow-sm">
          <AlertOctagon className="h-6 w-6 text-[#B91C1C] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#B91C1C] text-white text-[10px] font-bold uppercase tracking-wider">
                {resultCard.badge}
              </span>
              {resultCard.code && (
                <span className="font-mono text-xs font-semibold text-[#B91C1C]">
                  {resultCard.code}
                </span>
              )}
            </div>
            <p className="font-bold text-sm text-[#1C1917] mt-1">{resultCard.title}</p>
            <p className="text-xs font-medium text-[#B91C1C] mt-0.5">{resultCard.message}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          {/* Optical Viewfinder inside Frosted Ivory Frame */}
          <div
            className={`bg-[#FFFDF9]/58 backdrop-blur-md text-[#1C1917] rounded-2xl border shadow-[0_8px_30px_rgba(28,25,23,0.05)] overflow-hidden transition-colors duration-300 ${
              isDuplicateOrError ? 'border-[#B91C1C]/70' : 'border-[#D8CFC2]/75'
            }`}
          >
            <div className="px-4 py-3 border-b border-[#D8CFC2]/70 flex flex-wrap items-center justify-between gap-2 bg-[#FAF7F2]/80">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isDuplicateOrError
                      ? 'bg-[#B91C1C] animate-ping'
                      : cameraActive
                        ? 'bg-[#2F6B4F] animate-pulse'
                        : 'bg-[#78716C]/50'
                  }`}
                />
                <span className="text-xs font-bold text-[#1C1917]">
                  Live Camera Scanner · 2.5s Cooldown Lock
                </span>
              </div>

              <div className="flex items-center gap-2">
                {cameras.length > 1 && (
                  <select suppressHydrationWarning
                    value={selectedCameraId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCameraId(nextId);
                      if (cameraActive) void startCamera(nextId);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#FFFDF9] border border-[#D8CFC2]/80 text-[11px] text-[#1C1917] max-w-[160px]"
                  >
                    {cameras.map((cam) => (
                      <option key={cam.id} value={cam.id}>
                        {cam.label}
                      </option>
                    ))}
                  </select>
                )}

                {!cameraActive ? (
                  <button suppressHydrationWarning
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-xs font-semibold transition"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Start Camera
                  </button>
                ) : (
                  <button suppressHydrationWarning
                    type="button"
                    onClick={() => void stopCamera()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#B91C1C] hover:bg-red-700 text-white text-xs font-semibold transition"
                  >
                    <CameraOff className="h-3.5 w-3.5" />
                    Stop Camera
                  </button>
                )}
              </div>
            </div>

            {cameraError && (
              <div className="bg-[#FDE8E8] border-b border-[#B91C1C]/25 px-4 py-2.5 text-xs text-[#B91C1C]">
                {cameraError}
              </div>
            )}

            <div className="min-h-[260px] flex items-center justify-center relative bg-[#1C1917] overflow-hidden">
              <div id="qr-reader-region" className="w-full" />

              {/* Viewfinder Corner Brackets (#2F6B4F Forest / #B91C1C Crimson on error) */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-4 z-10">
                <span
                  className={`absolute top-0 left-0 h-6 w-6 border-t-2 border-l-2 rounded-tl transition-colors ${
                    isDuplicateOrError ? 'border-[#EF4444] animate-pulse' : 'border-[#E6F2EC]'
                  }`}
                />
                <span
                  className={`absolute top-0 right-0 h-6 w-6 border-t-2 border-r-2 rounded-tr transition-colors ${
                    isDuplicateOrError ? 'border-[#EF4444] animate-pulse' : 'border-[#E6F2EC]'
                  }`}
                />
                <span
                  className={`absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 rounded-bl transition-colors ${
                    isDuplicateOrError ? 'border-[#EF4444] animate-pulse' : 'border-[#E6F2EC]'
                  }`}
                />
                <span
                  className={`absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 rounded-br transition-colors ${
                    isDuplicateOrError ? 'border-[#EF4444] animate-pulse' : 'border-[#E6F2EC]'
                  }`}
                />
              </div>

              {cameraActive && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-10 h-0.5 animate-laser-sweep z-10 ${
                    isDuplicateOrError
                      ? 'bg-[#EF4444] shadow-[0_0_16px_3px_#EF4444]'
                      : 'bg-[#4ADE80] shadow-[0_0_14px_2px_#4ADE80]'
                  }`}
                />
              )}

              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#F3EFE9]">
                  <div
                    className={`h-12 w-12 rounded-2xl border flex items-center justify-center mb-3 ${
                      isDuplicateOrError
                        ? 'border-[#B91C1C]/35 bg-[#FDE8E8] text-[#B91C1C] animate-pulse'
                        : 'border-[#D8CFC2] bg-[#FFFDF9] text-[#1C1917]'
                    }`}
                  >
                    <Camera className="h-5 w-5" />
                  </div>
                  <p className="text-xs font-bold text-[#1C1917]">Optical Viewfinder Standby</p>
                  <p className="text-xs text-[#78716C] mt-1.5 max-w-xs">
                    Each printed QR/Code 128 label represents 1 physical item. Auto-focus disables
                    while camera is active so your phone keyboard stays hidden.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[#78716C]" />
                <h2 className="font-bold text-xs text-[#1C1917]">
                  USB / Bluetooth Handheld Wedge &amp; Manual Input
                </h2>
              </div>

              {mode !== 'lookup' && (
                <label
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    cameraActive ? 'text-[#78716C]/50 cursor-not-allowed' : 'text-[#78716C] cursor-pointer'
                  }`}
                >
                  <input suppressHydrationWarning
                    type="checkbox"
                    checked={keepFocus && !cameraActive}
                    disabled={cameraActive}
                    onChange={(e) => setKeepFocus(e.target.checked)}
                    className="accent-[#18181B]"
                  />
                  {cameraActive ? 'Focus Paused (Camera On)' : 'Auto-Focus'}
                </label>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleScanCode(manualCode, false);
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input suppressHydrationWarning
                ref={inputRef}
                type="text"
                inputMode={cameraActive ? 'none' : 'text'}
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={
                  mode === 'stock_in'
                    ? 'Scan generated label code (status: generated) to Stock-In...'
                    : mode === 'stock_out'
                      ? 'Scan in-stock label code to Stock-Out...'
                      : 'Scan label code to inspect unit or auto-fill new product...'
                }
                className="flex-1 px-4 py-2.5 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 font-mono text-sm text-[#1C1917] placeholder:text-[#78716C]/70 focus:outline-none focus:border-[#18181B]"
              />
              <button suppressHydrationWarning
                type="submit"
                disabled={processing || !manualCode.trim()}
                className="px-6 py-2.5 rounded-full bg-[#18181B] hover:bg-[#27272A] disabled:opacity-40 text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 inline-flex items-center justify-center gap-2 shrink-0 transition"
              >
                {processing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Submit Scan
              </button>
            </form>

            {mode !== 'lookup' && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                  Optional Audit Note
                </label>
                <input suppressHydrationWarning
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Studio drop receiving or client dispatch"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-xs font-medium text-[#1C1917] placeholder:text-[#78716C]/70 focus:outline-none focus:border-[#18181B]"
                />
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          {resultCard && resultCard.tone !== 'crimson' && (
            <div
              className={`rounded-2xl border backdrop-blur-md p-5 space-y-2 shadow-[0_8px_30px_rgba(28,25,23,0.05)] ${
                resultCard.tone === 'emerald'
                  ? 'bg-[#E6F2EC]/95 border-[#2F6B4F]/25 text-[#1C1917]'
                  : 'bg-[#FCEFD9]/95 border-[#B45309]/25 text-[#1C1917]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    resultCard.tone === 'emerald'
                      ? 'bg-[#2F6B4F] text-[#FAF8F5]'
                      : 'bg-[#B45309] text-[#FAF8F5]'
                  }`}
                >
                  {resultCard.tone === 'emerald' ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  {resultCard.badge}
                </span>

                {typeof resultCard.newStock === 'number' && (
                  <span className="font-mono text-xs font-bold tabular-nums text-[#1C1917]">
                    Stock: {resultCard.newStock}
                  </span>
                )}
              </div>

              <h3 className="text-lg font-bold text-[#1C1917] leading-snug">
                {resultCard.title}
              </h3>
              {resultCard.code && (
                <p
                  className={`font-mono text-xs break-all ${
                    resultCard.tone === 'emerald' ? 'text-[#2F6B4F]' : 'text-[#B45309]'
                  }`}
                >
                  {resultCard.code}
                </p>
              )}
              <p className="text-xs font-medium text-[#78716C] leading-relaxed">
                {resultCard.message}
              </p>
            </div>
          )}

          {mode === 'lookup' && foundProduct && (
            <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-4">
              <div className="flex items-start gap-3.5">
                {foundProduct.image_url ? (
                  <img
                    src={foundProduct.image_url}
                    alt={foundProduct.name}
                    className="h-16 w-16 rounded-xl object-cover border border-[#D8CFC2]/75 shrink-0 bg-[#F3EFE9]"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-xl bg-[#F3EFE9] border border-[#D8CFC2]/75 flex items-center justify-center text-[#78716C]/50 shrink-0">
                    <Package className="h-6 w-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  {foundUnit && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold mb-1 ${
                        foundUnit.status === 'stocked_out'
                          ? 'bg-[#FDE8E8] text-[#B91C1C]'
                          : foundUnit.status === 'generated'
                            ? 'bg-[#FCEFD9] text-[#B45309]'
                            : 'bg-[#E6F2EC] text-[#2F6B4F]'
                      }`}
                    >
                      {foundUnit.status === 'stocked_out' && <Lock className="h-2.5 w-2.5" />}
                      {foundUnit.status === 'stocked_out'
                        ? 'Stocked Out (Used)'
                        : foundUnit.status === 'generated'
                          ? 'Generated (Ready for In)'
                          : 'In Stock Unit'}
                    </span>
                  )}
                  <h3 className="font-bold text-sm text-[#1C1917]">{foundProduct.name}</h3>
                  <p className="text-xs font-mono text-[#78716C] mt-0.5">
                    SKU: {foundProduct.sku || '—'} ·{' '}
                    {foundUnit ? foundUnit.unit_code : foundProduct.barcode}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-[#F3EFE9]/85 border border-[#D8CFC2]/75 rounded-xl p-3 text-center">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                    Stock
                  </div>
                  <div className="text-lg font-bold tabular-nums text-[#1C1917]">
                    {foundProduct.stock_quantity}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                    Price
                  </div>
                  <div className="text-lg font-bold tabular-nums text-[#1C1917]">
                    {formatInr(foundProduct.price)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                    Reorder
                  </div>
                  <div className="text-lg font-bold tabular-nums text-[#1C1917]">
                    {foundProduct.reorder_level}
                  </div>
                </div>
              </div>
            </div>
          )}

          {mode === 'lookup' && unknownBarcode && (
            <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#D8CFC2]/65 pb-3">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309] block">
                    Unregistered Barcode
                  </span>
                  <h3 className="font-mono font-bold text-sm text-[#1C1917]">{unknownBarcode}</h3>
                </div>
                {lookupLoading && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#78716C]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Lookup...
                  </span>
                )}
              </div>

              {!isAdmin ? (
                <div className="bg-[#F3EFE9] border border-[#D8CFC2]/75 rounded-xl p-4 text-xs text-[#78716C] space-y-1.5">
                  {lookupData?.found && (
                    <p className="font-semibold text-[#1C1917]">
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
                        className="h-14 w-14 rounded-xl object-cover border border-[#D8CFC2]/75 shrink-0"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-xl bg-[#F3EFE9] border border-[#D8CFC2]/75 flex items-center justify-center text-[#78716C]/50 shrink-0">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#D8CFC2]/80 bg-[#FFFDF9] hover:border-[#18181B] text-xs font-semibold text-[#1C1917] cursor-pointer">
                        {uploadingImage ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5 text-[#78716C]" />
                        )}
                        {uploadingImage ? 'Uploading...' : 'Upload Photo'}
                        <input suppressHydrationWarning
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleImageUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                      Product Name *
                    </label>
                    <input suppressHydrationWarning
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Linen Studio Overshirt"
                      className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm font-medium text-[#1C1917]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                        SKU *
                      </label>
                      <div className="flex gap-1">
                        <input suppressHydrationWarning
                          type="text"
                          required
                          value={newSku}
                          onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                          className="w-full px-2.5 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 font-mono text-xs text-[#1C1917]"
                        />
                        <button suppressHydrationWarning
                          type="button"
                          onClick={() => setNewSku(generateInternalSku())}
                          className="p-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9] hover:border-[#18181B] text-[#78716C]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                        Category
                      </label>
                      <input suppressHydrationWarning
                        type="text"
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm text-[#1C1917]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                      Description
                    </label>
                    <textarea suppressHydrationWarning
                      rows={2}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm text-[#1C1917]"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                        Price (₹)
                      </label>
                      <input suppressHydrationWarning
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm font-bold tabular-nums text-[#1C1917]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                        Initial Qty
                      </label>
                      <input suppressHydrationWarning
                        type="number"
                        min="0"
                        required
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm font-bold tabular-nums text-[#1C1917]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                        Reorder At
                      </label>
                      <input suppressHydrationWarning
                        type="number"
                        min="0"
                        required
                        value={newReorder}
                        onChange={(e) => setNewReorder(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/90 text-sm font-bold tabular-nums text-[#1C1917]"
                      />
                    </div>
                  </div>

                  <button suppressHydrationWarning
                    type="submit"
                    disabled={savingProduct || uploadingImage}
                    className="w-full py-2.5 rounded-full bg-[#18181B] hover:bg-[#27272A] disabled:opacity-40 text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] inline-flex items-center justify-center gap-2"
                  >
                    {savingProduct && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Product to Catalog
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#D8CFC2]/65 pb-3">
              <h2 className="font-bold text-sm text-[#1C1917]">Recent Scan Feed</h2>
              {sessionLogs.length > 0 && (
                <button suppressHydrationWarning
                  type="button"
                  onClick={() => setSessionLogs([])}
                  className="text-xs font-semibold text-[#78716C] hover:text-[#1C1917]"
                >
                  Clear
                </button>
              )}
            </div>

            {sessionLogs.length === 0 ? (
              <p className="text-xs text-[#78716C] py-8 text-center">No scans in this session yet</p>
            ) : (
              <ul className="divide-y divide-[#D8CFC2]/55 max-h-96 overflow-y-auto">
                {sessionLogs.map((item) => (
                  <li key={item.id} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${feedBadgeClasses(
                          item.badge
                        )}`}
                      >
                        {item.badge}
                      </span>
                      <span className="font-mono text-[10px] text-[#78716C]">{item.time}</span>
                    </div>
                    <p className="text-xs font-bold text-[#1C1917] truncate">{item.title}</p>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#78716C] truncate">{item.detail}</span>
                      <span className="font-mono text-[#B45309] shrink-0">{item.code}</span>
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
