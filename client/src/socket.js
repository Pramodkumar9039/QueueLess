import { io } from "socket.io-client";

const socketUrl =
  import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

let socket = null;
let socketToken = null;

export const connectSocket = (token) => {
  if (!token) {
    return null;
  }

  if (socket && socketToken === token) {
    return socket;
  }

  disconnectSocket();

  socketToken = token;
  socket = io(socketUrl, {
    auth: { token },
    autoConnect: false,
    reconnection: true,
  });

  socket.on("connect_error", (error) => {
    console.error("Socket connection error:", error.message);
  });

  socket.connect();

  return socket;
};

export const disconnectSocket = (socketToDisconnect) => {
  if (!socket || (socketToDisconnect && socketToDisconnect !== socket)) {
    return;
  }

  socket.disconnect();
  socket = null;
  socketToken = null;
};
