const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const Organization = require("./models/Organization");
const Queue = require("./models/Queue");
const Token = require("./models/Token");
const User = require("./models/User");
const {
  canManageOrganization,
  canManageQueue,
} = require("./utils/authorization");
const logger = require("./utils/logger");

const queueRoomName = (queueId) =>
  `queue_${new mongoose.Types.ObjectId(queueId).toString()}`;

const organizationRoomName = (organizationId) =>
  `organization_${new mongoose.Types.ObjectId(organizationId).toString()}`;

const emitQueueEvent = (io, queueId, eventName, payload, organizationId) => {
  if (!io) {
    return;
  }

  try {
    let broadcaster = io.to(queueRoomName(queueId));

    if (organizationId) {
      broadcaster = broadcaster.to(organizationRoomName(organizationId));
    }

    broadcaster.emit(eventName, payload);
  } catch (error) {
    logger.error("Socket event broadcast failed", {
      eventName,
      errorName: error.name || "Error",
    });
  }
};

const acknowledge = (callback, response) => {
  if (typeof callback === "function") {
    callback(response);
  }
};

const findAuthorizedOrganization = async (organizationId, user) => {
  const organization = await Organization.findById(organizationId);

  if (!organization) {
    return {
      organization: null,
      error: {
        code: "ORGANIZATION_NOT_FOUND",
        message: "Organization not found",
      },
    };
  }

  if (organization.isActive !== true) {
    return {
      organization: null,
      error: {
        code: "ORGANIZATION_INACTIVE",
        message: "Organization is inactive",
      },
    };
  }

  const isAuthorized = await canManageOrganization(
    organization._id.toString(),
    user
  );

  if (!isAuthorized) {
    return {
      organization: null,
      error: {
        code: "FORBIDDEN",
        message: "Not authorized to access this organization",
      },
    };
  }

  return { organization, error: null };
};

const registerOrganizationSocketHandlers = (socket) => {
  socket.on("organization:join", async (organizationId, callback) => {
    if (
      typeof organizationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(organizationId)
    ) {
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INVALID_ORGANIZATION_ID",
          message: "Invalid organization ID",
        },
      });
    }

    try {
      const canonicalOrganizationId = new mongoose.Types.ObjectId(
        organizationId
      ).toString();
      const result = await findAuthorizedOrganization(
        canonicalOrganizationId,
        socket.data.user
      );

      if (!result.organization) {
        return acknowledge(callback, {
          success: false,
          error: result.error,
        });
      }

      await socket.join(
        organizationRoomName(result.organization._id.toString())
      );
      return acknowledge(callback, { success: true });
    } catch (error) {
      logger.error("Socket organization join failed", {
        errorName: error.name || "Error",
      });
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to join organization",
        },
      });
    }
  });

  socket.on("organization:leave", async (organizationId, callback) => {
    if (
      typeof organizationId !== "string" ||
      !mongoose.Types.ObjectId.isValid(organizationId)
    ) {
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INVALID_ORGANIZATION_ID",
          message: "Invalid organization ID",
        },
      });
    }

    try {
      const canonicalOrganizationId = new mongoose.Types.ObjectId(
        organizationId
      ).toString();
      const roomName = organizationRoomName(canonicalOrganizationId);

      if (!socket.rooms.has(roomName)) {
        return acknowledge(callback, {
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Socket is not in this organization room",
          },
        });
      }

      await socket.leave(roomName);
      return acknowledge(callback, { success: true });
    } catch (error) {
      logger.error("Socket organization leave failed", {
        errorName: error.name || "Error",
      });
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to leave organization",
        },
      });
    }
  });
};

const registerQueueSocketHandlers = (socket) => {
  socket.on("queue:join", async (queueId, callback) => {
    if (
      typeof queueId !== "string" ||
      !mongoose.Types.ObjectId.isValid(queueId)
    ) {
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INVALID_QUEUE_ID",
          message: "Invalid queue ID",
        },
      });
    }

    try {
      const queue = await Queue.findById(queueId);

      if (!queue) {
        return acknowledge(callback, {
          success: false,
          error: {
            code: "QUEUE_NOT_FOUND",
            message: "Queue not found",
          },
        });
      }

      const user = socket.data.user;
      let isAuthorized = false;

      if (user.role === "customer") {
        const activeToken = await Token.findOne({
          queue: queue._id,
          customer: user.userId,
          status: { $in: ["waiting", "serving"] },
        });
        isAuthorized = Boolean(activeToken);
      } else if (user.role === "staff" || user.role === "admin") {
        isAuthorized = await canManageQueue(queue, user);
      }

      if (!isAuthorized) {
        return acknowledge(callback, {
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Not authorized to join this queue",
          },
        });
      }

      await socket.join(queueRoomName(queue._id.toString()));
      return acknowledge(callback, { success: true });
    } catch (error) {
      logger.error("Socket queue join failed", {
        errorName: error.name || "Error",
      });
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to join queue",
        },
      });
    }
  });

  socket.on("queue:leave", async (queueId, callback) => {
    if (
      typeof queueId !== "string" ||
      !mongoose.Types.ObjectId.isValid(queueId)
    ) {
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INVALID_QUEUE_ID",
          message: "Invalid queue ID",
        },
      });
    }

    try {
      await socket.leave(queueRoomName(queueId));
      return acknowledge(callback, { success: true });
    } catch (error) {
      logger.error("Socket queue leave failed", {
        errorName: error.name || "Error",
      });
      return acknowledge(callback, {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to leave queue",
        },
      });
    }
  });
};

const registerSocketHandlers = (socket) => {
  registerQueueSocketHandlers(socket);
  registerOrganizationSocketHandlers(socket);
};

const createSocketAuthMiddleware = () => async (socket, next) => {
  const token = socket.handshake.auth?.token;

  if (typeof token !== "string" || !token.trim()) {
    return next(new Error("Authentication token required"));
  }

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (
      typeof decoded !== "object" ||
      !decoded ||
      typeof decoded.userId !== "string" ||
      !mongoose.Types.ObjectId.isValid(decoded.userId)
    ) {
      return next(new Error("Invalid or expired token"));
    }
  } catch {
    return next(new Error("Invalid or expired token"));
  }

  try {
    const user = await User.findById(decoded.userId)
      .select("_id role isActive")
      .lean();

    if (!user || user.isActive === false) {
      return next(new Error("Invalid or expired token"));
    }

    socket.data.user = {
      userId: user._id.toString(),
      role: user.role,
    };

    return next();
  } catch (error) {
    console.error("Socket authentication lookup error:", error.message);
    return next(new Error("Unable to authenticate socket"));
  }
};

const setupSocketServer = (httpServer, app) => {
  const io = new Server(httpServer, {
    cors: {
      origin: "http://localhost:5173",
      methods: ["GET", "POST"],
    },
  });

  io.use(createSocketAuthMiddleware());
  io.on("connection", registerSocketHandlers);
  app.set("io", io);

  return io;
};

module.exports = {
  createSocketAuthMiddleware,
  emitQueueEvent,
  organizationRoomName,
  queueRoomName,
  registerQueueSocketHandlers,
  registerOrganizationSocketHandlers,
  setupSocketServer,
};
