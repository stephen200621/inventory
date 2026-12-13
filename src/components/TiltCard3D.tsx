'use client';

import { useEffect, useRef } from 'react';

export default function TiltCard3D({
  children,
  className = '',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);
  const tiltDisabledRef = useRef(false);

  useEffect(() => {
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tiltDisabledRef.current = isTouch || reducedMotion;
  }, []);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (tiltDisabledRef.current) return;
    const card = cardRef.current;
    const sheen = sheenRef.current;
    if (!card) return;

    const rect = card.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    const rotateY = (px - 0.5) * 10; // ±5deg
    const rotateX = (0.5 - py) * 10; // ±5deg

    card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(
      2
    )}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-4px)`;

    if (sheen) {
      sheen.style.opacity = '1';
      sheen.style.background = `radial-gradient(280px circle at ${(e.clientX - rect.left).toFixed(
        0
      )}px ${(e.clientY - rect.top).toFixed(
        0
      )}px, rgba(255, 253, 249, 0.55), transparent 70%)`;
    }
  }

  function handleMouseLeave() {
    const card = cardRef.current;
    const sheen = sheenRef.current;
    if (card) {
      card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0px)';
    }
    if (sheen) {
      sheen.style.opacity = '0';
    }
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ transformStyle: 'preserve-3d', ...style }}
      className={`relative transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out will-change-transform hover:bg-[#FFFDF9]/78 ${className}`}
    >
      <div
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300"
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
