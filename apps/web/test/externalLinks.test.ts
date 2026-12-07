import { describe, expect, it } from "vitest";
import {
  DEFAULT_USER_EXTERNAL_LINK_RULES,
  type ExternalLinkRule,
  resolveExternalLink,
} from "../src/domain/externalLinks";

describe("externalLinks domain engine", () => {
  it("resolves Notion deeplinks and web URLs to Open in Notion", () => {
    const web = resolveExternalLink({
      id: "1",
      url: "https://www.notion.so/lynmio/Shot-010-1234",
    });
    expect(web).toEqual({
      id: "1",
      appName: "Notion",
      displayLabel: "Open in Notion",
      href: "https://www.notion.so/lynmio/Shot-010-1234",
      isCustomScheme: false,
    });

    const native = resolveExternalLink({
      id: "2",
      url: "notion://www.notion.so/lynmio/Shot-010-1234",
    });
    expect(native?.appName).toBe("Notion");
    expect(native?.displayLabel).toBe("Open in Notion");
    expect(native?.isCustomScheme).toBe(true);
  });

  it("prioritizes user rules over built-in rules for Keyboard Maestro -> Antigravity", () => {
    const resolved = resolveExternalLink(
      {
        id: "3",
        url: "kmtrigger://macro=OpenAntigravity&value=conv-42",
      },
      DEFAULT_USER_EXTERNAL_LINK_RULES,
    );
    expect(resolved).toEqual({
      id: "3",
      appName: "Antigravity",
      displayLabel: "Open in Antigravity",
      href: "kmtrigger://macro=OpenAntigravity&value=conv-42",
      isCustomScheme: true,
    });
  });

  it("supports rewriteTemplate with regex capture groups for shorthand inputs", () => {
    const rules: ExternalLinkRule[] = [
      {
        id: "ag-short",
        appName: "Antigravity",
        matchRegex: "^ag:([a-z0-9-]+)$",
        rewriteTemplate: "kmtrigger://macro=OpenAntigravity&value=$1",
      },
    ];
    const resolved = resolveExternalLink(
      { id: "4", url: "ag:conv-123" },
      rules,
    );
    expect(resolved).toEqual({
      id: "4",
      appName: "Antigravity",
      displayLabel: "Open in Antigravity",
      href: "kmtrigger://macro=OpenAntigravity&value=conv-123",
      isCustomScheme: true,
    });
  });

  it("blocks javascript:, data:, and vbscript: XSS schemes", () => {
    expect(
      resolveExternalLink({ id: "x1", url: "javascript:alert(1)" }),
    ).toBeNull();
    expect(
      resolveExternalLink({ id: "x2", url: "DATA:text/html,<script>" }),
    ).toBeNull();
    expect(
      resolveExternalLink({ id: "x3", url: "vbscript:msgbox(1)" }),
    ).toBeNull();

    const maliciousRewrite: ExternalLinkRule[] = [
      {
        id: "bad",
        appName: "Bad",
        matchRegex: "^bad:(.+)$",
        rewriteTemplate: "javascript:$1",
      },
    ];
    expect(
      resolveExternalLink({ id: "x4", url: "bad:alert(1)" }, maliciousRewrite),
    ).toBeNull();
  });
});
