import { DurableObject } from "cloudflare:workers";

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
  }

  getActiveClients() {
    const sockets = this.ctx.getWebSockets();
    const clients = [];
    for (const ws of sockets) {
      const att = ws.deserializeAttachment();
      if (att && att.id) {
        clients.push({ ws, att });
      }
    }
    return clients;
  }

  safeSend(ws, data) {
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // Ignore send errors on closing sockets
    }
  }

  broadcast(data, excludeWs = null) {
    const payload = JSON.stringify(data);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === excludeWs) continue;
      try {
        ws.send(payload);
      } catch {
        // Ignore broken sockets
      }
    }
  }

  broadcastRoomState(extra = {}) {
    const clients = this.getActiveClients();
    const players = clients.map(({ att }) => ({
      id: att.id,
      isHost: att.isHost,
      role: att.role,
    }));
    for (const { ws, att } of clients) {
      this.safeSend(ws, {
        type: "room_state",
        you: {
          id: att.id,
          isHost: att.isHost,
          role: att.role,
        },
        players,
        ...extra,
      });
    }
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const url = new URL(request.url);
    const roomCode = (url.searchParams.get("room") || "0000").toUpperCase();

    const existing = this.getActiveClients();
    if (existing.length >= 2) {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this.safeSend(server, {
        type: "error",
        code: "ROOM_FULL",
        message: "这个房间已经满 2 人啦，换个房间号试试吧！",
      });
      server.close(4001, "Room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);

    const hasHost = existing.some((c) => c.att.isHost);
    const takenRole = existing.length > 0 ? existing[0].att.role : null;
    const role = takenRole === "dir" ? "act" : "dir";
    const id = crypto.randomUUID().slice(0, 8);
    const att = {
      id,
      roomCode,
      isHost: !hasHost,
      role,
    };
    server.serializeAttachment(att);

    this.safeSend(server, {
      type: "welcome",
      roomCode,
      you: {
        id: att.id,
        isHost: att.isHost,
        role: att.role,
      },
    });

    this.broadcastRoomState();

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string") return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const att = ws.deserializeAttachment();
    if (!att) return;

    switch (msg.type) {
      case "ping": {
        this.safeSend(ws, { type: "pong", t: msg.t });
        break;
      }

      case "swap_roles": {
        if (!att.isHost) return;
        const clients = this.getActiveClients();
        for (const c of clients) {
          c.att.role = c.att.role === "dir" ? "act" : "dir";
          c.ws.serializeAttachment(c.att);
        }
        this.broadcastRoomState({ swapped: true });
        break;
      }

      case "start_game": {
        if (!att.isHost) return;
        const clients = this.getActiveClients();
        if (clients.length < 2) {
          this.safeSend(ws, {
            type: "error",
            code: "NEED_PARTNER",
            message: "需要两位玩家都进入房间才能开始哦！",
          });
          return;
        }
        this.broadcast({
          type: "game_start",
          levelIndex: Number.isInteger(msg.levelIndex) ? msg.levelIndex : 0,
          saveData: msg.saveData || null,
        });
        break;
      }

      case "action_req": {
        // Either player can request reset or save; relay to host/everyone
        this.broadcast({
          type: "action_req",
          action: msg.action,
          fromRole: att.role,
        });
        break;
      }

      case "input": {
        this.broadcast(
          {
            type: "remote_input",
            role: att.role,
            keys: msg.keys || {},
          },
          ws
        );
        break;
      }

      case "state": {
        if (!att.isHost) return;
        this.broadcast(
          {
            type: "state",
            s: msg.s,
          },
          ws
        );
        break;
      }

      case "event": {
        if (!att.isHost) return;
        this.broadcast(
          {
            type: "event",
            name: msg.name,
            payload: msg.payload || {},
          },
          ws
        );
        break;
      }

      case "back_lobby": {
        if (!att.isHost) return;
        this.broadcast({ type: "back_lobby" });
        break;
      }

      default:
        break;
    }
  }

  handleDisconnect(ws) {
    const leaving = ws.deserializeAttachment();
    try {
      ws.close(1000, "Disconnected");
    } catch {
      // already closed
    }

    const remaining = this.getActiveClients().filter((c) => c.ws !== ws);
    if (leaving && leaving.isHost && remaining.length > 0) {
      remaining[0].att.isHost = true;
      remaining[0].ws.serializeAttachment(remaining[0].att);
    }

    if (remaining.length > 0) {
      this.broadcastRoomState({ partnerLeft: true });
    }
  }

  async webSocketClose(ws) {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws) {
    this.handleDisconnect(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/ws/")) {
      const rawCode = url.pathname.slice(4).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
      if (rawCode.length < 3 || rawCode.length > 8) {
        return new Response("Invalid room code", { status: 400 });
      }
      const id = env.GAME_ROOMS.idFromName(rawCode);
      const stub = env.GAME_ROOMS.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set("room", rawCode);
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, game: "hepai-tuanzi" });
    }

    return env.ASSETS.fetch(request);
  },
};
