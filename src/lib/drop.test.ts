import { describe, expect, it } from "vitest";
import { appendLinks, isLinkFile, linksFromDrop, urlFileLink } from "./drop";

describe("dropped links", () => {
  it("reads links dragged from a browser", () => {
    expect(linksFromDrop("# comment\r\nhttps://youtu.be/abc\r\n", "https://youtu.be/abc", [])).toEqual(["https://youtu.be/abc"]);
    // Plain text only (e.g. selected text with links in it).
    expect(linksFromDrop("", "watch https://youtu.be/a and https://youtu.be/b", [])).toEqual(["https://youtu.be/a", "https://youtu.be/b"]);
  });

  it("reads .txt files and Windows internet shortcuts", () => {
    const shortcut = "[{000214A0-0000-0000-C000-000000000046}]\r\nProp3=19,11\r\n[InternetShortcut]\r\nIDList=\r\nURL=https://www.youtube.com/watch?v=xyz\r\n";
    expect(urlFileLink(shortcut)).toBe("https://www.youtube.com/watch?v=xyz");
    expect(
      linksFromDrop("", "", [
        { name: "list.txt", text: "https://youtu.be/1\nhttps://youtu.be/2\nnot a link\nhttps://youtu.be/1" },
        { name: "Video.url", text: shortcut },
      ]),
    ).toEqual(["https://youtu.be/1", "https://youtu.be/2", "https://www.youtube.com/watch?v=xyz"]);
  });

  it("only reads text-like files", () => {
    expect(isLinkFile("links.TXT")).toBe(true);
    expect(isLinkFile("Video.url")).toBe(true);
    expect(isLinkFile("movie.mp4")).toBe(false);
  });

  it("fills links into the URL box on their own lines", () => {
    expect(appendLinks("", ["https://youtu.be/a"])).toBe("https://youtu.be/a\n");
    expect(appendLinks("https://youtu.be/a", ["https://youtu.be/a", "https://youtu.be/b"])).toBe("https://youtu.be/a\nhttps://youtu.be/b\n");
    // Already in the box: unchanged apart from trailing whitespace.
    expect(appendLinks("https://youtu.be/a\n", ["https://youtu.be/a"])).toBe("https://youtu.be/a");
  });
});
