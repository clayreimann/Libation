import { describe, expect, it } from "vitest";
import { audibleUrl } from "./filters";

describe("audibleUrl", () => {
  it("maps locale names to store domains", () => {
    expect(audibleUrl("uk", "B0")).toBe("https://www.audible.co.uk/pd/B0");
    expect(audibleUrl("germany", "B0")).toBe("https://www.audible.de/pd/B0");
    expect(audibleUrl("mars", "B0")).toBe("https://www.audible.com/pd/B0");
  });
});
