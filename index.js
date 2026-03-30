const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const wss = new WebSocketServer({ port: PORT });

// rooms: Map<roomCode, Set<WebSocket>>
const rooms = new Map();

function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

wss.on("connection", (ws) => {
  let currentRoom = null;

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    // --- Create a room ---
    if (msg.type === "create") {
      const code = generateCode();
      rooms.set(code, new Set([ws]));
      currentRoom = code;
      ws.send(JSON.stringify({ type: "created", code }));
      console.log(`Room ${code} created`);
      return;
    }

    // --- Join a room ---
    if (msg.type === "join") {
      const code = (msg.code || "").toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        ws.send(JSON.stringify({ type: "error", message: "Room not found" }));
        return;
      }
      room.add(ws);
      currentRoom = code;
      ws.send(JSON.stringify({ type: "joined", code }));
      // notify others
      for (const peer of room) {
        if (peer !== ws && peer.readyState === 1) {
          peer.send(JSON.stringify({ type: "peer_joined" }));
        }
      }
      console.log(`Someone joined room ${code} (${room.size} in room)`);
      return;
    }

    // --- Relay any other message to room peers ---
    if (currentRoom && rooms.has(currentRoom)) {
      const room = rooms.get(currentRoom);
      for (const peer of room) {
        if (peer !== ws && peer.readyState === 1) {
          peer.send(JSON.stringify(msg));
        }
      }
    }
  });

  ws.on("close", () => {
    if (currentRoom && rooms.has(currentRoom)) {
      const room = rooms.get(currentRoom);
      room.delete(ws);
      // notify remaining peers
      for (const peer of room) {
        if (peer.readyState === 1) {
          peer.send(JSON.stringify({ type: "peer_left" }));
        }
      }
      if (room.size === 0) {
        rooms.delete(currentRoom);
        console.log(`Room ${currentRoom} deleted (empty)`);
      }
    }
  });
});

console.log(`WatchSync relay server running on port ${PORT}`);
