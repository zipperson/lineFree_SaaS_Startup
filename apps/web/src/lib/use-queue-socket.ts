'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, getToken } from './api';
import type { QueueState } from './types';

type ConnStatus = 'connecting' | 'connected' | 'disconnected';

/**
 * Connects to the queue WebSocket and subscribes to a single queue's room.
 * Returns the latest queueState pushed by the server and a connection status.
 * Re-subscribes when queueId changes; cleans up on unmount.
 */
export function useQueueSocket(queueId: string | null) {
  const [state, setState] = useState<QueueState | null>(null);
  const [status, setStatus] = useState<ConnStatus>('connecting');
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!queueId) return;
    const token = getToken();
    if (!token) return;

    const socket = io(API_URL, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setStatus('connected');
      socket.emit('subscribeQueue', { queueId });
    });
    socket.on('disconnect', () => setStatus('disconnected'));
    socket.on('connect_error', () => setStatus('disconnected'));
    socket.on('queueState', (payload: QueueState) => {
      if (payload.queueId === queueId) setState(payload);
    });

    return () => {
      socket.emit('unsubscribeQueue', { queueId });
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      setState(null);
    };
  }, [queueId]);

  return { state, status };
}
