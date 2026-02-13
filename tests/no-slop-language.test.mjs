import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";
import deslopPlugin, { markdownParser } from "../dist/index.js";

test("flags known slop language in markdown", async () => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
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
    ],
  });

  const [result] = await eslint.lintText("Let's delve into this solution.", {
    filePath: "example.md",
  });

  assert.ok(result, "expected a lint result");
  assert.ok(
    result.messages.some((message) => message.ruleId === "deslop/no-slop-language"),
    "expected no-slop-language to report at least one warning",
  );
});
