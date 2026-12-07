import type { EntityExternalLink } from "./types";

export interface ExternalLinkRule {
  id: string;
  appName: string;
  matchRegex: string;
  rewriteTemplate?: string;
  builtIn?: boolean;
}

export interface ResolvedExternalLink {
  id: string;
  appName: string;
  displayLabel: string;
  href: string;
  isCustomScheme: boolean;
}

export const EXTERNAL_LINK_RULES_STORAGE_KEY = "realm.externalLinkRules";

export const DEFAULT_USER_EXTERNAL_LINK_RULES: readonly ExternalLinkRule[] = [
  {
    id: "rule-antigravity-km",
    appName: "Antigravity",
    matchRegex: "^kmtrigger://macro=.*Antigravity",
    builtIn: false,
  },
];

export const BUILT_IN_EXTERNAL_LINK_RULES: readonly ExternalLinkRule[] = [
  {
    id: "builtin-notion",
    appName: "Notion",
    matchRegex: "^(?:https?://(?:www\\.)?notion\\.so/|notion://)",
    builtIn: true,
  },
  {
    id: "builtin-clickup",
    appName: "ClickUp",
    matchRegex: "^https?://app\\.clickup\\.com/",
    builtIn: true,
  },
  {
    id: "builtin-github",
    appName: "GitHub",
    matchRegex: "^https?://(?:www\\.)?github\\.com/",
    builtIn: true,
  },
  {
    id: "builtin-figma",
    appName: "Figma",
    matchRegex: "^https?://(?:www\\.)?figma\\.com/",
    builtIn: true,
  },
  {
    id: "builtin-obsidian",
    appName: "Obsidian",
    matchRegex: "^obsidian://",
    builtIn: true,
  },
  {
    id: "builtin-raycast",
    appName: "Raycast",
    matchRegex: "^raycast://",
    builtIn: true,
  },
  {
    id: "builtin-vscode",
    appName: "VS Code",
    matchRegex: "^vscode://",
    builtIn: true,
  },
  {
    id: "builtin-km",
    appName: "Keyboard Maestro",
    matchRegex: "^kmtrigger://",
    builtIn: true,
  },
];

export function loadExternalLinkRules(): ExternalLinkRule[] {
  if (typeof window === "undefined") {
    return [...DEFAULT_USER_EXTERNAL_LINK_RULES];
  }
  try {
    const raw = window.localStorage.getItem(EXTERNAL_LINK_RULES_STORAGE_KEY);
    if (!raw) {
      return [...DEFAULT_USER_EXTERNAL_LINK_RULES];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [...DEFAULT_USER_EXTERNAL_LINK_RULES];
    }
    return parsed.filter(
      (r): r is ExternalLinkRule =>
        typeof r === "object" &&
        r !== null &&
        typeof (r as ExternalLinkRule).id === "string" &&
        typeof (r as ExternalLinkRule).appName === "string" &&
        typeof (r as ExternalLinkRule).matchRegex === "string",
    );
  } catch {
    return [...DEFAULT_USER_EXTERNAL_LINK_RULES];
  }
}

export function saveExternalLinkRules(
  rules: readonly ExternalLinkRule[],
): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      EXTERNAL_LINK_RULES_STORAGE_KEY,
      JSON.stringify(rules),
    );
  } catch {
    // ignore storage quota errors
  }
}

const UNSAFE_SCHEME_RE = /^(?:javascript|data|vbscript):/i;
const VALID_SCHEME_RE = /^([a-z][a-z0-9+.-]*):\/\//i;

export function isSafeExternalHref(rawHref: string): boolean {
  const trimmed = rawHref.trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) {
    return false;
  }
  return VALID_SCHEME_RE.test(trimmed);
}

function inferDomainAppName(href: string): string {
  try {
    const parsed = new URL(href);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      const host = parsed.hostname.replace(/^www\./i, "");
      const root = host.split(".")[0] ?? host;
      if (root) {
        return root.slice(0, 1).toUpperCase() + root.slice(1);
      }
    }
    const scheme = parsed.protocol.replace(/:$/, "");
    if (scheme) {
      return scheme.slice(0, 1).toUpperCase() + scheme.slice(1);
    }
  } catch {
    // fallback below
  }
  return "Link";
}

export function resolveExternalLink(
  item: EntityExternalLink,
  userRules: readonly ExternalLinkRule[] = [],
): ResolvedExternalLink | null {
  const rawInput = item.url.trim();
  if (!rawInput || UNSAFE_SCHEME_RE.test(rawInput)) {
    return null;
  }

  const allRules = [
    ...userRules.filter((r) => !r.builtIn),
    ...BUILT_IN_EXTERNAL_LINK_RULES,
  ];

  let matchedAppName: string | null = null;
  let finalHref = rawInput;

  for (const rule of allRules) {
    try {
      const re = new RegExp(rule.matchRegex, "i");
      const match = re.exec(rawInput);
      if (match) {
        matchedAppName = rule.appName;
        if (rule.rewriteTemplate) {
          finalHref = rule.rewriteTemplate.replace(
            /\$(\d+)/g,
            (_, idxStr: string) => {
              const groupIdx = Number(idxStr);
              return match[groupIdx] ?? "";
            },
          );
        }
        break;
      }
    } catch {
      // skip invalid user regex
    }
  }

  if (!isSafeExternalHref(finalHref)) {
    return null;
  }

  const schemeMatch = VALID_SCHEME_RE.exec(finalHref);
  const scheme = schemeMatch?.[1]?.toLowerCase() ?? "";
  const isCustomScheme = scheme !== "http" && scheme !== "https";
  const appName = matchedAppName ?? inferDomainAppName(finalHref);
  const customLabel = item.label?.trim();

  return {
    id: item.id,
    appName,
    displayLabel: customLabel || `Open in ${appName}`,
    href: finalHref,
    isCustomScheme,
  };
}
