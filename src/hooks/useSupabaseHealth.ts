import { useCallback, useEffect, useState } from 'react';
import { getSupabaseConfigStatus, type SupabaseConfigStatus } from '../lib/supabase';
import { databaseService, type HealthCheckResult } from '../services';

export function useSupabaseHealth() {
  const [configStatus, setConfigStatus] = useState<SupabaseConfigStatus>(() =>
    getSupabaseConfigStatus()
  );
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(true);

  const runHealthCheck = useCallback(async () => {
    setIsChecking(true);
    setConfigStatus(getSupabaseConfigStatus());
    const result = await databaseService.checkBackendHealth();
    setHealth(result);
    setIsChecking(false);
  }, []);

  useEffect(() => {
    void runHealthCheck();
  }, [runHealthCheck]);

  return {
    configStatus,
    health,
    isChecking,
    refreshHealth: runHealthCheck,
  };
}
