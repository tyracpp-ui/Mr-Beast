import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 pb-5 border-b border-[var(--sq-border-subtle)] sm:flex-row sm:items-end sm:justify-between min-w-0">
      <div className="max-w-2xl space-y-1.5 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--sq-text-strong)]">
          {title}
        </h1>
        <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--sq-text-muted)]">
          {description}
        </p>
      </div>
      {action ? <div className="shrink-0 max-w-full">{action}</div> : null}
    </div>
  );
}
