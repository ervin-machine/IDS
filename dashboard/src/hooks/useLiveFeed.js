import { useEffect, useRef, useState } from "react";
import { getEvents, getSnapshots } from "../api/client.js";

const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:4000/ws";

export function useLiveFeed() {
  const [events, setEvents] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);

  useEffect(() => {
    getEvents({ limit: 100 }).then(setEvents).catch(() => {});
    getSnapshots({ limit: 50 }).then(setSnapshots).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer;

    function connect() {
      const socket = new WebSocket(WS_URL);
      socketRef.current = socket;

      socket.onopen = () => !cancelled && setConnected(true);
      socket.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        retryTimer = setTimeout(connect, 3000);
      };
      socket.onerror = () => socket.close();
      socket.onmessage = (raw) => {
        const message = JSON.parse(raw.data);
        if (message.type === "event") {
          setEvents((prev) => [message.data, ...prev].slice(0, 200));
        } else if (message.type === "snapshot") {
          setSnapshots((prev) => [message.data, ...prev].slice(0, 100));
        }
      };
    }

    connect();
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      socketRef.current?.close();
    };
  }, []);

  return { events, snapshots, connected };
}
