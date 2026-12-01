import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';

const AppConfigContext = createContext(null);

const DEFAULTS = {
  system_name: 'QueueEase',
  support_email: 'support@queueease.local',
  queue_refresh_seconds: '20',
  allow_customer_cancel: 'true',
};

export function AppConfigProvider({ children }) {
  const [config, setConfig] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const response = await api.get('/public/config');
      setConfig({ ...DEFAULTS, ...response.data.data.config });
    } catch {
      setConfig(DEFAULTS);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const value = useMemo(
    () => ({
      config,
      loaded,
      reload,
      systemName: config.system_name || DEFAULTS.system_name,
      supportEmail: config.support_email || DEFAULTS.support_email,
      refreshSeconds: Math.max(5, Number(config.queue_refresh_seconds) || 20),
      allowCustomerCancel: config.allow_customer_cancel !== 'false',
    }),
    [config, loaded, reload],
  );

  return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>;
}

export function useAppConfig() {
  const context = useContext(AppConfigContext);
  if (!context) throw new Error('useAppConfig must be used inside AppConfigProvider.');
  return context;
}
