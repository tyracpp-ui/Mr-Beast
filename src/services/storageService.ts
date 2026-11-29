import { getSupabaseClient } from '../lib/supabase';
import type { ServiceResult } from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';

export const storageService = {
  async uploadFile(
    bucket: string,
    path: string,
    file: File | Blob,
    options?: { upsert?: boolean; contentType?: string }
  ): Promise<ServiceResult<{ path: string }>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client.storage.from(bucket).upload(path, file, {
      upsert: options?.upsert ?? false,
      contentType: options?.contentType,
    });

    return {
      data: data ? { path: data.path } : null,
      error: error ? error.message : null,
      connected: true,
    };
  },

  getPublicUrl(bucket: string, path: string): ServiceResult<string> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data } = client.storage.from(bucket).getPublicUrl(path);
    return {
      data: data.publicUrl,
      error: null,
      connected: true,
    };
  },

  async removeFiles(bucket: string, paths: string[]): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client.storage.from(bucket).remove(paths);
    return {
      data: null,
      error: error ? error.message : null,
      connected: true,
    };
  },
};
