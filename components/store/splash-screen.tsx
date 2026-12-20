'use client';

import React, { useEffect, useState } from 'react';
import { ZarnixLogo } from '@/components/brand/zarnix-logo';

export function SplashScreen() {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 450);
    const hideTimer = window.setTimeout(() => setVisible(false), 780);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[80] flex flex-col items-center justify-center bg-gradient-to-br from-[#F7F3FD] via-[#ECE6FB] to-[#DCEBFF] transition-opacity duration-300 pointer-events-none ${
        fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="animate-z-float">
        <ZarnixLogo size="lg" showTagline />
      </div>
    </div>
  );
}
