import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { FulfillmentMethod, PaymentStatus } from "../../src/lib/types";

// Route tests exercise HTTP behavior (status codes, the error envelope,
// auth enforcement) against the real Express app — but never a real
// database, and never a real PayPal API call. The repository layer and
// the PayPal client are both mocked here the same way a unit test mocks
// any I/O boundary; what's under test is routing/validation/auth wiring,
// which is exactly what a route test should cover per
// specs/ENGINEERING_RULES.md "Testing bar."
const products = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    slug: "cookies",
    name: "Cookies",
    description: "desc",
    priceCents: 2200,
    category: "Cookies",
    imageUrl: null,
    allergens: "",
    ingredients: "",
    netWeight: "",
    isActive: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];

const fakeOrder = {
  id: "22222222-2222-2222-2222-222222222222",
  customerName: "Jane Baker",
  customerEmail: "jane@example.com",
  customerPhone: "555-123-4567",
  fulfillmentMethod: "PICKUP" as FulfillmentMethod,
  fulfillmentAddress: null,
  requestedDate: "2099-01-05",
  notes: null,
  status: "PENDING" as const,
  subtotalCents: 2200,
  deliveryFeeCents: 0,
  totalCents: 2200,
  paymentMethod: "MANUAL" as "MANUAL" | "PAYPAL",
  paymentStatus: "UNPAID" as PaymentStatus,
  paypalOrderId: null as string | null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  items: [
    {
      id: "33333333-3333-3333-3333-333333333333",
      orderId: "22222222-2222-2222-2222-222222222222",
      productId: products[0].id,
      quantity: 1,
      unitPriceCents: 2200,
      product: products[0],
    },
  ],
};

vi.mock("../../src/lib/repositories/products", () => ({
  findProductsByIds: vi.fn(async (ids: string[]) =>
    products.filter((p) => ids.includes(p.id))
  ),
  listActiveProducts: vi.fn(async () => products),
}));

const setOrderPaymentMethod = vi.fn(async (_id: string, _method: string) => {});
const setOrderPayPalOrderId = vi.fn(async (_id: string, _paypalOrderId: string) => {});
const markOrderPaid = vi.fn(async (id: string, paypalOrderId: string) =>
  id === fakeOrder.id
    ? { ...fakeOrder, status: "CONFIRMED", paymentStatus: "PAID", paypalOrderId }
    : null
);
const createOrder = vi.fn(async (_input: { deliveryFeeCents: number }) => ({ ...fakeOrder }));
const getOrderById = vi.fn(async (id: string) => (id === fakeOrder.id ? fakeOrder : null));

vi.mock("../../src/lib/repositories/orders", () => ({
  createOrder: (...args: [{ deliveryFeeCents: number }]) => createOrder(...args),
  getOrderById: (...args: [string]) => getOrderById(...args),
  listOrders: vi.fn(async () => [fakeOrder]),
  updateOrderStatus: vi.fn(async (id: string, status: string) =>
    id === fakeOrder.id ? { ...fakeOrder, status } : null
  ),
  setOrderPaymentMethod: (...args: [string, string]) => setOrderPaymentMethod(...args),
  setOrderPayPalOrderId: (...args: [string, string]) => setOrderPayPalOrderId(...args),
  markOrderPaid: (...args: [string, string]) => markOrderPaid(...args),
}));

const createPayPalOrder = vi.fn(async (_amountCents: number, _orderId: string) => "PAYPAL-ORDER-ID");
const capturePayPalOrder = vi.fn(async (_paypalOrderId: string) => ({ captured: true, paypalOrderId: "PAYPAL-ORDER-ID" }));
const getPayPalOrder = vi.fn(
  async (_paypalOrderId: string): Promise<{ referenceId: string | null; amountCents: number | null } | null> => null
);

vi.mock("../../src/lib/paypal", () => ({
  createPayPalOrder: (...args: [number, string]) => createPayPalOrder(...args),
  capturePayPalOrder: (...args: [string]) => capturePayPalOrder(...args),
  getPayPalOrder: (...args: [string]) => getPayPalOrder(...args),
}));

type TestAvailability = { startQuantity: number | null; ordered: number };
const emptyAvailability = () => new Map<string, TestAvailability>();

