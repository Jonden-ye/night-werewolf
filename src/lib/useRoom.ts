import { useCallback, useEffect, useRef, useState } from 'react';
import { api, rememberRoom, type RoomView } from './api';

export type ConnState = 'connecting' | 'live' | 'offline' | 'expired' | 'closed';

interface Options {
  onToast?: (text: string, kind?: 'ok' | 'err' | 'info') => void;
}

export function useRoom(code: string | undefined, token: string | null, options: Options = {}) {
  const [view, setView] = useState<RoomView | null>(null);
  const [conn, setConn] = useState<ConnState>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const requestPending = useRef(false);
  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const closedRef = useRef(false);
  const toastRef = useRef(options.onToast);
  toastRef.current = options.onToast;

  const connect = useCallback(() => {
    if (!code || !token || closedRef.current) return;
    if (socketRef.current && socketRef.current.readyState <= 1) return;
    setConn((prev) => (prev === 'live' ? prev : 'connecting'));
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${location.host}/ws?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }
    socketRef.current = ws;

    ws.onopen = () => {
      retryRef.current = 0;
      setError(null);
    };
    ws.onmessage = (ev) => {
      if (socketRef.current !== ws) return;
      let msg: any;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'state' && msg.view) {
        setView(msg.view as RoomView);
        setConn('live');
      } else if (msg.type === 'error') {
        setError(msg.error || '房间异常');
      } else if (msg.type === 'reason') {
        /* noop */
      } else if (msg.type === 'session-expired') {
        setConn('expired');
        closedRef.current = true;
        ws.close();
      } else if (msg.type === 'room-closed') {
        setConn('closed');
        closedRef.current = true;
      }
    };
    ws.onclose = () => {
      if (socketRef.current !== ws) return;
      socketRef.current = null;
      if (closedRef.current) return;
      setConn('offline');
      scheduleReconnect();
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, token]);

  function scheduleReconnect() {
    if (closedRef.current) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    retryRef.current += 1;
    const delay = Math.min(800 * retryRef.current, 5000);
    timerRef.current = window.setTimeout(() => {
      connect();
    }, delay) as unknown as number;
  }

  useEffect(() => {
    closedRef.current = false;
    connect();
    const resume = () => {
      if (!code || !token || closedRef.current) return;
      socketRef.current?.close();
      socketRef.current = null;
      setConn('connecting');
      connect();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') resume();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && document.visibilityState === 'visible') resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      closedRef.current = true;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (socketRef.current) {
        try {
          socketRef.current.close();
        } catch {
          /* ignore */
        }
        socketRef.current = null;
      }
    };
  }, [code, token, connect]);

  const activeCode = view?.code;
  useEffect(() => {
    if (!code || code !== activeCode || !token || closedRef.current) return;
    const remember = () => rememberRoom(code);
    if (document.visibilityState === 'visible') remember();
    document.addEventListener('visibilitychange', remember);
    window.addEventListener('pagehide', remember);
    return () => {
      document.removeEventListener('visibilitychange', remember);
      window.removeEventListener('pagehide', remember);
    };
  }, [code, token, activeCode]);

  const refresh = useCallback(async () => {
    if (!code || !token) return;
    try {
      const res = await api.getRoom(code, token);
      setView(res.view);
      setError(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : '无法读取房间';
      if (/过期|不存在|无效/.test(message)) setConn('expired');
      setError(message);
    }
  }, [code, token]);

  const send = useCallback(
    async (type: string, payload: Record<string, unknown> = {}) => {
      if (!code || !token || conn !== 'live' || requestPending.current) return false;
      requestPending.current = true;
      setBusy(type);
      try {
        const game = view?.game;
        const context = view?.flow === 'offline-v3' && game
          ? view.isJudge ? { gameId: game.gameId, version: game.stateVersion } : { ballotId: game.ballotId }
          : {};
        const res = await api.action(code, token, type, { ...payload, ...context });
        if (res && res.ok === false) {
          toastRef.current?.(res.error || '操作失败', 'err');
          return false;
        }
        if (res && res.message) toastRef.current?.(String(res.message), 'info');
        return true;
      } catch (e) {
        toastRef.current?.(e instanceof Error ? e.message : '操作失败', 'err');
        return false;
      } finally {
        requestPending.current = false;
        setBusy(null);
      }
    },
    [code, token, conn, view],
  );

  return { view, conn, error, busy, send, refresh, setView };
}
