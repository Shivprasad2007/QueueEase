import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext.jsx';
import { useToast } from './ToastContext.jsx';

const SocketContext = createContext(null);
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export function SocketProvider({ children }) {
  const { token, isAuthenticated } = useAuth();
  const toast = useToast();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [queueVersion, setQueueVersion] = useState(0);
  const [notificationVersion, setNotificationVersion] = useState(0);
  const [latestNotification, setLatestNotification] = useState(null);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setConnected(false);
      setSocket(null);
      return undefined;
    }

    const client = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 1000,
    });

    function handleConnect() {
      setConnected(true);
    }
    function handleDisconnect() {
      setConnected(false);
    }
    function handleQueueUpdate(payload) {
      setQueueVersion((value) => value + 1);
      setLatestNotification((current) => current); // keep notification distinct
      if (payload?.type === 'QUEUE_STATUS') {
        // Queue status changes also produce an immediate notification for affected customers server-side.
      }
    }
    function handleNotification(notification) {
      setNotificationVersion((value) => value + 1);
      setLatestNotification(notification);
      toast.info(notification.title, notification.message, { duration: 5500 });
    }

    client.on('connect', handleConnect);
    client.on('disconnect', handleDisconnect);
    client.on('queue:update', handleQueueUpdate);
    client.on('notification:new', handleNotification);

    setSocket(client);

    return () => {
      client.off('connect', handleConnect);
      client.off('disconnect', handleDisconnect);
      client.off('queue:update', handleQueueUpdate);
      client.off('notification:new', handleNotification);
      client.disconnect();
    };
  }, [isAuthenticated, token, toast]);

  const value = useMemo(
    () => ({
      socket,
      connected,
      queueVersion,
      notificationVersion,
      latestNotification,
    }),
    [socket, connected, queueVersion, notificationVersion, latestNotification],
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) throw new Error('useSocket must be used inside SocketProvider.');
  return context;
}
