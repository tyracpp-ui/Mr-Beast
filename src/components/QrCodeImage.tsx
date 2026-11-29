import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

interface QrCodeImageProps {
  value: string;
  size?: number;
  alt: string;
  className?: string;
}

export function QrCodeImage({ value, size = 200, alt, className = '' }: QrCodeImageProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);

    if (!value) {
      setDataUrl(null);
      return;
    }

    QRCode.toDataURL(value, {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setError('Unable to generate QR code');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (error) {
    return (
      <div
        className={`flex items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-500 p-4 ${className}`}
        style={{ width: size, height: size }}
      >
        {error}
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className={`rounded-md border border-slate-200 bg-slate-100 animate-pulse ${className}`}
        style={{ width: size, height: size }}
        aria-label="Generating QR code"
      />
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={alt}
      className={`rounded-md border border-slate-200 bg-white ${className}`}
    />
  );
}