// POST /orders checks the requested date's remaining count (see
// src/lib/inventory.ts). An empty map means "nothing is capped," the
// case every other test in this file predates and still assumes.
const availabilityForDate = vi.fn(async (_date: string) => emptyAvailability());
vi.mock("../../src/lib/repositories/inventory", () => ({
  availabilityForDate: (...args: [string]) => availabilityForDate(...args),
}));

// Closed dates (holidays, vacations). Empty by default: no date is
// closed unless a test says so.
type TestClosure = { id: string; startDate: string; endDate: string; reason: string | null };
const closuresCovering = vi.fn(async (_date: string): Promise<TestClosure[]> => []);
vi.mock("../../src/lib/repositories/closures", () => ({
  closuresCovering: (...args: [string]) => closuresCovering(...args),
}));

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret-at-least-16-chars-long";
});

const sendNewOrderNotification = vi.fn(async (_order: unknown) => {});
vi.mock("../../src/lib/email", () => ({
  sendOrderReceivedEmail: vi.fn(async () => {}),
  sendPaymentConfirmedEmail: vi.fn(async () => {}),
  sendNewOrderNotification: (...args: [unknown]) => sendNewOrderNotification(...args),
}));

beforeEach(() => {
  sendNewOrderNotification.mockClear();
  getOrderById.mockClear();
  createOrder.mockClear();
  getOrderById.mockImplementation(async (id: string) => (id === fakeOrder.id ? fakeOrder : null));
  createPayPalOrder.mockClear();
  capturePayPalOrder.mockClear();
  capturePayPalOrder.mockResolvedValue({ captured: true, paypalOrderId: "PAYPAL-ORDER-ID" });
  availabilityForDate.mockClear();
  availabilityForDate.mockImplementation(async () => emptyAvailability());
  closuresCovering.mockClear();
  closuresCovering.mockImplementation(async () => []);
});

const { createApp } = await import("../../src/app");
const { issueAdminToken } = await import("../../src/lib/auth");

const productsRepo = await import("../../src/lib/repositories/products");
const { bakeryToday } = await import("../../src/lib/cart");

describe("new-order alert to the bakery", () => {
  const body = {
    customerName: "Jane Baker",
    customerEmail: "jane@example.com",
    customerPhone: "555-123-4567",
    fulfillmentMethod: "PICKUP",
    requestedDate: "2099-01-05",
    items: [{ productId: products[0].id, quantity: 1 }],
  };

  it("goes out when a pay-later order is placed", async () => {
    await request(createApp()).post("/orders").send(body);
    expect(sendNewOrderNotification).toHaveBeenCalledTimes(1);
  });

  it("waits for payment on a PayPal order", async () => {
    await request(createApp()).post("/orders").send({ ...body, paymentMethod: "PAYPAL" });
    expect(sendNewOrderNotification).not.toHaveBeenCalled();

    getOrderById.mockResolvedValueOnce({
      ...fakeOrder,
      paymentMethod: "PAYPAL",
      paypalOrderId: "PAYPAL-ORDER-ID",
    });
    await request(createApp())
      .post(`/orders/${fakeOrder.id}/capture-payment`)
      .send({ paypalOrderId: "PAYPAL-ORDER-ID" });
    expect(sendNewOrderNotification).toHaveBeenCalledTimes(1);
    expect(sendNewOrderNotification).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatus: "PAID", items: fakeOrder.items })
    );
  });
});

