jest.mock("../models/Organization", () => ({
  findById: jest.fn(),
}));
jest.mock("../models/Queue", () => ({
  findById: jest.fn(),
}));
jest.mock("../models/Token", () => ({
  findOne: jest.fn(),
}));
jest.mock("../utils/authorization", () => ({
  canManageOrganization: jest.fn(),
  canManageQueue: jest.fn(),
}));
jest.mock("../utils/logger", () => ({
  error: jest.fn(),
}));

const Organization = require("../models/Organization");
const Queue = require("../models/Queue");
const Token = require("../models/Token");
const {
  canManageOrganization,
  canManageQueue,
} = require("../utils/authorization");
const {
  registerQueueSocketHandlers,
  registerOrganizationSocketHandlers,
} = require("../socket");

const queueId = "64b64c6faad3e2d27cb1a123";
const customerId = "64b64c6faad3e2d27cb1a124";
const organizationId = "64b64c6faad3e2d27cb1a126";
const ownerId = "64b64c6faad3e2d27cb1a127";
const staffId = "64b64c6faad3e2d27cb1a128";
const queue = {
  _id: { toString: () => queueId },
  service: "64b64c6faad3e2d27cb1a125",
};
const organization = {
  _id: { toString: () => organizationId },
  owner: { toString: () => ownerId },
  staff: [{ toString: () => staffId }],
  isActive: true,
};

const createSocket = (user, register = registerQueueSocketHandlers) => {
  const handlers = {};
  const socket = {
    data: { user },
    rooms: new Set(),
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    on: jest.fn((event, handler) => {
      handlers[event] = handler;
    }),
  };
  register(socket);

  return { socket, handlers };
};

const invoke = async (handler, id = queueId) => {
  const callback = jest.fn();
  await handler(id, callback);
  return callback.mock.calls[0][0];
};

const invokeOrganization = async (handler, id = organizationId) => {
  const callback = jest.fn();
  await handler(id, callback);
  return callback.mock.calls[0][0];
};

describe("Socket.IO queue rooms", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Queue.findById.mockResolvedValue(queue);
  });

  test("allows a customer with an active token to join the canonical queue room", async () => {
    Token.findOne.mockResolvedValue({ _id: "token-id" });
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:join"])).resolves.toEqual({
      success: true,
    });

    expect(Queue.findById).toHaveBeenCalledWith(queueId);
    expect(Token.findOne).toHaveBeenCalledWith({
      queue: queue._id,
      customer: customerId,
      status: { $in: ["waiting", "serving"] },
    });
    expect(socket.join).toHaveBeenCalledWith(`queue_${queueId}`);
    expect(canManageQueue).not.toHaveBeenCalled();
  });

  test("rejects a customer without an active token", async () => {
    Token.findOne.mockResolvedValue(null);
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:join"])).resolves.toMatchObject({
      success: false,
      error: { code: "FORBIDDEN" },
    });

    expect(Token.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ customer: customerId })
    );
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("does not accept another customer's active token", async () => {
    Token.findOne.mockImplementation(async (filter) =>
      filter.customer === customerId ? null : { _id: "other-token-id" }
    );
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:join"])).resolves.toMatchObject({
      success: false,
      error: { code: "FORBIDDEN" },
    });

    expect(Token.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ customer: customerId })
    );
    expect(socket.join).not.toHaveBeenCalled();
  });

  test.each([
    ["assigned staff", "staff", true],
    ["unassigned staff", "staff", false],
    ["organization owner", "admin", true],
    ["admin from another organization", "admin", false],
  ])(
    "%s authorization uses the shared queue helper",
    async (_description, role, allowed) => {
      canManageQueue.mockResolvedValue(allowed);
      const user = { userId: "staff-or-admin-id", role };
      const { socket, handlers } = createSocket(user);

      const response = await invoke(handlers["queue:join"]);

      expect(canManageQueue).toHaveBeenCalledWith(queue, user);
      expect(Token.findOne).not.toHaveBeenCalled();
      expect(response.success).toBe(allowed);
      expect(socket.join).toHaveBeenCalledTimes(allowed ? 1 : 0);
    }
  );

  test("rejects invalid IDs without querying MongoDB", async () => {
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:join"], "not-an-object-id")).resolves
      .toMatchObject({
        success: false,
        error: { code: "INVALID_QUEUE_ID" },
      });

    expect(Queue.findById).not.toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("rejects missing queues", async () => {
    Queue.findById.mockResolvedValue(null);
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:join"])).resolves.toMatchObject({
      success: false,
      error: { code: "QUEUE_NOT_FOUND" },
    });

    expect(Token.findOne).not.toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("returns a safe error when MongoDB fails", async () => {
    Queue.findById.mockRejectedValue(new Error("Database unavailable"));
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:join"])).resolves.toEqual({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to join queue",
      },
    });

    expect(socket.join).not.toHaveBeenCalled();
  });

  test("leaves only the server-constructed queue room", async () => {
    const { socket, handlers } = createSocket({
      userId: customerId,
      role: "customer",
    });

    await expect(invoke(handlers["queue:leave"])).resolves.toEqual({
      success: true,
    });
    expect(socket.leave).toHaveBeenCalledWith(`queue_${queueId}`);
    expect(Queue.findById).not.toHaveBeenCalled();
  });
});

