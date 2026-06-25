import { describe, expect, it } from "vitest";
import { resolveZoneForState } from "@/modules/shipping/zoneResolver";

describe("resolveZoneForState (knowledge-base doc §4.3.0)", () => {
  it("same state as a warehouse -> Zone A", () => {
    expect(resolveZoneForState("Maharashtra")).toEqual({ zone: "A", nearestWarehouse: "Mumbai" });
    expect(resolveZoneForState("Delhi")).toEqual({ zone: "A", nearestWarehouse: "Delhi" });
  });

  it("is case/whitespace insensitive", () => {
    expect(resolveZoneForState("  maharashtra ")).toEqual({ zone: "A", nearestWarehouse: "Mumbai" });
  });

  it("neighboring states -> Zone B, nearest warehouse matches", () => {
    expect(resolveZoneForState("Gujarat")).toEqual({ zone: "B", nearestWarehouse: "Mumbai" });
    expect(resolveZoneForState("Karnataka")).toEqual({ zone: "B", nearestWarehouse: "Mumbai" });
    expect(resolveZoneForState("Haryana")).toEqual({ zone: "B", nearestWarehouse: "Delhi" });
    expect(resolveZoneForState("Uttar Pradesh")).toEqual({ zone: "B", nearestWarehouse: "Delhi" });
  });

  it("everywhere else -> Zone C, with a rough nearest-warehouse split", () => {
    expect(resolveZoneForState("Tamil Nadu")).toEqual({ zone: "C", nearestWarehouse: "Mumbai" });
    expect(resolveZoneForState("West Bengal")).toEqual({ zone: "C", nearestWarehouse: "Delhi" });
  });

  it("unrecognized state name falls back to Zone C / Delhi rather than throwing", () => {
    expect(resolveZoneForState("Nowhereland")).toEqual({ zone: "C", nearestWarehouse: "Delhi" });
  });
});
