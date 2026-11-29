import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const CLOSURE_ID = "22222222-2222-2222-2222-222222222222";
const UNKNOWN = "99999999-9999-9999-9999-999999999999";

const listUpcomingClosures = vi.fn(async (_today: string) => [
  { id: CLOSURE_ID, startDate: "2099-12-24", endDate: "2099-12-26", reason: "Christmas" },
]);
const createClosure = vi.fn(
  async (input: { startDate: string; endDate: string; reason: string | null }) => ({
    id: CLOSURE_ID,
    ...input,
  })
);
const deleteClosure = vi.fn(async (id: string) => id === CLOSURE_ID);
const countOpenOrdersBetween = vi.fn(async (_s: string, _e: string) => 3);

vi.mock("../../src/lib/repositories/closures", () => ({
  listUpcomingClosures: (...a: [string]) => listUpcomingClosures(...a),
  createClosure: (...a: [{ startDate: string; endDate: string; reason: string | null }]) =>
    createClosure(...a),
  deleteClosure: (...a: [string]) => deleteClosure(...a),
  countOpenOrdersBetween: (...a: [string, string]) => countOpenOrdersBetween(...a),
}));

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret-at-least-16-chars-long";
});

beforeEach(() => {
  vi.clearAllMocks();
});

const { createApp } = await import("../../src/app");
const { issueAdminToken } = await import("../../src/lib/auth");
const { bakeryToday } = await import("../../src/lib/cart");

const auth = () => `Bearer ${issueAdminToken()}`;

describe("GET /closures", () => {
  it("is public and lists closures that haven't ended", async () => {
    const res = await request(createApp()).get("/closures");
    expect(res.status).toBe(200);
    expect(res.body.closures).toHaveLength(1);
    expect(listUpcomingClosures).toHaveBeenCalledWith(bakeryToday());
  });
});

describe("POST /closures", () => {
  const christmas = { startDate: "2099-12-24", endDate: "2099-12-26", reason: "Christmas" };

  it("requires an admin token", async () => {
    const res = await request(createApp()).post("/closures").send(christmas);
    expect(res.status).toBe(401);
    expect(createClosure).not.toHaveBeenCalled();
  });

  it("creates the closure and reports orders already on those dates", async () => {
    const res = await request(createApp())
      .post("/closures")
      .set("Authorization", auth())
      .send(christmas);

    expect(res.status).toBe(201);
    expect(res.body.closure).toMatchObject(christmas);
    expect(res.body.affectedOrders).toBe(3);
    expect(countOpenOrdersBetween).toHaveBeenCalledWith("2099-12-24", "2099-12-26");
  });

  it("stores a blank reason as null", async () => {
    await request(createApp())
      .post("/closures")
      .set("Authorization", auth())
      .send({ startDate: "2099-11-26", endDate: "2099-11-26", reason: "  " });
    expect(createClosure).toHaveBeenCalledWith({
      startDate: "2099-11-26",
      endDate: "2099-11-26",
      reason: null,
    });
  });

  it("rejects an end date before the start date", async () => {
    const res = await request(createApp())
      .post("/closures")
      .set("Authorization", auth())
      .send({ startDate: "2099-12-26", endDate: "2099-12-24" });
    expect(res.status).toBe(400);
    expect(createClosure).not.toHaveBeenCalled();
  });

  it("rejects dates that have already passed", async () => {
    const res = await request(createApp())
      .post("/closures")
      .set("Authorization", auth())
      .send({ startDate: "2001-01-01", endDate: "2001-01-02" });
    expect(res.status).toBe(400);
    expect(createClosure).not.toHaveBeenCalled();
  });

  it("rejects a date that isn't YYYY-MM-DD", async () => {
    const res = await request(createApp())
      .post("/closures")
      .set("Authorization", auth())
      .send({ startDate: "12/24/2099", endDate: "12/26/2099" });
    expect(res.status).toBe(400);
  });
});

describe("DELETE /closures/:id", () => {
  it("requires an admin token", async () => {
    const res = await request(createApp()).delete(`/closures/${CLOSURE_ID}`);
    expect(res.status).toBe(401);
  });

  it("deletes an existing closure", async () => {
    const res = await request(createApp())
      .delete(`/closures/${CLOSURE_ID}`)
      .set("Authorization", auth());
    expect(res.status).toBe(204);
    expect(deleteClosure).toHaveBeenCalledWith(CLOSURE_ID);
  });

  it("404s for an unknown closure", async () => {
    const res = await request(createApp())
      .delete(`/closures/${UNKNOWN}`)
      .set("Authorization", auth());
    expect(res.status).toBe(404);
  });
});