describe("POST /orders", () => {
  it("rejects a date the bakery is closed, before creating anything", async () => {
    closuresCovering.mockResolvedValueOnce([
      { id: "c1", startDate: "2099-11-26", endDate: "2099-11-27", reason: "Thanksgiving" },
    ]);
    const res = await request(createApp())
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555-123-4567",
        fulfillmentMethod: "PICKUP",
        requestedDate: "2099-11-26",
        items: [{ productId: products[0].id, quantity: 1 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.errors[0]).toMatch(/closed on Thu, Nov 26 \(Thanksgiving\)/);
    expect(closuresCovering).toHaveBeenCalledWith("2099-11-26");
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("rejects a sold-out item for today but accepts it for a later date", async () => {
    const soldOut = [{ ...products[0], soldOutOn: bakeryToday(), soldOutToday: true }];
    const order = (requestedDate: string) =>
      request(createApp())
        .post("/orders")
        .send({
          customerName: "Jane Baker",
          customerEmail: "jane@example.com",
          customerPhone: "555-123-4567",
          fulfillmentMethod: "LOCAL_DELIVERY",
          fulfillmentAddress: "123 Main St, San Diego, CA 92108",
          requestedDate,
          items: [{ productId: products[0].id, quantity: 1 }],
        });

    vi.mocked(productsRepo.findProductsByIds).mockResolvedValueOnce(soldOut as never);
    const today = await order(bakeryToday());
    expect(today.status).toBe(400);
    expect(today.body.errors).toEqual([
      "Cookies is sold out for today. Please pick tomorrow or later.",
    ]);

    vi.mocked(productsRepo.findProductsByIds).mockResolvedValueOnce(soldOut as never);
    expect((await order("2099-01-05")).status).toBe(201);
  });

  it("stores the phone number as (###) ###-####", async () => {
    await request(createApp())
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555.123.4567",
        fulfillmentMethod: "PICKUP",
        requestedDate: "2099-01-05",
        items: [{ productId: products[0].id, quantity: 1 }],
      });
    expect(createOrder.mock.calls.at(-1)?.[0]).toMatchObject({ customerPhone: "(555) 123-4567" });
  });

  it("creates an order for a well-formed request", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555-123-4567",
        fulfillmentMethod: "PICKUP",
        requestedDate: "2099-01-05",
        items: [{ productId: products[0].id, quantity: 1 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.order.id).toBe(fakeOrder.id);
    expect(res.body.order.paymentMethod).toBe("MANUAL");
  });

  it("computes the local-delivery fee server-side from its own subtotal", async () => {
    const app = createApp();
    const delivery = (quantity: number) =>
      request(app)
        .post("/orders")
        .send({
          customerName: "Jane Baker",
          customerEmail: "jane@example.com",
          customerPhone: "555-123-4567",
          fulfillmentMethod: "LOCAL_DELIVERY",
          fulfillmentAddress: "123 Main St, San Diego, CA 92108",
          requestedDate: "2099-01-05",
          items: [{ productId: products[0].id, quantity }],
          // Anything the client sends about fees must be ignored.
          deliveryFeeCents: 0,
        });

    // 1 x $22.00 is under the $25 threshold: fee applies.
    expect((await delivery(1)).status).toBe(201);
    expect(createOrder).toHaveBeenLastCalledWith(expect.objectContaining({ deliveryFeeCents: 300 }));

    // 2 x $22.00 clears it: free delivery.
    expect((await delivery(2)).status).toBe(201);
    expect(createOrder).toHaveBeenLastCalledWith(expect.objectContaining({ deliveryFeeCents: 0 }));
  });

  it.each(["2099-02-30", "2099-13-01"])(
    "400s on the impossible date %s, before touching the database",
    async (requestedDate) => {
      const res = await request(createApp())
        .post("/orders")
        .send({
          customerName: "Jane Baker",
          customerEmail: "jane@example.com",
          customerPhone: "555-123-4567",
          fulfillmentMethod: "PICKUP",
          requestedDate,
          items: [{ productId: products[0].id, quantity: 1 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual(["Requested date is invalid."]);
      expect(closuresCovering).not.toHaveBeenCalled();
      expect(createOrder).not.toHaveBeenCalled();
    }
  );

  it("returns the standard error envelope for an empty cart", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555-123-4567",
        fulfillmentMethod: "PICKUP",
        requestedDate: "2099-01-05",
        items: [],
      });

    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  it("rejects an order referencing an unknown product", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555-123-4567",
        fulfillmentMethod: "PICKUP",
        requestedDate: "2099-01-05",
        items: [{ productId: "does-not-exist", quantity: 1 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.errors[0]).toMatch(/no longer available/);
  });

  it("marks the order PAYPAL when the buyer chose to pay online", async () => {
    const app = createApp();
    const res = await request(app)
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555-123-4567",
        fulfillmentMethod: "PICKUP",
        requestedDate: "2099-01-05",
        items: [{ productId: products[0].id, quantity: 1 }],
        paymentMethod: "PAYPAL",
      });

    expect(res.status).toBe(201);
    expect(res.body.order.paymentMethod).toBe("PAYPAL");
    expect(setOrderPaymentMethod).toHaveBeenCalledWith(fakeOrder.id, "PAYPAL");
  });
});

describe("GET /orders/:id", () => {
  it("returns the order when found", async () => {
    const app = createApp();
    const res = await request(app).get(`/orders/${fakeOrder.id}`);
    expect(res.status).toBe(200);
    expect(res.body.order.id).toBe(fakeOrder.id);
  });

  it("404s with the standard envelope when not found", async () => {
    const app = createApp();
    const res = await request(app).get("/orders/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ errors: expect.any(Array) });
  });
});

describe("GET /orders (admin)", () => {
  it("401s without a bearer token", async () => {
    const app = createApp();
    const res = await request(app).get("/orders");
    expect(res.status).toBe(401);
  });

  it("401s with a garbage token", async () => {
    const app = createApp();
    const res = await request(app).get("/orders").set("Authorization", "Bearer garbage");
    expect(res.status).toBe(401);
  });

  it("returns orders with a valid admin token", async () => {
    const app = createApp();
    const token = issueAdminToken();
    const res = await request(app).get("/orders").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.orders).toHaveLength(1);
  });
});

describe("PATCH /orders/:id/status (admin)", () => {
  it("401s without a token", async () => {
    const app = createApp();
    const res = await request(app).patch(`/orders/${fakeOrder.id}/status`).send({ status: "CONFIRMED" });
    expect(res.status).toBe(401);
  });

  it("updates status with a valid token", async () => {
    const app = createApp();
    const token = issueAdminToken();
    const res = await request(app)
      .patch(`/orders/${fakeOrder.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "CONFIRMED" });

    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe("CONFIRMED");
  });

  it("400s on an invalid status even with a valid token", async () => {
    const app = createApp();
    const token = issueAdminToken();
    const res = await request(app)
      .patch(`/orders/${fakeOrder.id}/status`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "NOT_A_REAL_STATUS" });

    expect(res.status).toBe(400);
  });
});

describe("POST /orders/:id/paypal-order", () => {
  it("creates a PayPal order sized to the order's own total", async () => {
    const app = createApp();
    const res = await request(app).post(`/orders/${fakeOrder.id}/paypal-order`).send();

    expect(res.status).toBe(200);
    expect(res.body.paypalOrderId).toBe("PAYPAL-ORDER-ID");
    expect(createPayPalOrder).toHaveBeenCalledWith(fakeOrder.totalCents, fakeOrder.id);
  });

  it("includes the stored delivery fee in the PayPal amount", async () => {
    getOrderById.mockResolvedValueOnce({
      ...fakeOrder,
      fulfillmentMethod: "LOCAL_DELIVERY",
      deliveryFeeCents: 300,
      totalCents: 2500,
    });
    const app = createApp();
    const res = await request(app).post(`/orders/${fakeOrder.id}/paypal-order`).send();

    expect(res.status).toBe(200);
    expect(createPayPalOrder).toHaveBeenCalledWith(2500, fakeOrder.id);
  });

  it("404s for an order that doesn't exist", async () => {
    const app = createApp();
    const res = await request(app).post("/orders/does-not-exist/paypal-order").send();
    expect(res.status).toBe(404);
  });

  it("400s if the order is already paid", async () => {
    getOrderById.mockResolvedValueOnce({ ...fakeOrder, paymentStatus: "PAID" });
    const app = createApp();
    const res = await request(app).post(`/orders/${fakeOrder.id}/paypal-order`).send();
    expect(res.status).toBe(400);
  });
});

describe("POST /orders/:id/capture-payment", () => {
  it("captures payment and returns the updated, CONFIRMED order", async () => {
    getOrderById.mockResolvedValueOnce({ ...fakeOrder, paypalOrderId: "PAYPAL-ORDER-ID" });
    const app = createApp();
    const res = await request(app)
      .post(`/orders/${fakeOrder.id}/capture-payment`)
      .send({ paypalOrderId: "PAYPAL-ORDER-ID" });

    expect(res.status).toBe(200);
    expect(res.body.order.paymentStatus).toBe("PAID");
    expect(res.body.order.status).toBe("CONFIRMED");
  });

  it("400s when the PayPal order id doesn't match this order's", async () => {
    getOrderById.mockResolvedValueOnce({ ...fakeOrder, paypalOrderId: "SOME-OTHER-ID" });
    const app = createApp();
    const res = await request(app)
      .post(`/orders/${fakeOrder.id}/capture-payment`)
      .send({ paypalOrderId: "PAYPAL-ORDER-ID" });

    expect(res.status).toBe(400);
  });

  it("captures an earlier PayPal order that PayPal confirms we made for this order and total", async () => {
    getOrderById.mockResolvedValueOnce({ ...fakeOrder, paypalOrderId: "NEWER-PAYPAL-ID" });
    getPayPalOrder.mockResolvedValueOnce({ referenceId: fakeOrder.id, amountCents: fakeOrder.totalCents });
    const res = await request(createApp())
      .post(`/orders/${fakeOrder.id}/capture-payment`)
      .send({ paypalOrderId: "PAYPAL-ORDER-ID" });

    expect(res.status).toBe(200);
    expect(capturePayPalOrder).toHaveBeenCalledWith("PAYPAL-ORDER-ID");
  });

  it("400s for a PayPal order made for a different order or amount", async () => {
    for (const other of [
      { referenceId: "someone-elses-order", amountCents: fakeOrder.totalCents },
      { referenceId: fakeOrder.id, amountCents: 1 },
    ]) {
      getOrderById.mockResolvedValueOnce({ ...fakeOrder, paypalOrderId: "NEWER-PAYPAL-ID" });
      getPayPalOrder.mockResolvedValueOnce(other);
      const res = await request(createApp())
        .post(`/orders/${fakeOrder.id}/capture-payment`)
        .send({ paypalOrderId: "PAYPAL-ORDER-ID" });
      expect(res.status).toBe(400);
    }
    expect(capturePayPalOrder).not.toHaveBeenCalled();
  });

  it("400s when PayPal reports the capture wasn't completed", async () => {
    getOrderById.mockResolvedValueOnce({ ...fakeOrder, paypalOrderId: "PAYPAL-ORDER-ID" });
    capturePayPalOrder.mockResolvedValueOnce({ captured: false, paypalOrderId: "PAYPAL-ORDER-ID" });
    const app = createApp();
    const res = await request(app)
      .post(`/orders/${fakeOrder.id}/capture-payment`)
      .send({ paypalOrderId: "PAYPAL-ORDER-ID" });

    expect(res.status).toBe(400);
    expect(markOrderPaid).not.toHaveBeenCalled();
  });

  it("is idempotent for an order that's already been captured", async () => {
    getOrderById.mockResolvedValueOnce({
      ...fakeOrder,
      paypalOrderId: "PAYPAL-ORDER-ID",
      paymentStatus: "PAID",
    });
    const app = createApp();
    const res = await request(app)
      .post(`/orders/${fakeOrder.id}/capture-payment`)
      .send({ paypalOrderId: "PAYPAL-ORDER-ID" });

    expect(res.status).toBe(200);
    expect(capturePayPalOrder).not.toHaveBeenCalled();
  });
});

// The per-day starting quantities from
// docs/adr/0010-per-day-inventory.md, enforced here rather than only
// shown in the admin UI — the count is what stops overselling, so this
// is the test that matters for it.
describe("POST /orders — per-day capacity", () => {
  const order = (quantity: number, requestedDate = "2099-01-05") =>
    request(createApp())
      .post("/orders")
      .send({
        customerName: "Jane Baker",
        customerEmail: "jane@example.com",
        customerPhone: "555-123-4567",
        fulfillmentMethod: "PICKUP",
        requestedDate,
        items: [{ productId: products[0].id, quantity }],
      });

  const capped = (startQuantity: number | null, ordered: number) =>
    new Map<string, TestAvailability>([[products[0].id, { startQuantity, ordered }]]);

  it("rejects a cart asking for more than the date has left", async () => {
    availabilityForDate.mockResolvedValueOnce(capped(10, 8));
    const res = await order(3);
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      "Only 2 Cookies left for that date — you asked for 3. Please lower the quantity or pick another date.",
    ]);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("rejects it as sold out when the day is used up", async () => {
    availabilityForDate.mockResolvedValueOnce(capped(10, 10));
    const res = await order(1);
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([
      "Cookies is sold out for that date. Please pick another date.",
    ]);
  });

  it("accepts a cart that takes exactly what's left", async () => {
    availabilityForDate.mockResolvedValueOnce(capped(10, 8));
    expect((await order(2)).status).toBe(201);
  });

  it("checks the capacity of the date the customer asked for", async () => {
    await order(1, "2099-03-17");
    expect(availabilityForDate).toHaveBeenLastCalledWith("2099-03-17");
  });

  it("leaves an uncapped date unlimited", async () => {
    // The default mock: no rows in daily_inventory for that date.
    expect((await order(250)).status).toBe(201);
  });
});
