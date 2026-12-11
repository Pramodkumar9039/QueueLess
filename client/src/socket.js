import { io } from "socket.io-client";

const socketUrl =
  import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

let socket = null;
let socketToken = null;
let socketStatus = "disconnected";
let socketStatusHandlers = null;
const socketStatusListeners = new Set();

const setSocketStatus = (status) => {
  if (socketStatus === status) {
    return;
  }

  socketStatus = status;
  socketStatusListeners.forEach((listener) => listener());
};

export const getSocketStatus = () => socketStatus;

export const getSocket = () => socket;

export const subscribeSocketStatus = (listener) => {
  socketStatusListeners.add(listener);
  return () => socketStatusListeners.delete(listener);
};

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

  const activeSocket = socket;
  const updateSocketStatus = () => {
    if (activeSocket.connected) {
      setSocketStatus("connected");
    } else {
      setSocketStatus(activeSocket.active ? "connecting" : "disconnected");
    }
  };

  socketStatusHandlers = updateSocketStatus;
  activeSocket.on("connect", updateSocketStatus);
  activeSocket.on("disconnect", updateSocketStatus);
  activeSocket.on("connect_error", updateSocketStatus);

  socket.on("connect_error", (error) => {
    console.error("Socket connection error:", error.message);
  });

  setSocketStatus("connecting");
  socket.connect();

  return socket;
};

export const disconnectSocket = (socketToDisconnect) => {
  if (!socket || (socketToDisconnect && socketToDisconnect !== socket)) {
    return;
  }

  if (socketStatusHandlers) {
    socket.off("connect", socketStatusHandlers);
    socket.off("disconnect", socketStatusHandlers);
    socket.off("connect_error", socketStatusHandlers);
    socketStatusHandlers = null;
  }

  socket.disconnect();
  socket = null;
  socketToken = null;
  setSocketStatus("disconnected");
};
