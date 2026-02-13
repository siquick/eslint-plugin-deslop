import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Rule } from "eslint";
import markdownParser from "./markdown-parser.js";

type Tier = "tier1" | "tier2" | "tier3" | "custom";

interface CompiledPattern {
  literal: string;
  regex: RegExp;
}

type CompiledPatterns = Record<Tier, CompiledPattern[]>;

interface ReplacementJsonEntry {
  phrase?: unknown;
  replacement?: unknown;
  suggestions?: unknown;
  category?: unknown;
  points?: unknown;
}

interface ReplacementEntry {
  phrase: string;
  replacement: string;
  suggestions: string[];
  category: string;
  points: number;
  lookupKeys: string[];
  tier: Tier;
  phraseRegex: RegExp | null;
}

interface ReplacementLookup {
  entries: ReplacementEntry[];
  byKey: Map<string, ReplacementEntry>;
  phraseMatchers: ReplacementEntry[];
}

interface RuleOptions {
  includeCodeFences?: boolean;
  matchReplacementPhrases?: boolean;
  patternsPath?: string;
  replacementsPath?: string;
}

interface ReportPayload {
  tier: Tier;
  matchedText: string;
  start: number;
  end: number;
  pattern: string;
  replacementEntry: ReplacementEntry | null;
}

type FlatMarkdownConfig = {
  files: string[];
  languageOptions: {
    parser: typeof markdownParser;
  };
  plugins: {
    deslop: DeslopPlugin;
  };
  rules: {
    "deslop/no-slop-language": ["warn", RuleOptions];
  };
};

