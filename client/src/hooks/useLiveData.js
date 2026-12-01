import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext.jsx';
import { useAppConfig } from '../context/AppConfigContext.jsx';

/**
 * Loads data once, then refreshes on Socket.IO queue events and at the
 * administrator-configured polling interval. The loader is kept in a ref so
 * changing render closures do not create duplicate intervals.
 */
export function useLiveData(loader, deps = [], { poll = true } = {}) {
  const { queueVersion } = useSocket();
  const { refreshSeconds } = useAppConfig();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const loaderRef = useRef(loader);
  const requestRef = useRef(0);
  loaderRef.current = loader;

  const run = useCallback(async ({ silent = false } = {}) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await loaderRef.current();
      if (requestRef.current === requestId) {
        setData(result);
        setError(null);
      }
      return result;
    } catch (loadError) {
      if (requestRef.current === requestId) setError(loadError);
      return undefined;
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ...deps]);

  useEffect(() => {
    if (queueVersion > 0) run({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueVersion]);

  useEffect(() => {
    if (!poll) return undefined;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') run({ silent: true });
    }, refreshSeconds * 1000);
    return () => clearInterval(interval);
  }, [poll, refreshSeconds, run]);

  return {
    data,
    loading,
    refreshing,
    error,
    refresh: () => run({ silent: true }),
    reload: () => run(),
  };
}
