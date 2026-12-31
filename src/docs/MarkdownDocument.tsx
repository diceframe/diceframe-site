import { isValidElement, type ReactElement, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import type { MarkdownModel } from "./markdownOutline";
import { normalizeRelativePath, resolveLink } from "./docLinks";
import { blobRoot, rawRoot } from "./github";

type DocPath = string;

const SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "details",
    "summary",
    "kbd",
    "mark",
    "sub",
    "sup",
  ],
  attributes: {
    ...defaultSchema.attributes,
    details: [...(defaultSchema.attributes?.details ?? []), "open"],
    code: [["className", /^language-[a-z0-9_+-]+$/i]],
    p: [...(defaultSchema.attributes?.p ?? []), "align"],
    h1: [...(defaultSchema.attributes?.h1 ?? []), "align"],
    h2: [...(defaultSchema.attributes?.h2 ?? []), "align"],
    h3: [...(defaultSchema.attributes?.h3 ?? []), "align"],
    h4: [...(defaultSchema.attributes?.h4 ?? []), "align"],
    img: [
      ...(defaultSchema.attributes?.img ?? []),
      "src",
      "alt",
      "title",
      "width",
      "height",
    ],
  },
};

function resolveAsset(
  path: string,
  currentPath: DocPath,
  repo: string,
): string {
  if (/^(https?:|mailto:|#)/i.test(path)) return path;
  return `${rawRoot(repo)}/${normalizeRelativePath(path, currentPath)}`;
}

function extractCodeLanguage(children: ReactNode): string {
  if (!isValidElement(children)) return "";
  const props = (children as ReactElement<{ className?: string }>).props;
  const className = typeof props?.className === "string" ? props.className : "";
  const match = className.match(/language-([a-z0-9_+-]+)/i);
  return match ? match[1] : "";
}

function isImageOnlyAnchor(node?: {
  children?: Array<{ type?: string; tagName?: string; value?: string }>;
}): boolean {
  const meaningful = (node?.children ?? []).filter(
    (child) => !(child.type === "text" && !(child.value ?? "").trim()),
  );
  return (
    meaningful.length === 1 &&
    meaningful[0].type === "element" &&
    meaningful[0].tagName === "img"
  );
}

export function MarkdownDocument({
  model,
  currentPath,
  repo,
}: {
  model: MarkdownModel;
  currentPath: DocPath;
  repo: string;
}) {
  const headingIdsByLine = new Map(
    model.headings.map((heading) => [heading.lineIndex, heading.id]),
  );
  const headingCursor = { index: 0 };

  function resolveHeadingId(
    level: number,
    node?: { position?: { start?: { line?: number } } },
  ): string | undefined {
    const startLine = node?.position?.start?.line;
    if (typeof startLine === "number") {
      const exact = headingIdsByLine.get(startLine - 1);
      if (exact) return exact;
    }
    while (headingCursor.index < model.headings.length) {
      const candidate = model.headings[headingCursor.index];
      headingCursor.index += 1;
      if (candidate.level === level) return candidate.id;
    }
    return undefined;
  }

  const components: Components = {
    h1({ node, children, ...props }) {
      return (
        <h1 id={resolveHeadingId(1, node)} {...props}>
          {children}
        </h1>
      );
    },
    h2({ node, children, ...props }) {
      return (
        <h2 id={resolveHeadingId(2, node)} {...props}>
          {children}
        </h2>
      );
    },
    h3({ node, children, ...props }) {
      return (
        <h3 id={resolveHeadingId(3, node)} {...props}>
          {children}
        </h3>
      );
    },
    h4({ node, children, ...props }) {
      return (
        <h4 id={resolveHeadingId(4, node)} {...props}>
          {children}
        </h4>
      );
    },
    a({ node, href, children, ...props }) {
      if (!href) return <a {...props}>{children}</a>;
      const resolved = resolveLink(href, currentPath, repo, blobRoot(repo));
      const external = /^https?:\/\//i.test(resolved);
      const hasOnlyImage = isImageOnlyAnchor(node);
      return (
        <a
          {...props}
          className={hasOnlyImage ? "md-image-link" : props.className}
          href={resolved}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
        >
          {children}
        </a>
      );
    },
    img({ node: _node, src, alt, ...props }) {
      void _node;
      if (!src) return null;
      return (
        <img
          {...props}
          src={resolveAsset(src, currentPath, repo)}
          alt={alt ?? ""}
          loading="lazy"
        />
      );
    },
    pre({ children }) {
      const language = extractCodeLanguage(children);
      return (
        <div className="md-code">
          {language && <span>{language}</span>}
          <pre>{children}</pre>
        </div>
      );
    },
    table({ node: _node, children, ...props }) {
      void _node;
      return (
        <div className="md-table-wrap">
          <table {...props}>{children}</table>
        </div>
      );
    },
    details({ node: _node, children, ...props }) {
      void _node;
      return (
        <details {...props} className="md-details">
          {children}
        </details>
      );
    },
  };

  return (
    <article className="markdown-body">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, SANITIZE_SCHEMA]]}
        components={components}
      >
        {model.markdown}
      </Markdown>
    </article>
  );
}
