import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';

export type StatusTone = 'neutral' | 'warning' | 'success' | 'error';

interface StatusSurfaceProps {
  tone: StatusTone;
  title: string;
  description: string;
  meta?: string;
  action?: ReactNode;
}

const toneStyles: Record<StatusTone, { container: string; iconColor: string; labelColor: string }> = {
  neutral: {
    container: 'sq-pastel-lavender shadow-xs',
    iconColor: 'text-[var(--sq-accent-2)]',
    labelColor: 'text-[var(--sq-text-strong)]',
  },
  warning: {
    container: 'bg-[var(--sq-warn-bg)] border-[var(--sq-warn-border)] shadow-xs',
    iconColor: 'text-[var(--sq-warn-text)]',
    labelColor: 'text-[var(--sq-warn-text)]',
  },
  success: {
    container: 'bg-[var(--sq-success-bg)] border-[var(--sq-success-border)] shadow-xs',
    iconColor: 'text-[var(--sq-success-text)]',
    labelColor: 'text-[var(--sq-success-text)]',
  },
  error: {
    container: 'bg-[var(--sq-danger-bg)] border-[var(--sq-danger-border)] shadow-xs',
    iconColor: 'text-[var(--sq-danger-text)]',
    labelColor: 'text-[var(--sq-danger-text)]',
  },
};

export function StatusSurface({ tone, title, description, meta, action }: StatusSurfaceProps) {
  const styles = toneStyles[tone];

  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'warning' || tone === 'error' ? AlertCircle : Info;

  return (
    <section
      className={`rounded-3xl border p-4 sm:p-5 ${styles.container}`}
      aria-live="polite"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${styles.iconColor}`} aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <h2 className={`text-sm sm:text-base font-bold ${styles.labelColor}`}>{title}</h2>
            <p className="text-sm leading-relaxed text-[var(--sq-text-muted)] max-w-2xl">
              {description}
            </p>
            {meta ? (
              <p className="text-xs font-mono tabular-nums text-[var(--sq-text-subtle)] pt-1">
                {meta}
              </p>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </section>
  );
}
