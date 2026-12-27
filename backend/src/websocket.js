import { WebSocketServer } from "ws";
import { verifyToken } from "./auth.js";

let wss = null;

export function initWebSocket(server) {
  wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket, request) => {
    // Token arrives as ?token=... on the WebSocket URL.
    const url = new URL(request.url, "http://localhost");
    const token = url.searchParams.get("token");
    if (!verifyToken(token)) {
      socket.close(4401, "unauthorized");
      return;
    }
    socket.send(JSON.stringify({ type: "connected" }));
  });
  return wss;
}

export function broadcast(type, data) {
  if (!wss) return;
  const message = JSON.stringify({ type, data });
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) client.send(message);
  }
}