describe("Socket.IO organization rooms", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Organization.findById.mockResolvedValue(organization);
    canManageOrganization.mockResolvedValue(false);
  });

  test("allows an organization owner to join the canonical organization room", async () => {
    canManageOrganization.mockResolvedValue(true);
    const user = { userId: ownerId, role: "admin" };
    const { socket, handlers } = createSocket(
      user,
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(
        handlers["organization:join"],
        organizationId.toUpperCase()
      )
    ).resolves.toEqual({ success: true });

    expect(Organization.findById).toHaveBeenCalledWith(organizationId);
    expect(canManageOrganization).toHaveBeenCalledWith(organizationId, user);
    expect(socket.join).toHaveBeenCalledWith(`organization_${organizationId}`);
  });

  test("allows assigned staff to join their organization room", async () => {
    canManageOrganization.mockResolvedValue(true);
    const user = { userId: staffId, role: "staff" };
    const { socket, handlers } = createSocket(
      user,
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(handlers["organization:join"])
    ).resolves.toEqual({ success: true });

    expect(canManageOrganization).toHaveBeenCalledWith(organizationId, user);
    expect(socket.join).toHaveBeenCalledWith(`organization_${organizationId}`);
  });

  test.each([
    ["unassigned staff", { userId: customerId, role: "staff" }],
    ["another organization's admin", { userId: customerId, role: "admin" }],
    ["customer", { userId: customerId, role: "customer" }],
  ])("rejects %s from joining", async (_description, user) => {
    const { socket, handlers } = createSocket(
      user,
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(handlers["organization:join"])
    ).resolves.toMatchObject({
      success: false,
      error: { code: "FORBIDDEN" },
    });

    expect(canManageOrganization).toHaveBeenCalledWith(organizationId, user);
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("rejects an inactive organization", async () => {
    Organization.findById.mockResolvedValue({
      ...organization,
      isActive: false,
    });
    const { socket, handlers } = createSocket(
      { userId: ownerId, role: "admin" },
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(handlers["organization:join"])
    ).resolves.toMatchObject({
      success: false,
      error: { code: "ORGANIZATION_INACTIVE" },
    });

    expect(canManageOrganization).not.toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("rejects an invalid organization ID without querying MongoDB", async () => {
    const { socket, handlers } = createSocket(
      { userId: ownerId, role: "admin" },
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(handlers["organization:join"], "not-an-object-id")
    ).resolves.toMatchObject({
      success: false,
      error: { code: "INVALID_ORGANIZATION_ID" },
    });

    expect(Organization.findById).not.toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("rejects a missing organization", async () => {
    Organization.findById.mockResolvedValue(null);
    const { socket, handlers } = createSocket(
      { userId: ownerId, role: "admin" },
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(handlers["organization:join"])
    ).resolves.toMatchObject({
      success: false,
      error: { code: "ORGANIZATION_NOT_FOUND" },
    });

    expect(canManageOrganization).not.toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  test("returns a safe error when MongoDB fails", async () => {
    Organization.findById.mockRejectedValue(
      new Error("Database unavailable")
    );
    const { socket, handlers } = createSocket(
      { userId: ownerId, role: "admin" },
      registerOrganizationSocketHandlers
    );

    await expect(
      invokeOrganization(handlers["organization:join"])
    ).resolves.toEqual({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to join organization",
      },
    });

    expect(socket.join).not.toHaveBeenCalled();
  });

  test("allows an authorized user to leave their organization room", async () => {
    const user = { userId: ownerId, role: "admin" };
    const { socket, handlers } = createSocket(
      user,
      registerOrganizationSocketHandlers
    );
    socket.rooms.add(`organization_${organizationId}`);

    await expect(
      invokeOrganization(handlers["organization:leave"])
    ).resolves.toEqual({ success: true });

    expect(Organization.findById).not.toHaveBeenCalled();
    expect(canManageOrganization).not.toHaveBeenCalled();
    expect(socket.leave).toHaveBeenCalledWith(
      `organization_${organizationId}`
    );
  });

  test("does not allow an unauthorized user to join or leave an organization room", async () => {
    const { socket, handlers } = createSocket(
      { userId: customerId, role: "customer" },
      registerOrganizationSocketHandlers
    );
    socket.rooms.add("organization_64b64c6faad3e2d27cb1a129");

    await expect(
      invokeOrganization(handlers["organization:join"])
    ).resolves.toMatchObject({
      success: false,
      error: { code: "FORBIDDEN" },
    });
    await expect(
      invokeOrganization(handlers["organization:leave"])
    ).resolves.toMatchObject({
      success: false,
      error: { code: "FORBIDDEN" },
    });

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.leave).not.toHaveBeenCalled();
  });

  test("cannot leave a different organization room that the socket belongs to", async () => {
    const { socket, handlers } = createSocket(
      { userId: ownerId, role: "admin" },
      registerOrganizationSocketHandlers
    );
    socket.rooms.add("organization_64b64c6faad3e2d27cb1a129");

    await expect(
      invokeOrganization(handlers["organization:leave"])
    ).resolves.toMatchObject({
      success: false,
      error: { code: "FORBIDDEN" },
    });

    expect(socket.leave).not.toHaveBeenCalled();
  });
});
