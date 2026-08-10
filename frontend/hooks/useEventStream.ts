'use client';

import * as React from 'react';

import { useAuthStore } from '@/store/authStore';
import type { PlatformEvent, SystemMetrics } from '@/types/workflow';

const WS_BASE = process.env.NEXT_PUBLIC_WS_BASE_URL ?? 'ws://localhost:8000/api/v1/ws';

const MAX_EVENTS = 200;
const MAX_HISTORY = 60;
const RECONNECT_MS = 3000;

export type StreamStatus = 'connecting' | 'live' | 'offline';

interface EventStream {
  status: StreamStatus;
  metrics: SystemMetrics | null;
  events: PlatformEvent[];
  history: { at: string; cpu: number; memory: number }[];
  reset: (events: PlatformEvent[], history: { at: string; cpu: number; memory: number }[]) => void;
}

/**
 * Live metrics + event feed over WebSocket.
 *
 * The browser WebSocket API cannot send an Authorization header, so the access
 * token goes in the query string; the server validates it before accepting.
 * Drops reconnect automatically, and the socket is torn down on unmount so a
 * page change does not leak a connection.
 */
export function useEventStream(enabled = true): EventStream {
  const accessToken = useAuthStore((s) => s.accessToken);

  const [status, setStatus] = React.useState<StreamStatus>('connecting');
  const [metrics, setMetrics] = React.useState<SystemMetrics | null>(null);
  const [events, setEvents] = React.useState<PlatformEvent[]>([]);
  const [history, setHistory] = React.useState<
    { at: string; cpu: number; memory: number }[]
  >([]);

  const socketRef = React.useRef<WebSocket | null>(null);
  const retryRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const closedByUs = React.useRef(false);

  const reset = React.useCallback(
    (seedEvents: PlatformEvent[], seedHistory: { at: string; cpu: number; memory: number }[]) => {
      setEvents(seedEvents.slice(-MAX_EVENTS));
      setHistory(seedHistory.slice(-MAX_HISTORY));
    },
    [],
  );

  React.useEffect(() => {
    if (!enabled || !accessToken) return;

    closedByUs.current = false;

    const connect = () => {
      setStatus('connecting');
      const socket = new WebSocket(`${WS_BASE}/events?token=${encodeURIComponent(accessToken)}`);
      socketRef.current = socket;

      socket.onopen = () => setStatus('live');

      socket.onmessage = (message) => {
        try {
          const payload = JSON.parse(message.data as string);

          if (payload.type === 'tick') {
            const m = payload.metrics as SystemMetrics;
            setMetrics(m);
            setHistory((prev) =>
              [...prev, { at: m.at, cpu: m.cpu, memory: m.memory }].slice(-MAX_HISTORY),
            );
          } else if (payload.type === 'events') {
            setEvents((prev) =>
              [...prev, ...(payload.events as PlatformEvent[])].slice(-MAX_EVENTS),
            );
          }
        } catch {
          // A malformed frame should not take the stream down.
        }
      };

      socket.onerror = () => setStatus('offline');

      socket.onclose = () => {
        setStatus('offline');
        if (!closedByUs.current) {
          retryRef.current = setTimeout(connect, RECONNECT_MS);
        }
      };
    };

    connect();

    return () => {
      closedByUs.current = true;
      if (retryRef.current) clearTimeout(retryRef.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [enabled, accessToken]);

  return { status, metrics, events, history, reset };
}
