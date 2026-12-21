import type { JSONContent } from "@tiptap/react";
import type { ActionResult, SaveDocumentInput } from "./types";

export const MAX_TITLE_LENGTH = 200;
export const MAX_DOCUMENT_BYTES = 500_000;
const MAX_DEPTH = 64;
const blockTypes = new Set(["paragraph", "heading", "bulletList"]);
const inlineTypes = new Set(["text", "hardBreak"]);
const markTypes = new Set(["bold", "italic", "underline"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isDocumentId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

type DocumentContentFailure = {
  valid: false;
  byteLength: number | null;
  code: "size" | "serialization" | "depth" | "structure";
  path: string;
  reason: string;
};

export type DocumentContentInspection =
  | { valid: true; byteLength: number }
  | DocumentContentFailure;

export function inspectDocumentContent(value: unknown): DocumentContentInspection {
  let byteLength: number;
  // Keep below the Server Action request limit, including multibyte text and transport overhead.
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) {
      return {
        valid: false,
        byteLength: null,
        code: "serialization",
        path: "$",
        reason: "Content does not serialize to JSON.",
      };
    }
    byteLength = new TextEncoder().encode(serialized).length;
    if (byteLength > MAX_DOCUMENT_BYTES) {
      return {
        valid: false,
        byteLength,
        code: "size",
        path: "$",
        reason: `Serialized content exceeds ${MAX_DOCUMENT_BYTES} UTF-8 bytes.`,
      };
    }
  } catch {
    return {
      valid: false,
      byteLength: null,
      code: "serialization",
      path: "$",
      reason: "Content could not be serialized and measured as JSON.",
    };
  }

  function reject(
    path: string,
    reason: string,
    code: "depth" | "structure" = "structure",
  ): DocumentContentFailure {
    return { valid: false, byteLength, code, path, reason };
  }

  function inspectNode(
    node: unknown,
    parent: string | null,
    depth: number,
    path: string,
  ): DocumentContentFailure | null {
    if (!isRecord(node)) return reject(path, "Expected a document node object.");
    if (typeof node.type !== "string") return reject(`${path}.type`, "Expected a node type.");
    if (depth > MAX_DEPTH) return reject(path, "Document nesting exceeds the depth limit.", "depth");

    const type = node.type;
    if (parent === null && type !== "doc") return reject(`${path}.type`, "Expected the document root.");
    if (parent === "doc" && !blockTypes.has(type)) return reject(`${path}.type`, "Expected a supported block node.");
    if ((parent === "paragraph" || parent === "heading") && !inlineTypes.has(type)) {
      return reject(`${path}.type`, "Expected text or a line break inside a text block.");
    }
    if (parent === "bulletList" && type !== "listItem") return reject(`${path}.type`, "Expected a list item.");
    if (parent === "listItem" && !blockTypes.has(type)) return reject(`${path}.type`, "Expected a supported block inside a list item.");

    if (node.attrs !== undefined) {
      if (!isRecord(node.attrs)) return reject(`${path}.attrs`, "Expected an attribute object.");
      if (type !== "heading" && Object.keys(node.attrs).length !== 0) {
        return reject(`${path}.attrs`, "This node does not support attributes.");
      }
    }
    if (type === "heading" && (!isRecord(node.attrs) || node.attrs.level !== 2)) {
      return reject(`${path}.attrs.level`, "Only level-two headings are supported.");
    }

    if (node.marks !== undefined) {
      if (!inlineTypes.has(type)) return reject(`${path}.marks`, "Only inline nodes support marks.");
      if (!Array.isArray(node.marks)) return reject(`${path}.marks`, "Expected an array of marks.");
      let markFailure: DocumentContentFailure | null = null;
      node.marks.every((mark, index) => {
        const markPath = `${path}.marks[${index}]`;
        if (!isRecord(mark) || typeof mark.type !== "string" || !markTypes.has(mark.type)) {
          markFailure = reject(`${markPath}.type`, "Expected a supported formatting mark.");
        } else if (mark.attrs !== undefined && (!isRecord(mark.attrs) || Object.keys(mark.attrs).length !== 0)) {
          markFailure = reject(`${markPath}.attrs`, "This mark does not support attributes.");
        }
        return markFailure === null;
      });
      if (markFailure) return markFailure;
    }

    if (type === "text") {
      if (typeof node.text !== "string" || node.text.length === 0) return reject(`${path}.text`, "Expected nonempty text.");
      return node.content === undefined ? null : reject(`${path}.content`, "Text nodes cannot contain child nodes.");
    }
    if (node.text !== undefined) return reject(`${path}.text`, "Only text nodes can contain text.");
    if (type === "hardBreak") {
      return node.content === undefined ? null : reject(`${path}.content`, "Line breaks cannot contain child nodes.");
    }

    const children = node.content === undefined ? [] : node.content;
    if (!Array.isArray(children)) return reject(`${path}.content`, "Expected an array of child nodes.");
    if ((type === "doc" || type === "bulletList") && children.length === 0) {
      return reject(`${path}.content`, "This node must contain at least one child.");
    }
    if (type === "listItem" && (!isRecord(children[0]) || children[0].type !== "paragraph")) {
      return reject(`${path}.content[0]`, "A list item must begin with a paragraph.");
    }
    let childFailure: DocumentContentFailure | null = null;
    children.every((child, index) => {
      childFailure = inspectNode(child, type, depth + 1, `${path}.content[${index}]`);
      return childFailure === null;
    });
    return childFailure;
  }

  return inspectNode(value, null, 0, "$") ?? { valid: true, byteLength };
}

export function isDocumentContent(value: unknown): value is JSONContent {
  return inspectDocumentContent(value).valid;
}

export function validateSaveDocumentInput(value: unknown): ActionResult<SaveDocumentInput> {
  if (!isRecord(value) || !isDocumentId(value.id)) {
    return { data: null, error: "Choose a valid document before saving." };
  }
  if (typeof value.title !== "string" || value.title.trim().length === 0) {
    return { data: null, error: "Enter a document title before saving." };
  }
  if (value.title.length > MAX_TITLE_LENGTH) {
    return { data: null, error: `Keep the title to ${MAX_TITLE_LENGTH} characters or fewer.` };
  }
  const content = inspectDocumentContent(value.content);
  if (!content.valid) {
    const messages = {
      size: "The document’s total saved content exceeds 500 kB. Shorten it before saving.",
      depth: "The document has too many nested lists. Simplify its structure before saving.",
      structure: "The document contains unsupported formatting. Remove it before saving.",
      serialization: "The document content couldn’t be read for saving. Please try again.",
    };
    return {
      data: null,
      error: messages[content.code],
    };
  }
  return { data: { id: value.id, title: value.title, content: value.content as JSONContent }, error: null };
}
