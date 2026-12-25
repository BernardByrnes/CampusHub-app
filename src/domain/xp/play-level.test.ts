import { describe, expect, it } from "vitest";
import { provisionalPlayLevel } from "./play-level";

describe("provisional private Play levels", () => {
  it.each([[0,1,50],[49,1,1],[50,2,100],[149,2,1],[150,3,150],[300,4,300],[600,5,null],[601,5,null]])("maps %i XP to provisional level %i", (xp, level, remaining) => {
    expect(provisionalPlayLevel(xp)).toMatchObject({ level, remaining });
  });
  it("rejects non-integer inputs, and does not claim earned or durable levels", () => {
    expect(provisionalPlayLevel(NaN)).toBeNull();
    expect(provisionalPlayLevel(2.5)).toBeNull();
    expect(provisionalPlayLevel(-5)).toMatchObject({level:1,remaining:50});
  });
});
