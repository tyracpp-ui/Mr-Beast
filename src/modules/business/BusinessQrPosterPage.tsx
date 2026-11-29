import { jsPDF } from 'jspdf';
import { Check, Copy, Download, ExternalLink, FileText, Monitor, Printer } from 'lucide-react';
import QRCode from 'qrcode';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { QrCodeImage, StatusSurface } from '../../components';
import { formatCategoryLabel } from '../../lib/categories';
import type { BusinessDiscoveryItem } from '../../services';

interface BusinessQrPosterPageProps {
  business: BusinessDiscoveryItem | null;
}

export function BusinessQrPosterPage({ business }: BusinessQrPosterPageProps) {
  const [copied, setCopied] = useState(false);
  const [copiedLive, setCopiedLive] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  if (!business) {
    return (
      <StatusSurface
        tone="warning"
        title="Set up your business profile first"
        description="Save your business name and URL slug to generate your permanent Shop QR code and printable poster."
        action={
          <Link
            to="/business/setup"
            className="sq-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            Go to Setup
          </Link>
        }
      />
    );
  }

  const slugOrIdPath = business.slug
    ? `/shop/${encodeURIComponent(business.slug)}?source=shop_qr`
    : `/business-profile/${encodeURIComponent(business.id)}?source=shop_qr`;

  const liveDisplayPath = business.slug
    ? `/live/${encodeURIComponent(business.slug)}`
    : `/live/id/${encodeURIComponent(business.id)}`;

  const permanentShopUrl = `${window.location.origin}${slugOrIdPath}`;
  const liveDisplayUrl = `${window.location.origin}${liveDisplayPath}`;
  const isPublicDisplayEnabled = business.public_display_enabled !== false;
  const categoryLabel = formatCategoryLabel(business.category);
  const safeFileBase = (business.slug || business.name || 'smartq-shop')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(permanentShopUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setDownloadError('Unable to copy automatically. Copy the URL shown below manually.');
    }
  };

  const handleCopyLiveUrl = async () => {
    try {
      await navigator.clipboard.writeText(liveDisplayUrl);
      setCopiedLive(true);
      window.setTimeout(() => setCopiedLive(false), 2000);
    } catch {
      setDownloadError('Unable to copy automatically. Copy the live display URL manually.');
    }
  };

  const handleDownloadLiveQrPng = async () => {
    setDownloadError(null);
    setIsExporting(true);
    try {
      const dataUrl = await QRCode.toDataURL(liveDisplayUrl, {
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${safeFileBase}-live-display-qr.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setDownloadError('Failed to generate Live Display QR PNG.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    setDownloadError(null);
    setIsExporting(true);
    try {
      const dataUrl = await QRCode.toDataURL(permanentShopUrl, {
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${safeFileBase}-smartq-qr.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setDownloadError('Failed to generate PNG download.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPosterPdf = async () => {
    setDownloadError(null);
    setIsExporting(true);
    try {
      const qrDataUrl = await QRCode.toDataURL(permanentShopUrl, {
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const centerX = pageWidth / 2;

      // Crisp A4 outer border frame (Champagne Gold)
      pdf.setDrawColor(201, 155, 82);
      pdf.setLineWidth(0.7);
      pdf.roundedRect(14, 14, pageWidth - 28, 269, 4, 4);

      // Deep Emerald brand header band
      pdf.setFillColor(16, 46, 42);
      pdf.rect(14, 14, pageWidth - 28, 24, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(15);
      pdf.setTextColor(245, 241, 232);
      pdf.text('SmartQ 2.0  ·  Digital Queue Check-In', centerX, 29, { align: 'center' });

      // Shop Name
      pdf.setFontSize(26);
      pdf.setTextColor(32, 42, 50);
      const wrappedName = pdf.splitTextToSize(business.name, pageWidth - 48);
      pdf.text(wrappedName, centerX, 56, { align: 'center' });

      // Category & Locality
      const subtitleY = 56 + wrappedName.length * 10 + 3;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(12);
      pdf.setTextColor(105, 120, 113);
      const subtitle = [categoryLabel, business.locality, business.city]
        .filter(Boolean)
        .join(' · ');
      pdf.text(subtitle, centerX, subtitleY, { align: 'center' });

      // Headline callout
      const calloutY = subtitleY + 18;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(20);
      pdf.setTextColor(16, 46, 42);
      pdf.text('Scan to Skip the Queue', centerX, calloutY, { align: 'center' });

      // Framed QR code
      const qrSize = 104;
      const qrY = calloutY + 11;
      pdf.setDrawColor(201, 155, 82);
      pdf.setLineWidth(0.5);
      pdf.roundedRect(centerX - qrSize / 2 - 5, qrY - 5, qrSize + 10, qrSize + 10, 4, 4);
      pdf.addImage(qrDataUrl, 'PNG', centerX - qrSize / 2, qrY, qrSize, qrSize);

      // Steps
      const stepsY = qrY + qrSize + 20;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(32, 42, 50);
      pdf.text(
        '1. Scan QR with phone camera   ·   2. Pick a service   ·   3. Track your live turn',
        centerX,
        stepsY,
        { align: 'center' }
      );

      // URL & Branding Footer
      pdf.setDrawColor(228, 229, 221);
      pdf.setLineWidth(0.3);
      pdf.line(24, 256, pageWidth - 24, 256);

      pdf.setFont('courier', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(105, 120, 113);
      pdf.text(permanentShopUrl, centerX, 265, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text('Powered by SmartQ 2.0 — Real-Time Digital Queue Management', centerX, 274, {
        align: 'center',
      });

      pdf.save(`${safeFileBase}-smartq-poster.pdf`);
    } catch {
      setDownloadError('Failed to generate printable PDF poster.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {downloadError ? (
        <StatusSurface tone="error" title="Export error" description={downloadError} />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Controls & Permanent URL */}
        <section className="lg:col-span-6 sq-glass-card p-5 sm:p-6 space-y-5 print:hidden">
          <div>
            <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
              Permanent Shop QR &amp; Poster
            </h2>
            <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] mt-1 leading-relaxed">
              Display this QR at your entrance or reception desk so walk-in customers can scan and
              join your live digital queue immediately.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--sq-text)]">Permanent Check-In URL</p>
            <div className="sq-sage-panel rounded-xl border px-3.5 py-3 font-mono text-xs text-[var(--sq-text-strong)] break-all">
              {permanentShopUrl}
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[var(--sq-success)]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              <Link
                to={slugOrIdPath}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <ExternalLink className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Open Public Shop Page</span>
              </Link>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[var(--sq-border-subtle)]">
            <p className="text-xs font-semibold text-[var(--sq-text)]">
              Downloads &amp; A4 Printing
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleDownloadPosterPdf()}
                className="sq-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50 sm:col-span-2 cursor-pointer"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Download A4 Poster (PDF)</span>
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleDownloadPng()}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Download QR (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Printer className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Print A4 Poster</span>
              </button>
            </div>
          </div>
        </section>

        {/* Clean A4 Print-Ready Shop QR Poster Preview */}
        <section className="lg:col-span-6 rounded-2xl border-2 border-[var(--sq-gold-border)] bg-[var(--sq-surface)] overflow-hidden shadow-md print:border print:border-slate-300 print:shadow-none print:rounded-lg print:max-w-[180mm] print:mx-auto print:bg-white">
          <div className="sq-hero-emerald px-6 py-4 text-center">
            <p className="text-xs font-bold tracking-wider text-[var(--sq-cta-text)]">
              SmartQ 2.0 · Digital Queue Check-In
            </p>
          </div>

          <div className="p-6 sm:p-8 text-center space-y-5">
            <div className="space-y-1">
              <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--sq-text-strong)]">
                {business.name}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--sq-text-muted)]">
                {[categoryLabel, business.locality, business.city].filter(Boolean).join(' · ')}
              </p>
            </div>

            <p className="text-lg sm:text-xl font-bold text-[var(--sq-accent)]">
              Scan to Skip the Queue
            </p>

            <div className="flex justify-center">
              <div className="rounded-2xl border-2 border-[var(--sq-gold-border)] bg-white p-4 shadow-xs print:shadow-none">
                <QrCodeImage
                  value={permanentShopUrl}
                  size={224}
                  alt={`Permanent Shop QR code for ${business.name}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-xs text-[var(--sq-text)]">
              <div className="sq-sage-panel rounded-xl border p-2.5 print:bg-slate-50">
                <p className="font-bold text-[var(--sq-accent)]">1. Scan QR</p>
                <p className="text-[11px] text-[var(--sq-text-muted)] mt-0.5">Open camera</p>
              </div>
              <div className="sq-sage-panel rounded-xl border p-2.5 print:bg-slate-50">
                <p className="font-bold text-[var(--sq-accent)]">2. Book Token</p>
                <p className="text-[11px] text-[var(--sq-text-muted)] mt-0.5">Pick a service</p>
              </div>
              <div className="sq-sage-panel rounded-xl border p-2.5 print:bg-slate-50">
                <p className="font-bold text-[var(--sq-accent)]">3. Skip Wait</p>
                <p className="text-[11px] text-[var(--sq-text-muted)] mt-0.5">Track live turn</p>
              </div>
            </div>

            <p className="text-[11px] font-mono text-[var(--sq-text-subtle)] break-all pt-3 border-t border-[var(--sq-border-subtle)]">
              {permanentShopUrl}
            </p>
          </div>
        </section>
      </div>

      {/* Phase 15: Shareable Public Live Now Serving Display Link & QR */}
      <section className="sq-glass-card p-5 sm:p-6 space-y-5 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
                Public Live Now Serving Display Link &amp; QR
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[var(--sq-text-muted)] max-w-2xl leading-relaxed">
              Open this privacy-safe display on a TV, reception tablet, or share its link/QR so
              visitors can watch Now Serving and counter status in real time without logging in.
            </p>
          </div>
          <span
            className={`text-xs font-bold ${
              isPublicDisplayEnabled
                ? 'text-[var(--sq-success-text)]'
                : 'text-[var(--sq-warn-text)]'
            }`}
          >
            {isPublicDisplayEnabled ? 'Public Display Enabled' : 'Public Display Disabled'}
          </span>
        </div>

        {!isPublicDisplayEnabled ? (
          <StatusSurface
            tone="warning"
            title="Public Live Display is currently disabled"
            description="Enable Public Live Now Serving Display in Business Setup to make this link live for visitors."
            action={
              <Link
                to="/business/setup"
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
              >
                Enable in Setup
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-12 items-center">
            <div className="md:col-span-8 space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[var(--sq-text)]">Live Display URL</p>
                <div className="sq-sage-panel rounded-xl border px-3.5 py-3 font-mono text-xs text-[var(--sq-text-strong)] break-all">
                  {liveDisplayUrl}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyLiveUrl()}
                  className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {copiedLive ? (
                    <>
                      <Check className="h-4 w-4 text-[var(--sq-success)]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                      <span>Copy Live Display Link</span>
                    </>
                  )}
                </button>

                <Link
                  to={liveDisplayPath}
                  className="sq-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Open Live Display</span>
                </Link>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => void handleDownloadLiveQrPng()}
                  className="sq-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-4 w-4 text-[var(--sq-accent)]" aria-hidden="true" />
                  <span>Download Live Display QR</span>
                </button>
              </div>
            </div>

            <div className="md:col-span-4 flex justify-center md:justify-end">
              <div className="rounded-2xl border border-[var(--sq-gold-border)] bg-white p-3.5 shadow-xs text-center space-y-1.5">
                <QrCodeImage
                  value={liveDisplayUrl}
                  size={140}
                  alt={`Public live queue display QR for ${business.name}`}
                />
                <p className="text-[11px] font-semibold text-slate-700">Scan for Live Display</p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
