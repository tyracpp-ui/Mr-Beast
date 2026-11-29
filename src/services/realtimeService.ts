import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';

export type RealtimeEventType = '*' | 'INSERT' | 'UPDATE' | 'DELETE';

export interface TableSubscriptionOptions {
  channelName: string;
  table: string;
  schema?: string;
  event?: RealtimeEventType;
  filter?: string;
  onChange: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void;
  onStatusChange?: (status: string, error?: Error) => void;
}

export const realtimeService = {
  subscribeToTableChanges(options: TableSubscriptionOptions): {
    channel: RealtimeChannel | null;
    connected: boolean;
  } {
    const client = getSupabaseClient();
    if (!client) {
      return { channel: null, connected: false };
    }

    const channel = client
      .channel(options.channelName)
      .on(
        'postgres_changes',
        {
          event: options.event ?? '*',
          schema: options.schema ?? 'public',
          table: options.table,
          filter: options.filter,
        },
        options.onChange
      )
      .subscribe((status, err) => {
        options.onStatusChange?.(status, err);
      });

    return { channel, connected: true };
  },

  async unsubscribeChannel(channel: RealtimeChannel | null): Promise<void> {
    if (!channel) return;
    const client = getSupabaseClient();
    if (!client) return;
    await client.removeChannel(channel);
  },
};
