import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as contractors } from "@/app/api/hq/contractors/route";
import { GET as contractor } from "@/app/api/hq/contractors/[id]/route";
import { GET as summary } from "@/app/api/hq/summary/route";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    claim: { count: vi.fn() },
    person: { findMany: vi.fn(), findUnique: vi.fn() },
  },
}));

const auth = "Bearer box-test-secret";
const args = { params: { id: "person-1" } };
const selection = { id: true, name: true, company: true };

function request(authorization?: string) {
  return new Request("http://localhost/api/hq/summary", {
    headers: authorization ? { authorization } : {},
  });
}

describe("HQ source routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("HQ_INTEGRATION_TOKEN", "box-test-secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("fails closed without a configured bearer and never runs a query", async () => {
    for (const header of [undefined, "box-test-secret", "Bearer other"]) {
      expect((await summary(request(header))).status).toBe(401);
      expect((await contractors(request(header))).status).toBe(401);
      expect((await contractor(request(header), args)).status).toBe(401);
    }
    vi.stubEnv("HQ_INTEGRATION_TOKEN", "");
    const response = await summary(request(auth));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(prisma.claim.count).not.toHaveBeenCalled();
    expect(prisma.person.findMany).not.toHaveBeenCalled();
    expect(prisma.person.findUnique).not.toHaveBeenCalled();
  });

  it("counts active non-terminal claims without loading claim details", async () => {
    vi.mocked(prisma.claim.count).mockResolvedValue(17);
    const response = await summary(request(auth));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ open: 17 });
    expect(prisma.claim.count).toHaveBeenCalledWith({
      where: { isArchived: false, status: { notIn: ["SETTLED", "CLOSED", "DENIED"] } },
    });
  });

  it("returns a bounded projection from the People directory's contractor category", async () => {
    vi.mocked(prisma.person.findMany).mockResolvedValue([
      { id: "person-1", name: "Ada Example", company: "Example Co", email: "not-shared@example.com" },
      { id: "person-2", name: "Pat Example", company: null },
    ] as Awaited<ReturnType<typeof prisma.person.findMany>>);

    const response = await contractors(request(auth));
    expect(await response.json()).toEqual({
      items: [
        { id: "person-1", name: "Ada Example", brand: "Example Co" },
        { id: "person-2", name: "Pat Example", brand: null },
      ],
    });
    expect(prisma.person.findMany).toHaveBeenCalledWith({
      where: { role: "CONTRACTOR" },
      select: selection,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 200,
    });
  });

  it("rechecks contractor classification for detail and returns 404 when outside scope", async () => {
    vi.mocked(prisma.person.findUnique)
      .mockResolvedValueOnce({ id: "person-1", name: "Ada Example", company: null } as Awaited<
        ReturnType<typeof prisma.person.findUnique>
      >)
      .mockResolvedValueOnce(null);

    const response = await contractor(request(auth), args);
    expect(await response.json()).toEqual({ id: "person-1", name: "Ada Example", brand: null });
    expect(prisma.person.findUnique).toHaveBeenCalledWith({
      where: { id: "person-1", role: "CONTRACTOR" },
      select: selection,
    });
    const notFound = await contractor(request(auth), args);
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("cache-control")).toBe("no-store");
  });
});
