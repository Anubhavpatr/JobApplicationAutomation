import { LiveEventSchema, SESSION_ENDED } from "@jobpilot/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState } from "react";

const RETRY_MS = 2000;

interface Options { token?: string; /** The user was signed out, here or elsewhere. */ onEnded(): void }

/** Reloads cached data when the backend says it changed. The first part of each query key is the event's name. */
export function useLiveUpdates(backend: string, { token, onEnded }: Options): { connected: boolean } {
  const queries = useQueryClient();
  const [connected, setConnected] = useState(true);
  const ended = useEffectEvent(onEnded);
  useEffect(() => {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;
    let dropped = false;
    const connect = () => {
      socket = new WebSocket(`${backend.replace(/^http/, "ws")}/api/ws`, ["jobpilot", ...(token ? [`jobpilot-token.${token}`] : [])]);
      socket.onopen = () => {
        setConnected(true);
        if (dropped) void queries.invalidateQueries(); // changes may have been missed
      };
      socket.onmessage = (message) => {
        const event = LiveEventSchema.safeParse(JSON.parse(message.data));
        if (event.success) void queries.invalidateQueries({ queryKey: [event.data.what] });
      };
      socket.onclose = ({ code }) => {
        if (closed) return;
        if (code === SESSION_ENDED) return ended();
        dropped = true;
        setConnected(false);
        timer = setTimeout(connect, RETRY_MS);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); socket.close(); };
  }, [queries, backend, token]);
  return { connected };
}
