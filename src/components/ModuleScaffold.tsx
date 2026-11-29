import { Link } from 'react-router-dom';
import { isSupabaseConfigured } from '../lib/supabase';
import { PageHeader } from './PageHeader';
import { StatusSurface } from './StatusSurface';

interface PlannedCapability {
  name: string;
  backendDependency: string;
  scope: string;
}

interface ModuleScaffoldProps {
  title: string;
  roleScope: string;
  description: string;
  modulePath: string;
  plannedCapabilities: PlannedCapability[];
}

export function ModuleScaffold({
  title,
  roleScope,
  description,
  modulePath,
  plannedCapabilities,
}: ModuleScaffoldProps) {
  return (
    <div className="space-y-8">
      <PageHeader
        title={title}
        description={description}
        action={
          <Link
            to="/health"
            className="sq-btn-secondary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            View System Health
          </Link>
        }
      />

      <StatusSurface
        tone={isSupabaseConfigured ? 'success' : 'warning'}
        title={isSupabaseConfigured ? 'Supabase backend ready for module implementation' : 'Supabase not connected yet'}
        description={
          isSupabaseConfigured
            ? `This isolated ${roleScope} module is wired to the centralized Supabase client and service layer. Feature workflows will be implemented in upcoming milestones.`
            : `This isolated ${roleScope} module is scaffolded without mock data or simulated authentication. Connect Supabase environment variables to begin live integration.`
        }
        meta={`Module boundary: ${modulePath} · Backend: Supabase`}
      />

      <section className="sq-glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sq-border-subtle)]">
          <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
            Planned Module Capabilities
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Architectural boundaries reserved for future SmartQ 2.0 feature phases.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-xs font-semibold text-[var(--sq-text-subtle)]">
                <th className="py-3 px-5">Capability</th>
                <th className="py-3 px-5">Supabase Service</th>
                <th className="py-3 px-5">Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sq-border-subtle)] text-sm">
              {plannedCapabilities.map((item) => (
                <tr key={item.name} className="hover:bg-[var(--sq-surface-hover)] transition-colors">
                  <td className="py-3.5 px-5 font-medium text-[var(--sq-text-strong)]">
                    {item.name}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs text-[var(--sq-text-muted)]">
                    {item.backendDependency}
                  </td>
                  <td className="py-3.5 px-5 text-[var(--sq-text-muted)]">{item.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
