import { describe, expect, it } from "vitest";
import { clipboardSuggestion, linksIn } from "./clipboard";

describe("clipboard links", () => {
  it("finds links in any text", () => {
    expect(linksIn("look: https://youtu.be/abc, and (https://www.youtube.com/watch?v=x&t=1).")).toEqual([
      "https://youtu.be/abc",
      "https://www.youtube.com/watch?v=x&t=1",
    ]);
    expect(linksIn("no links here")).toEqual([]);
    expect(linksIn("https://a.com/1\nhttps://a.com/1")).toEqual(["https://a.com/1"]);
  });

  it("suggests only new, unhandled links", () => {
    const clip = "https://youtu.be/abc";
    expect(clipboardSuggestion(clip, "", null)).toEqual([clip]);
    expect(clipboardSuggestion(clip, "", clip)).toEqual([]);
    expect(clipboardSuggestion(clip, "https://youtu.be/abc\n", null)).toEqual([]);
    expect(clipboardSuggestion("just text", "", null)).toEqual([]);
  });
});
