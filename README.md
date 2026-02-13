# eslint-plugin-deslop

ESLint plugin for flagging AI and corporate slop language in Markdown content.

## Requirements

- Node.js `>=18.18.0`
- ESLint `^9`

## Install

```bash
pnpm add -D eslint-plugin-deslop
```

## Flat config usage

```js
import { defineConfig } from "eslint/config";
import deslopPlugin, { markdownParser } from "eslint-plugin-deslop";

export default defineConfig([
  {
    files: ["**/*.md"],
    languageOptions: {
      parser: markdownParser,
    },
    plugins: {
      deslop: deslopPlugin,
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
]);
```

## Recommended config

```js
import { defineConfig } from "eslint/config";
import deslopPlugin from "eslint-plugin-deslop";

export default defineConfig([
  ...deslopPlugin.configs["flat/recommended-markdown"],
]);
```

## CommonJS usage

```js
const { defineConfig } = require("eslint/config");
const deslopPlugin = require("eslint-plugin-deslop").default;
const { markdownParser } = require("eslint-plugin-deslop");

module.exports = defineConfig([
  {
    files: ["**/*.md"],
    languageOptions: {
      parser: markdownParser,
    },
    plugins: {
      deslop: deslopPlugin,
    },
    rules: {
      "deslop/no-slop-language": "warn",
    },
  },
]);
```

## Example output

Input markdown:

```md
Let's delve into the rapidly evolving landscape of AI tools.
```

Example lint result:

- rule: `deslop/no-slop-language`
- message: `Slop phrase detected (tier1): "delve into"...`
- suggestion examples: `explore`, `examine`, `analyze`

## Rule options

- `includeCodeFences`: include fenced code blocks in matching
- `matchReplacementPhrases`: match against replacement dictionary phrase keys
- `patternsPath`: optional path to `deslop-patterns.json` (absolute or cwd-relative)
- `replacementsPath`: optional path to `slop-replacements.json` (absolute or cwd-relative)

## Dictionary defaults

The package ships with:
- `data/deslop-patterns.json`
- `data/slop-replacements.json`

You can override either path with `patternsPath` and `replacementsPath`.

## Limitations

- Matching is dictionary and regex based, so false positives and misses are possible.
- Phrase matching is text-based and does not use semantic understanding.
- Results depend on the bundled dictionaries unless you override file paths.

## Development

```bash
npm run typecheck
npm run build
npm test
```

## Release

```bash
npm run typecheck
npm test
npm publish
```
