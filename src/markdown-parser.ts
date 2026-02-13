interface MarkdownProgram {
  type: "Program";
  body: [];
  sourceType: "module";
  comments: [];
  tokens: [];
  range: [number, number];
  loc: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
}

interface ParseResult {
  ast: MarkdownProgram;
}

function getLineCount(text: string): number {
  if (text.length === 0) {
    return 1;
  }

  return text.split("\n").length;
}

export function parseForESLint(text: string): ParseResult {
  const lineCount = getLineCount(text);
  const lines = text.split("\n");
  const lastLine = lines[lineCount - 1] ?? "";

  return {
    ast: {
      type: "Program",
      body: [],
      sourceType: "module",
      comments: [],
      tokens: [],
      range: [0, text.length],
      loc: {
        start: { line: 1, column: 0 },
        end: { line: lineCount, column: lastLine.length },
      },
    },
  };
}

const markdownParser = {
  parseForESLint,
};

export default markdownParser;
