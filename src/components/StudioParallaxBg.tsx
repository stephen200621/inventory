'use client';

import { useEffect, useRef } from 'react';

export default function StudioParallaxBg() {
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
    const isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReducedMotion) return;

    const target = { x: 0, y: 0, rx: 0, ry: 0 };
    const current = { x: 0, y: 0, rx: 0, ry: 0 };
    let rafId: number | null = null;
    const startTime = performance.now();

    function handleMouseMove(e: MouseEvent) {
      if (isMobile) return;
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      target.x = -nx * 24;
      target.y = -ny * 16;
      target.ry = nx * 3; // ±1.5deg max
      target.rx = -ny * 3; // ±1.5deg max
    }

    function renderFrame(now: number) {
      if (document.hidden) {
        rafId = null;
        return;
      }

      const elapsed = (now - startTime) * 0.001;
      const driftX = Math.sin(elapsed * 0.22) * 8;
      const driftY = Math.cos(elapsed * 0.18) * 6;

      current.x += (target.x + driftX - current.x) * 0.045;
      current.y += (target.y + driftY - current.y) * 0.045;
      current.rx += (target.rx - current.rx) * 0.045;
      current.ry += (target.ry - current.ry) * 0.045;

      if (layer) {
        layer.style.transform = `perspective(1200px) translate3d(${current.x.toFixed(
          2
        )}px, ${current.y.toFixed(2)}px, 0) rotateX(${current.rx.toFixed(
          3
        )}deg) rotateY(${current.ry.toFixed(3)}deg) scale(1.1)`;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    }

    function startLoop() {
      if (rafId !== null || document.hidden) return;
      rafId = window.requestAnimationFrame(renderFrame);
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        startLoop();
      }
    }

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    startLoop();

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none print:hidden bg-[#F4F1EC]"
    >
      <div
        ref={layerRef}
        style={{ backgroundImage: "url('/bg-sand-studio.png')" }}
        className="w-full h-full bg-cover bg-center bg-no-repeat scale-110 will-change-transform"
      />
      <div className="absolute inset-0 bg-[#F4F1EC]/15" />
    </div>
  );
}
