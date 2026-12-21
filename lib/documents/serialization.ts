import type { SaveDocumentInput } from "./types";

export function prepareDocumentSave(input: SaveDocumentInput): SaveDocumentInput {
  // ProseMirror keeps node attrs in null-prototype objects. Flight encodes those
  // as temporary client references ($T), not readable server-side attributes.
  // A JSON round-trip preserves the Tiptap JSON while making every object plain.
  return JSON.parse(JSON.stringify(input)) as SaveDocumentInput;
}
