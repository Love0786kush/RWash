/**
 * Small dependency-free HTML sanitiser for variable-driven
 * `dangerouslySetInnerHTML` sinks (defence in depth — the markup should
 * already be trusted, but never assume it).
 *
 * Parses the string with DOMParser (SVG first, HTML as fallback), then walks
 * the tree removing:
 *   - <script>, <iframe>, <object>, <embed>, <link>, <meta>, <style>
 *   - any element carrying an on* event-handler attribute
 *   - any element whose href/src/xlink:href/action/formaction is a
 *     javascript:/vbscript: URL
 * and serialises the cleaned tree back to a string.
 *
 * Deliberately small: not a full mXSS-hardening purifier, just enough to make
 * the classic injected vectors inert without adding an npm dependency.
 */

/** Elements that can execute or load code and must never survive. */
const DANGEROUS_ELEMENTS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "style",
]);

/** URL-valued attributes that must never carry a script payload. */
const URL_ATTRIBUTES = new Set(["href", "src", "xlink:href", "action", "formaction"]);

function isDangerousUrl(value: string): boolean {
  // URL parsing strips leading/trailing C0 controls and removes ASCII
  // tabs/newlines anywhere, so mirror that (drop every char <= 0x20) before
  // comparing the scheme. Filtering without a regex keeps this lint-clean.
  const normalised = value
    .split("")
    .filter((c) => c.charCodeAt(0) > 0x20)
    .join("")
    .toLowerCase();
  return normalised.startsWith("javascript:") || normalised.startsWith("vbscript:");
}

function isDangerousElement(el: Element): boolean {
  if (DANGEROUS_ELEMENTS.has(el.tagName.toLowerCase())) return true;
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on")) return true;
    if (URL_ATTRIBUTES.has(name) && isDangerousUrl(attr.value)) return true;
  }
  return false;
}

function sanitiseChildren(root: Element): void {
  for (const child of Array.from(root.children)) {
    if (isDangerousElement(child)) {
      root.removeChild(child);
    } else {
      sanitiseChildren(child);
    }
  }
}

function hasParseError(doc: Document): boolean {
  return (
    doc.getElementsByTagName("parsererror").length > 0 ||
    doc.documentElement?.localName === "parsererror"
  );
}

/**
 * Sanitise an HTML/SVG fragment. Returns a cleaned fragment string; returns
 * an empty string if the input cannot be parsed safely.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return "";

  const parser = new DOMParser();

  // SVG fragments (e.g. brand marks) are XML and may have several roots, so
  // parse them wrapped in an <svg> element and serialise only the children.
  try {
    const svgDoc = parser.parseFromString(
      `<svg xmlns="http://www.w3.org/2000/svg">${html}</svg>`,
      "image/svg+xml",
    );
    if (!hasParseError(svgDoc)) {
      const wrapper = svgDoc.documentElement;
      sanitiseChildren(wrapper);
      const serialiser = new XMLSerializer();
      return Array.from(wrapper.childNodes)
        .map((node) => serialiser.serializeToString(node))
        .join("");
    }
  } catch {
    // fall through to the HTML parser below
  }

  try {
    const htmlDoc = parser.parseFromString(html, "text/html");
    if (hasParseError(htmlDoc)) return "";
    const body = htmlDoc.body;
    sanitiseChildren(body);
    return body.innerHTML;
  } catch {
    return "";
  }
}
