import React from 'react';

const KEYWORDS = new Set([
  'package', 'import', 'fun', 'val', 'var', 'private', 'class', 'return', 'if', 'else',
  'for', 'in', 'while', 'when', 'override', 'object', 'true', 'false', 'null', 'until',
  'repeat', 'this', 'super', 'const', 'let', 'function', 'export', 'interface', 'type',
  'new', 'continue', 'break', 'of', 'typeof', 'void', 'from', 'as', 'default', 'readonly',
  'final', 'extends', 'with', 'late', 'static', 'required', 'double', 'int', 'bool',
  'switch', 'case', 'covariant', 'is', 'async', 'await',
]);

/**
 * Lightweight, safe syntax highlighter producing React nodes without innerHTML.
 */
export function HighlightedCode({ code }: { code: string }) {
  const lines = code.split('\n');
  return (
    <pre className="m-0 p-4 text-[12px] leading-[1.6] font-mono text-[#232B25] min-w-max">
      <code className="table w-full border-collapse">
        {lines.map((line, lineIdx) => (
          <div key={lineIdx} className="table-row">
            <span
              aria-hidden="true"
              className="table-cell select-none pr-4 text-right text-[#9AA39C] tabular-nums w-8 align-top"
            >
              {lineIdx + 1}
            </span>
            <span className="table-cell whitespace-pre align-top">{tokenizeLine(line)}</span>
          </div>
        ))}
      </code>
    </pre>
  );
}

function tokenizeLine(line: string): React.ReactNode {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('*/')) {
    return <span className="text-[#78857A] italic">{line}</span>;
  }
  if (trimmed.startsWith('<!--')) {
    return <span className="text-[#78857A] italic">{line}</span>;
  }

  // Regex token stream for strings, XML tags/attrs, numbers, annotations, identifiers
  const tokenRegex =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@[A-Za-z]+|<\/?[A-Za-z0-9_.:-]+|\/?>|\b\d+(?:\.\d+)?f?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const tok = match[0];
    if (tok.startsWith('"') || tok.startsWith("'")) {
      nodes.push(
        <span key={key++} className="text-[#3A6B44]">
          {tok}
        </span>
      );
    } else if (tok.startsWith('@')) {
      nodes.push(
        <span key={key++} className="text-[#7C522E]">
          {tok}
        </span>
      );
    } else if (tok.startsWith('<') || tok === '/>' || tok === '>') {
      nodes.push(
        <span key={key++} className="text-[#27547A]">
          {tok}
        </span>
      );
    } else if (/^\d/.test(tok)) {
      nodes.push(
        <span key={key++} className="text-[#8B4D31]">
          {tok}
        </span>
      );
    } else if (KEYWORDS.has(tok)) {
      nodes.push(
        <span key={key++} className="text-[#27547A] font-medium">
          {tok}
        </span>
      );
    } else if (/^[A-Z]/.test(tok)) {
      nodes.push(
        <span key={key++} className="text-[#4F4378]">
          {tok}
        </span>
      );
    } else {
      nodes.push(tok);
    }
    lastIndex = match.index + tok.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}
