
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const CLASS_START = new Date("2026-12-22T16:00:00+05:30");

function isClassStarted() {
  return Date.now() >= CLASS_START.getTime();
}

app.get("/api/class-status", (req, res) => {
  res.json({
    started: isClassStarted(),
    startTime: CLASS_START.toISOString()
  });
});

const server = http.createServer(app);
const io = new Server(server);

// Best-effort mobile device detection
function isMobileDevice(req) {
  const ua = req.headers["user-agent"] || "";
  const mobileHint = req.headers["sec-ch-ua-mobile"];

  const mobileUA =
    /Android|iPhone|iPod|iPad|Mobile|Windows Phone|BlackBerry|Opera Mini/i.test(ua);

  return mobileUA || mobileHint === "?1";
}

// Block mobile HTTP requests
app.use((req, res, next) => {
  if (isMobileDevice(req)) {
    return res.status(403).send(`
      <h2>Access Denied</h2>
      <p>This classroom is available on PC or Laptop only.</p>
    `);
  }
  next();
});

app.use(express.static(path.join(__dirname, "public")));

// Block mobile Socket.IO connections too
io.use((socket, next) => {
  const headers = socket.handshake.headers;
  const ua = headers["user-agent"] || "";

  const mobile =
    /Android|iPhone|iPod|iPad|Mobile|Windows Phone|BlackBerry|Opera Mini/i.test(ua) ||
    headers["sec-ch-ua-mobile"] === "?1";

  if (mobile) {
    return next(new Error("PC or Laptop only"));
  }

  next();
});

io.on("connection", (socket) => {
 socket.on("join-room", (roomId, callback) => {

  if (!isClassStarted()) {
    callback?.({
      ok: false,
      message: "Class has not started yet. Please join at 4:00 PM IST."
    });
    return;
  }

  const room = io.sockets.adapter.rooms.get(roomId);
  const count = room ? room.size : 0;

  if (count >= 2) {
    callback?.({ ok: false, message: "Room is full." });
    return;
  }

  socket.join(roomId);
  socket.data.roomId = roomId;

  callback?.({ ok: true, isInitiator: count === 0 });

  if (count === 1) {
    socket.to(roomId).emit("peer-joined");
  }
});

  socket.on("signal", ({ roomId, data }) => {
    if (socket.data.roomId === roomId) {
      socket.to(roomId).emit("signal", data);
    }
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    if (roomId) {
      socket.to(roomId).emit("peer-left");
    }
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`EduMeet running on port ${PORT}`);
});
