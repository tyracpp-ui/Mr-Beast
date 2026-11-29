import { ModuleScaffold } from '../../components';

export function CustomerModule() {
  return (
    <ModuleScaffold
      title="Customer Module"
      roleScope="Customer"
      description="Dedicated workspace boundary for queue discovery, ticket check-in, and real-time wait status updates."
      modulePath="src/modules/customer"
      plannedCapabilities={[
        {
          name: 'Customer Authentication & Profile',
          backendDependency: 'authService (Supabase Auth)',
          scope: 'Sign-in, session persistence, and customer contact preferences',
        },
        {
          name: 'Queue Discovery & Joining',
          backendDependency: 'databaseService (PostgreSQL)',
          scope: 'Browse active business queues and issue digital queue tickets',
        },
        {
          name: 'Live Position Updates',
          backendDependency: 'realtimeService (Supabase Realtime)',
          scope: 'Real-time ticket status changes without polling',
        },
      ]}
    />
  );
}
