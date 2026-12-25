'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Loader2, QrCode } from 'lucide-react';

interface WalletQrCodeProps {
  value: string;
  label?: string;
  size?: number;
  showDownload?: boolean;
  downloadName?: string;
}

export function WalletQrCode({
  value,
  label,
  size = 184,
  showDownload = false,
  downloadName = 'miza-usdt-wallet-qr.png',
}: WalletQrCodeProps) {
  const cleanValue = value.trim();
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    if (!cleanValue) {
      return;
    }

    QRCode.toDataURL(cleanValue, {
      width: Math.max(240, size * 2),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#17183F',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!active) return;
        setError(false);
        setDataUrl(url);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [cleanValue, size]);

  if (!cleanValue) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center text-slate-400 p-4"
        style={{ width: size, height: size }}
      >
        <QrCode className="h-8 w-8 opacity-50 mb-1.5" />
        <p className="text-[10px] font-bold leading-relaxed">
          أدخل عنوان المحفظة لتوليد الباركود تلقائياً
        </p>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div
        className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
        style={{ width: size, height: size }}
      >
        {!dataUrl && !error ? (
          <Loader2 className="h-6 w-6 animate-spin text-[#702BE8]" />
        ) : error ? (
          <p className="text-[10px] font-bold text-rose-600 text-center px-2">
            تعذر توليد رمز QR لهذا العنوان
          </p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={dataUrl}
            alt={label || 'باركود عنوان محفظة USDT'}
            className="h-full w-full object-contain rounded-xl"
          />
        )}
      </div>

      {label && (
        <span className="text-[10px] font-extrabold text-slate-500 text-center">{label}</span>
      )}

      {showDownload && dataUrl && (
        <a
          href={dataUrl}
          download={downloadName}
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-3 w-3" />
          <span>حفظ الباركود</span>
        </a>
      )}
    </div>
  );
}
