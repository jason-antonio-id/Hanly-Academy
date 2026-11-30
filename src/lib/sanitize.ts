/**
 * HTML Sanitizer with tag allowlist: p, br, strong, b, em, i, u, ul, ol, li, span, div.
 * Strips all dangerous attributes, scripts, styles, javascript: URLs, and event handlers.
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'span', 'div',
]);

function stripDangerousFallback(dirty: string): string {
  let clean = dirty
    // Remove entire script, style, iframe, object, embed blocks
    .replace(/<(script|style|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|iframe|object|embed)\b[^>]*\/?>/gi, '');

  // Strip event handlers, style attributes, src/href with javascript:/data:/vbscript:
  clean = clean
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:href|src|xlink:href|formaction|action)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '');

  // Strip disallowed HTML tags while keeping inner text (and strip all attributes from allowed tags)
  clean = clean.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, tag: string) => {
    const lower = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) {
      return '';
    }
    const isClosing = full.startsWith('</');
    const isSelfClosing = full.endsWith('/>');
    if (isClosing) return `</${lower}>`;
    if (lower === 'br' || isSelfClosing) return `<${lower}>`;
    return `<${lower}>`;
  });

  return clean;
}

/**
 * Sanitizes HTML string using DOMParser in browser environments or strict parser fallback in Node.
 */
export function sanitizeHtml(dirty: string): string {
  if (!dirty) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return stripDangerousFallback(dirty);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${dirty}</body>`, 'text/html');

  function cleanNode(node: Node): void {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tagName = el.tagName.toLowerCase();

        if (tagName === 'script' || tagName === 'style' || tagName === 'iframe' || tagName === 'object') {
          el.parentNode?.removeChild(el);
          continue;
        }

        if (!ALLOWED_TAGS.has(tagName)) {
          const textNode = doc.createTextNode(el.textContent || '');
          el.parentNode?.replaceChild(textNode, el);
          continue;
        }

        // Remove all unsafe attributes (only no attributes kept on allowlisted rich-text tags)
        const attrs = Array.from(el.attributes);
        for (const attr of attrs) {
          el.removeAttribute(attr.name);
        }

        cleanNode(child);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.parentNode?.removeChild(child);
      }
    }
  }

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

/**
 * Extracts pure plain text from HTML string for TTS, search, and character counting.
 */
export function plainText(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return stripDangerousFallback(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

/**
 * Sanitizes uploaded filenames against path traversal and control characters.
 */
export function sanitizeFilename(name: string): string {
  const base = (name || 'berkas')
    .replace(/[/\\]+/g, '_')
    .replace(/\.\.+/g, '.')
    .replace(/[\u0000-\u001F\u007F<>:"|?*]/g, '')
    .trim();
  return base.slice(0, 120) || 'berkas';
}

/**
 * Linkifies plain text safely returning text/url segments (never raw HTML).
 * Only allows http:// and https:// schemes.
 */
export interface LinkSegment {
  type: 'text' | 'link';
  value: string;
}

export function splitSafeLinks(text: string): LinkSegment[] {
  if (!text) return [];
  const urlRegex = /(https?:\/\/[^\s<>"{}|\\^`[\]]+)/gi;
  const parts = text.split(urlRegex);
  const segments: LinkSegment[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (/^https?:\/\//i.test(part)) {
      segments.push({ type: 'link', value: part });
    } else {
      segments.push({ type: 'text', value: part });
    }
  }
  return segments;
}
