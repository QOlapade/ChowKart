import React from 'react';
import Markdown from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function sanitizeMarkdownHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed, 'https://chowkart.invalid');
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

function MarkdownLink({
  href,
  children,
}: {
  href?: string;
  children?: React.ReactNode;
}) {
  const safe = sanitizeMarkdownHref(href);
  if (!safe) return <>{children}</>;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function MarkdownImage({ src, alt }: { src?: string; alt?: string }) {
  const safe = sanitizeMarkdownHref(src);
  if (!safe) return alt ? <span>{alt}</span> : null;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer">
      {alt || safe}
    </a>
  );
}

const remarkPlugins = [remarkGfm, remarkBreaks];

const markdownComponents = {
  a: MarkdownLink,
  img: MarkdownImage,
};

export const ChowieMarkdown = React.memo(function ChowieMarkdown({ content }: { content: string }) {
  return (
    <div className="chowie-md">
      <Markdown remarkPlugins={remarkPlugins} components={markdownComponents}>
        {content}
      </Markdown>
    </div>
  );
});
