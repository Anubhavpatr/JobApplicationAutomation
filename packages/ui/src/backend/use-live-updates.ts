import { LiveEventSchema } from "@jobpilot/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

const RETRY_MS = 2000;

/** Reloads cached data when the backend says it changed. The first part of each query key is the event's name. */
export function useLiveUpdates(backend: string): { connected: boolean } {
  const queries = useQueryClient();
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;
    let dropped = false;
    const connect = () => {
      socket = new WebSocket(`${backend.replace(/^http/, "ws")}/api/ws`);
      socket.onopen = () => {
        setConnected(true);
        if (dropped) void queries.invalidateQueries(); // changes may have been missed
      };
      socket.onmessage = (message) => {
        const event = LiveEventSchema.safeParse(JSON.parse(message.data));
        if (event.success) void queries.invalidateQueries({ queryKey: [event.data.what] });
      };
      socket.onclose = () => {
        if (closed) return;
        dropped = true;
        setConnected(false);
        timer = setTimeout(connect, RETRY_MS);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); socket.close(); };
  }, [queries, backend]);
  return { connected };
}