interface DeslopPlugin {
  meta: {
    name: string;
    version: string;
  };
  rules: {
    "no-slop-language": Rule.RuleModule;
  };
  configs: {
    "flat/recommended-markdown": FlatMarkdownConfig[];
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const packageRoot = path.resolve(__dirname, "..");

const defaultTiers: Tier[] = ["tier1", "tier2", "tier3", "custom"];
const defaultPatternsPath = path.join(
  packageRoot,
  "data",
  "deslop-patterns.json",
);
const defaultReplacementsPath = path.join(
  packageRoot,
  "data",
  "slop-replacements.json",
);

const patternsCache = new Map<string, CompiledPatterns>();
const replacementsCache = new Map<string, ReplacementLookup>();

function resolveDictionaryPath(
  candidatePath: unknown,
  fallbackPath: string,
): string {
  if (typeof candidatePath !== "string" || candidatePath.trim() === "") {
    return fallbackPath;
  }

  if (path.isAbsolute(candidatePath)) {
    return candidatePath;
  }

  return path.resolve(process.cwd(), candidatePath);
}

function parseRegexLiteral(literal: unknown): RegExp | null {
  if (typeof literal !== "string") {
    return null;
  }

  const match = literal.match(/^\/([\s\S]*)\/([a-z]*)$/i);
  if (!match) {
    return null;
  }

  const source = match[1];
  const flags = match[2] ?? "";
  if (typeof source !== "string") {
    return null;
  }

  try {
    const withGlobal = flags.includes("g") ? flags : `${flags}g`;
    return new RegExp(source, withGlobal);
  } catch {
    return null;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normaliseText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[^a-z0-9' -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildLookupKeys(value: string): string[] {
  const base = normaliseText(value);
  if (!base) {
    return [];
  }

  const keys = new Set([base]);
  keys.add(base.replace(/-/g, " "));
  keys.add(base.replace(/\s+/g, "-"));
  keys.add(base.replace(/'/g, ""));

  if (value.includes("—") || base.includes("em dash")) {
    keys.add("—");
  }

  return Array.from(keys).filter(Boolean);
}

function pointsToTier(points: unknown): Tier {
  const numericPoints = Number(points);
  if (numericPoints >= 3) {
    return "tier1";
  }

  if (numericPoints === 2) {
    return "tier2";
  }

  if (numericPoints === 1) {
    return "tier3";
  }

  return "custom";
}

function compilePhraseRegex(phrase: string): RegExp | null {
  const text = phrase.trim();
  if (!text) {
    return null;
  }

  if (normaliseText(text).includes("em dash")) {
    return /—/g;
  }

  let pattern = escapeRegExp(text)
    .replace(/\\'/g, "['’]")
    .replace(/\\-/g, "[\\s\\-–—]+")
    .replace(/\\ /g, "\\s+");

  if (/^[a-z0-9]/i.test(text)) {
    pattern = `\\b${pattern}`;
  }

  if (/[a-z0-9]$/i.test(text)) {
    pattern = `${pattern}\\b`;
  }

  try {
    return new RegExp(pattern, "gi");
  } catch {
    return null;
  }
}

function readJson(pathname: string): unknown {
  const raw = fs.readFileSync(pathname, "utf8");
  return JSON.parse(raw);
}

function loadPatterns(patternsPath: string): CompiledPatterns {
  const cached = patternsCache.get(patternsPath);
  if (cached) {
    return cached;
  }

  const empty: CompiledPatterns = {
    tier1: [],
    tier2: [],
    tier3: [],
    custom: [],
  };

  if (!fs.existsSync(patternsPath)) {
    patternsCache.set(patternsPath, empty);
    return empty;
  }

  const parsed = readJson(patternsPath) as Partial<Record<Tier, unknown>>;
  const compiled: CompiledPatterns = {
    tier1: [],
    tier2: [],
    tier3: [],
    custom: [],
  };

  for (const tier of defaultTiers) {
    const entries = Array.isArray(parsed[tier]) ? parsed[tier] : [];
    compiled[tier] = entries
      .map((literal) => ({
        literal: typeof literal === "string" ? literal : String(literal),
        regex: parseRegexLiteral(literal),
      }))
      .filter((entry): entry is CompiledPattern => Boolean(entry.regex));
  }

  patternsCache.set(patternsPath, compiled);
  return compiled;
}

function toStringValue(input: unknown): string {
  if (typeof input === "string") {
    return input;
  }

  if (input === null || input === undefined) {
    return "";
  }

  return String(input);
}

function toStringArray(input: unknown): string[] {
  if (!Array.isArray(input)) {
    return [];
  }

  return input
    .map((item) => toStringValue(item).trim())
    .filter((item) => item.length > 0);
}

function loadReplacements(replacementsPath: string): ReplacementLookup {
  const cached = replacementsCache.get(replacementsPath);
  if (cached) {
    return cached;
  }

  const empty: ReplacementLookup = {
    entries: [],
    byKey: new Map(),
    phraseMatchers: [],
  };

  if (!fs.existsSync(replacementsPath)) {
    replacementsCache.set(replacementsPath, empty);
    return empty;
  }

  const parsed = readJson(replacementsPath) as { entries?: unknown };
  const rawEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
  const byKey = new Map<string, ReplacementEntry>();
  const entries: ReplacementEntry[] = [];
  const phraseMatchers: ReplacementEntry[] = [];

  for (const rawEntry of rawEntries) {
    const entry = (rawEntry ?? {}) as ReplacementJsonEntry;
    const phrase = toStringValue(entry.phrase).trim();
    const replacement = toStringValue(entry.replacement).trim();
    const candidateSuggestions = toStringArray(entry.suggestions);
    const suggestions =
      candidateSuggestions.length > 0
        ? candidateSuggestions
        : replacement
          ? [replacement]
          : [];

    if (!phrase) {
      continue;
    }

    const hydrated: ReplacementEntry = {
      phrase,
      replacement,
      suggestions,
      category: toStringValue(entry.category).trim() || "Uncategorised",
      points: Number(entry.points) || 0,
      lookupKeys: buildLookupKeys(phrase),
      tier: pointsToTier(entry.points),
      phraseRegex: compilePhraseRegex(phrase),
    };

    entries.push(hydrated);

    for (const key of hydrated.lookupKeys) {
      if (!byKey.has(key)) {
        byKey.set(key, hydrated);
      }
    }

    if (hydrated.phraseRegex) {
      phraseMatchers.push(hydrated);
    }
  }

  const compiled: ReplacementLookup = { entries, byKey, phraseMatchers };
  replacementsCache.set(replacementsPath, compiled);
  return compiled;
}

function findReplacementEntry(
  matchText: string,
  replacementLookup: ReplacementLookup,
): ReplacementEntry | null {
  const keys = buildLookupKeys(matchText);
  for (const key of keys) {
    const found = replacementLookup.byKey.get(key);
    if (found) {
      return found;
    }
  }

  const normalisedMatch = normaliseText(matchText);
  if (!normalisedMatch) {
    return null;
  }

  let bestMatch: ReplacementEntry | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const entry of replacementLookup.entries) {
    for (const key of entry.lookupKeys) {
      if (
        normalisedMatch.includes(key) ||
        key.includes(normalisedMatch) ||
        (normalisedMatch === "—" && key.includes("em dash"))
      ) {
        const distance = Math.abs(key.length - normalisedMatch.length);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestMatch = entry;
        }
      }
    }
  }

  return bestMatch;
}

function applyCapitalisationTemplate(
  original: string,
  replacement: string,
): string {
  if (original.toUpperCase() === original) {
    return replacement.toUpperCase();
  }

  if (/^[A-Z]/.test(original)) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }

  return replacement;
}

function toReportSuggestions(
  entry: ReplacementEntry | null,
  matchedText: string,
  start: number,
  end: number,
) {
  if (!entry || !Array.isArray(entry.suggestions)) {
    return undefined;
  }

  const uniqueSuggestions = Array.from(new Set(entry.suggestions))
    .map((suggestion) => suggestion.trim())
    .filter(Boolean)
    .slice(0, 3);

  if (uniqueSuggestions.length === 0) {
    return undefined;
  }

  const suggestions = uniqueSuggestions
    .map((suggestion) => applyCapitalisationTemplate(matchedText, suggestion))
    .filter(
      (suggestion) => suggestion.toLowerCase() !== matchedText.toLowerCase(),
    )
    .map((suggestion) => ({
      desc: `Replace with "${suggestion}"`,
      fix(fixer: Rule.RuleFixer) {
        return fixer.replaceTextRange([start, end], suggestion);
      },
    }));

  return suggestions.length > 0 ? suggestions : undefined;
}

function maskFencedCodeBlocks(markdown: string): string {
  return markdown.replace(/(```[\s\S]*?```|~~~[\s\S]*?~~~)/g, (block) =>
    block.replace(/[^\n]/g, " "),
  );
}

const noSlopLanguageRule: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    hasSuggestions: true,
    docs: {
      description: "Flag AI/corporate slop phrases in Markdown files",
    },
    schema: [
      {
        type: "object",
        properties: {
          includeCodeFences: {
            type: "boolean",
          },
          matchReplacementPhrases: {
            type: "boolean",
          },
          patternsPath: {
            type: "string",
          },
          replacementsPath: {
            type: "string",
          },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      slop:
        'Slop phrase detected ({{tier}}): "{{match}}". Pattern: {{pattern}}',
      slopWithSuggestion:
        'Slop phrase detected ({{tier}}): "{{match}}". Suggested replacement: {{replacement}} ({{category}} - {{points}}pts). Pattern: {{pattern}}',
    },
  },

  create(context) {
    const sourceText = context.sourceCode.getText();
    const options = (context.options[0] ?? {}) as RuleOptions;
    const scanText = options.includeCodeFences
      ? sourceText
      : maskFencedCodeBlocks(sourceText);
    const matchReplacementPhrases = options.matchReplacementPhrases ?? true;
    const patternsPath = resolveDictionaryPath(
      options.patternsPath,
      defaultPatternsPath,
    );
    const replacementsPath = resolveDictionaryPath(
      options.replacementsPath,
      defaultReplacementsPath,
    );
    const compiledPatterns = loadPatterns(patternsPath);
    const replacementLookup = loadReplacements(replacementsPath);
    const seenMatches = new Set<string>();

    function reportSlopMatch({
      tier,
      matchedText,
      start,
      end,
      pattern,
      replacementEntry,
    }: ReportPayload): void {
      const key = `${start}:${end}:${normaliseText(matchedText)}`;
      if (seenMatches.has(key)) {
        return;
      }
      seenMatches.add(key);

      const suggestions = toReportSuggestions(
        replacementEntry,
        matchedText,
        start,
        end,
      );
      const hasReplacement =
        typeof replacementEntry?.replacement === "string" &&
        replacementEntry.replacement.length > 0;

      context.report({
        loc: {
          start: context.sourceCode.getLocFromIndex(start),
          end: context.sourceCode.getLocFromIndex(end),
        },
        messageId: hasReplacement ? "slopWithSuggestion" : "slop",
        data: {
          tier,
          match: matchedText,
          pattern,
          replacement: replacementEntry?.replacement ?? "",
          category: replacementEntry?.category ?? "Uncategorised",
          points: String(replacementEntry?.points ?? 0),
        },
        suggest: suggestions,
      });
    }

    for (const tier of defaultTiers) {
      const patterns = compiledPatterns[tier] ?? [];

      for (const entry of patterns) {
        const regex = new RegExp(entry.regex.source, entry.regex.flags);
        let match: RegExpExecArray | null;

        while ((match = regex.exec(scanText)) !== null) {
          const matchedText = match[0];

          if (!matchedText) {
            regex.lastIndex += 1;
            continue;
          }

          const start = match.index;
          const end = start + matchedText.length;
          reportSlopMatch({
            tier,
            matchedText,
            start,
            end,
            pattern: entry.literal,
            replacementEntry: findReplacementEntry(matchedText, replacementLookup),
          });
        }
      }
    }

    if (matchReplacementPhrases) {
      for (const phraseEntry of replacementLookup.phraseMatchers) {
        if (!phraseEntry.phraseRegex) {
          continue;
        }

        const regex = new RegExp(
          phraseEntry.phraseRegex.source,
          phraseEntry.phraseRegex.flags,
        );
        let match: RegExpExecArray | null;

        while ((match = regex.exec(scanText)) !== null) {
          const matchedText = match[0];
          if (!matchedText) {
            regex.lastIndex += 1;
            continue;
          }

          const start = match.index;
          const end = start + matchedText.length;
          reportSlopMatch({
            tier: phraseEntry.tier,
            matchedText,
            start,
            end,
            pattern: `phrase:${phraseEntry.phrase}`,
            replacementEntry: phraseEntry,
          });
        }
      }
    }

    return {};
  },
};

const plugin: DeslopPlugin = {
  meta: {
    name: "eslint-plugin-deslop",
    version: "0.1.0",
  },
  rules: {
    "no-slop-language": noSlopLanguageRule,
  },
  configs: {
    "flat/recommended-markdown": [],
  },
};

plugin.configs["flat/recommended-markdown"] = [
  {
    files: ["**/*.md"],
    languageOptions: {
      parser: markdownParser,
    },
    plugins: {
      deslop: plugin,
    },
    rules: {
      "deslop/no-slop-language": [
        "warn",
        {
          includeCodeFences: false,
          matchReplacementPhrases: true,
        },
      ],
    },
  },
];

export { markdownParser, noSlopLanguageRule };
export default plugin;
