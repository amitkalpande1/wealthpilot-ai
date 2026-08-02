'use client';

import { Fragment, type ReactNode } from 'react';

/** Renders **bold**, `code` and ₹/currency text inside a single line. */
function InlineText({ text }: { text: string }) {
  // split on **bold** and `code` spans
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return (
    <>
      {tokens.map((token, i) => {
        if (token.startsWith('**') && token.endsWith('**')) {
          return <strong key={i}>{token.slice(2, -2)}</strong>;
        }
        if (token.startsWith('`') && token.endsWith('`')) {
          return (
            <code key={i} className="rounded bg-foreground/8 px-1 py-0.5 text-[0.85em]">
              {token.slice(1, -1)}
            </code>
          );
        }
        return <Fragment key={i}>{token}</Fragment>;
      })}
    </>
  );
}

function isTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.length > 1;
}

function isDividerRow(line: string): boolean {
  return /^\|[\s:|-]+\|$/.test(line.trim());
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function Table({ lines }: { lines: string[] }) {
  const rows = lines.filter((l) => !isDividerRow(l)).map(splitRow);
  if (rows.length === 0) return null;
  const [header, ...body] = rows;
  return (
    <div className="my-2 overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-border bg-foreground/5">
            {header.map((cell, i) => (
              <th key={i} className="px-2.5 py-1.5 font-semibold">
                <InlineText text={cell} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, ri) => (
            <tr key={ri} className={ri < body.length - 1 ? 'border-b border-border/50' : ''}>
              {row.map((cell, ci) => (
                <td key={ci} className="px-2.5 py-1.5 align-top">
                  <InlineText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Minimal markdown renderer for assistant messages: bold, inline code,
 * bullet lists, headings (rendered bold), and `|`-pipe tables.
 */
export function MarkdownLite({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (isTableRow(line)) {
      const tableLines: string[] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }
      blocks.push(<Table key={key++} lines={tableLines} />);
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={key++} className="my-1.5 space-y-1 pl-4">
          {items.map((item, ii) => (
            <li key={ii} className="list-disc">
              <InlineText text={item} />
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^#{1,4}\s+/.test(line.trim())) {
      blocks.push(
        <p key={key++} className="mt-2 mb-1 font-semibold">
          <InlineText text={line.trim().replace(/^#{1,4}\s+/, '')} />
        </p>,
      );
      i++;
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    // paragraph: consume consecutive plain lines
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isTableRow(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i].trim())
    ) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} className="my-1 leading-relaxed">
        {para.map((p, pi) => (
          <Fragment key={pi}>
            {pi > 0 && <br />}
            <InlineText text={p} />
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className="text-sm">{blocks}</div>;
}
