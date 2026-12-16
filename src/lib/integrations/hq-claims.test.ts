import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as list } from "@/app/api/hq/claims/route";
import { GET as detail } from "@/app/api/hq/claims/[id]/route";
import { hqClaim, policyLast4, type HqClaimRow } from "@/lib/integrations/hq-claims";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: { claim: { findMany: vi.fn(), findFirst: vi.fn() } },
}));

const auth = "Bearer box-test-secret";
const args = { params: { id: "claim-1" } };

function request(path: string, authorization?: string) {
  return new Request(`http://localhost${path}`, { headers: authorization ? { authorization } : {} });
}

const row = {
  id: "claim-1",
  claimNumber: "BL-26-0007",
  insurerClaimNumber: " CAR-99 ",
  status: "NEGOTIATING",
  lossType: "WATER",
  moldObserved: true,
  dateOfLoss: new Date("2026-10-03T00:00:00Z"),
  createdAt: new Date("2026-10-05T13:30:00Z"),
  propertyAddress: "1 Example Way",
  zipCode: "33156",
  county: "Miami-Dade",
  carrierName: "Example Mutual",
  policyNumber: "HO 1234 5678",
  estimatedValue: { toString: () => "48250.50" },
  contingencyFeePercent: { toString: () => "20.00" },
  scheduledAppointmentDate: new Date("2026-12-18T00:00:00Z"),
  lossInspectedDate: null,
  assignedAdjuster: { name: "Alex Adjuster" },
  claimants: [{ firstName: "Pat", lastName: "Example" }],
  tasks: [{ title: "Send demand package", dueDate: new Date("2026-12-20T00:00:00Z") }],
  auditEvents: [{ summary: "Status changed", createdAt: new Date("2026-12-14T15:00:00Z") }],
  _count: { documents: 4 },
} as unknown as HqClaimRow;

describe("HQ claim routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("HQ_INTEGRATION_TOKEN", "box-test-secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("fail closed without the bearer and never query", async () => {
    for (const header of [undefined, "box-test-secret", "Bearer other"]) {
      expect((await list(request("/api/hq/claims", header))).status).toBe(401);
      expect((await detail(request("/api/hq/claims/claim-1", header), args)).status).toBe(401);
      expect((await detail(request("/api/hq/claims/claim-1?reveal=policy", header), args)).status).toBe(401);
    }
    expect(prisma.claim.findMany).not.toHaveBeenCalled();
    expect(prisma.claim.findFirst).not.toHaveBeenCalled();
  });

  it("lists a bounded, non-archived projection", async () => {
    vi.mocked(prisma.claim.findMany).mockResolvedValue([row] as never);
    const response = await list(request("/api/hq/claims", auth));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.items).toHaveLength(1);
    const call = vi.mocked(prisma.claim.findMany).mock.calls[0]![0]!;
    expect(call.where).toEqual({ isArchived: false });
    expect(call.take).toBe(300);
  });

  it("never selects contact details, notes, or the full policy number into the list payload", async () => {
    vi.mocked(prisma.claim.findMany).mockResolvedValue([row] as never);
    await list(request("/api/hq/claims", auth));
    const select = vi.mocked(prisma.claim.findMany).mock.calls[0]![0]!.select as Record<string, unknown>;
    for (const forbidden of ["notes", "emails", "contacts", "deskExaminerEmail", "lossDescription"])
      expect(select).not.toHaveProperty(forbidden);
    expect(select.claimants).toMatchObject({ select: { firstName: true, lastName: true } });
  });

  it("returns the last five timeline events", async () => {
    vi.mocked(prisma.claim.findFirst).mockResolvedValue({
      id: "claim-1",
      auditEvents: [{ action: "STATUS", summary: "Status changed", createdAt: new Date("2026-12-14T15:00:00Z") }],
    } as never);
    const body = await (await detail(request("/api/hq/claims/claim-1", auth), args)).json();
    expect(body).toEqual({
      id: "claim-1",
      timeline: [{ action: "STATUS", summary: "Status changed", at: "2026-12-14T15:00:00.000Z" }],
    });
    expect(vi.mocked(prisma.claim.findFirst).mock.calls[0]![0]!.select).toMatchObject({
      auditEvents: { take: 5 },
    });
  });

  it("reveals only the policy number, and only when asked", async () => {
    vi.mocked(prisma.claim.findFirst).mockResolvedValue({ policyNumber: " HO 1234 5678 " } as never);
    const body = await (await detail(request("/api/hq/claims/claim-1?reveal=policy", auth), args)).json();
    expect(body).toEqual({ policyNumber: "HO 1234 5678" });
    expect(vi.mocked(prisma.claim.findFirst).mock.calls[0]![0]!.select).toEqual({ policyNumber: true });
  });

  it("rejects unknown reveal targets and unknown claims", async () => {
    expect((await detail(request("/api/hq/claims/claim-1?reveal=email", auth), args)).status).toBe(400);
    vi.mocked(prisma.claim.findFirst).mockResolvedValue(null);
    expect((await detail(request("/api/hq/claims/claim-1", auth), args)).status).toBe(404);
    expect((await detail(request("/api/hq/claims/claim-1?reveal=policy", auth), args)).status).toBe(404);
  });
});

describe("hqClaim projection", () => {
  it("masks the policy number to its last four characters", () => {
    expect(policyLast4("HO 1234 5678")).toBe("5678");
    expect(policyLast4("  ")).toBeNull();
    expect(policyLast4(null)).toBeNull();
  });

  it("maps a claim row without leaking the full policy number", () => {
    const claim = hqClaim(row);
    expect(claim).toMatchObject({
      id: "claim-1",
      claimNumber: "BL-26-0007",
      insurerClaimNumber: "CAR-99",
      insured: "Pat Example",
      policyLast4: "5678",
      estimatedValue: 48250.5,
      feePercent: 20,
      documentCount: 4,
      dateOfLoss: "2026-10-03",
      appointmentDate: "2026-12-18",
      inspectedDate: null,
      nextAction: { title: "Send demand package", dueDate: "2026-12-20" },
      assignedAdjuster: "Alex Adjuster",
      moldObserved: true,
    });
    expect(JSON.stringify(claim)).not.toContain("1234");
  });

  it("tolerates a claim with no claimant, task, activity, or adjuster", () => {
    const claim = hqClaim({
      ...row,
      claimants: [],
      tasks: [],
      auditEvents: [],
      assignedAdjuster: null,
      estimatedValue: null,
      policyNumber: null,
    } as unknown as HqClaimRow);
    expect(claim).toMatchObject({
      insured: null,
      nextAction: null,
      lastActivity: null,
      assignedAdjuster: null,
      estimatedValue: null,
      policyLast4: null,
    });
  });
});
