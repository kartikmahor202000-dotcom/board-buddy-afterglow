import { describe, expect, it } from "vitest";
import { positionAtIndex, positionBetween } from "@/lib/positions";

describe("task ordering", () => {
  it("places a task between its neighbours", () => {
    const p = positionBetween(1000, 2000);
    expect(p).toBeGreaterThan(1000);
    expect(p).toBeLessThan(2000);
  });

  it("places a task first, last and in an empty list", () => {
    expect(positionAtIndex([1000, 2000], 0)).toBeLessThan(1000);
    expect(positionAtIndex([1000, 2000], 2)).toBeGreaterThan(2000);
    expect(positionAtIndex([1000, 2000], 99)).toBeGreaterThan(2000);
    expect(Number.isFinite(positionAtIndex([], 0))).toBe(true);
  });
});
