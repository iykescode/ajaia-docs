import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_DOCUMENT_BYTES,
  inspectDocumentContent,
  isDocumentContent,
  isDocumentId,
  validateSaveDocumentInput,
} from "./validation.ts";

const id = "7c186407-012c-4ef2-a9a0-a779543c96d0";
const paragraph = { type: "paragraph", content: [{ type: "text", text: "A thought" }] };
const doc = { type: "doc", content: [paragraph] };

function documentWithText(text) {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

function documentAtByteLength(byteLength, character = "x") {
  const textBytes = byteLength - Buffer.byteLength(JSON.stringify(documentWithText("")), "utf8");
  const characterBytes = Buffer.byteLength(character, "utf8");
  return documentWithText(character.repeat(Math.floor(textBytes / characterBytes)) + "x".repeat(textBytes % characterBytes));
}

test("accepts all supported formatting, including nested bullet lists and marked line breaks", () => {
  assert.equal(isDocumentContent({ type: "doc", content: [
    { type: "heading", attrs: { level: 2 }, content: [
      { type: "text", text: "Heading", marks: [{ type: "bold" }, { type: "italic" }, { type: "underline" }] },
      { type: "hardBreak", marks: [{ type: "bold" }] },
    ] },
    { type: "bulletList", content: [{ type: "listItem", content: [paragraph,
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] },
    ] }] },
  ] }), true);
});

test("rejects content outside the editor schema and malformed document structure", () => {
  for (const content of [
    null, [], { type: "doc" }, { type: "doc", content: [] },
    { type: "doc", content: [{ type: "image", attrs: { src: "https://example.test" } }] },
    { type: "doc", content: [{ type: "text", text: "missing paragraph" }] },
    { type: "doc", content: [{ type: "heading", attrs: { level: 1 } }] },
    { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "linked", marks: [{ type: "link" }] }] }] },
    { type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "heading", attrs: { level: 2 } }] }] }] },
  ]) assert.equal(isDocumentContent(content), false);
});

test("rejects oversized multibyte text, cyclic input, and excessive nesting", () => {
  assert.equal(isDocumentContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "🙂".repeat(130_000) }] }] }), false);
  const cycle = { type: "doc", content: [] };
  cycle.content.push(cycle);
  assert.equal(isDocumentContent(cycle), false);

  let nested = { type: "bulletList", content: [{ type: "listItem", content: [paragraph] }] };
  for (let i = 0; i < 40; i++) {
    nested = { type: "bulletList", content: [{ type: "listItem", content: [paragraph, nested] }] };
  }
  assert.equal(isDocumentContent({ type: "doc", content: [nested] }), false);
});

test("validates untrusted save IDs and titles and preserves valid input without normalization", () => {
  assert.equal(isDocumentId(id), true);
  assert.equal(isDocumentId("not-a-document"), false);
  for (const input of [null, {}, { id, title: "", content: doc }, { id, title: "   ", content: doc }, { id, title: "x".repeat(201), content: doc }]) {
    assert.notEqual(validateSaveDocumentInput(input).error, null);
  }
  assert.deepEqual(validateSaveDocumentInput({ id, title: " My title ", content: doc }), {
    data: { id, title: " My title ", content: doc }, error: null,
  });
});

test("accepts the exact 500000-byte limit and rejects one byte more for ASCII and multibyte content", () => {
  for (const character of ["x", "🙂"]) {
    const boundary = documentAtByteLength(MAX_DOCUMENT_BYTES, character);
    assert.equal(Buffer.byteLength(JSON.stringify(boundary), "utf8"), MAX_DOCUMENT_BYTES);
    assert.deepEqual(inspectDocumentContent(boundary), { valid: true, byteLength: MAX_DOCUMENT_BYTES });
    assert.equal(isDocumentContent(boundary), true);

    const tooLarge = documentAtByteLength(MAX_DOCUMENT_BYTES + 1, character);
    assert.equal(Buffer.byteLength(JSON.stringify(tooLarge), "utf8"), MAX_DOCUMENT_BYTES + 1);
    const inspection = inspectDocumentContent(tooLarge);
    assert.equal(inspection.valid, false);
    assert.equal(inspection.code, "size");
    assert.equal(inspection.byteLength, MAX_DOCUMENT_BYTES + 1);
    assert.equal(inspection.path, "$");
    assert.equal(isDocumentContent(tooLarge), false);
  }
});

test("measures the complete serialized document without imposing a smaller per-text limit", () => {
  const longParagraph = documentWithText("x".repeat(100_000));
  const accepted = inspectDocumentContent(longParagraph);
  assert.equal(accepted.valid, true);
  assert.equal(accepted.byteLength, Buffer.byteLength(JSON.stringify(longParagraph), "utf8"));

  const manyParagraphs = { type: "doc", content: Array.from({ length: 5 }, () => longParagraph.content[0]) };
  const rejected = inspectDocumentContent(manyParagraphs);
  assert.equal(rejected.valid, false);
  assert.equal(rejected.code, "size");
  assert.equal(rejected.byteLength, Buffer.byteLength(JSON.stringify(manyParagraphs), "utf8"));
  assert.ok(rejected.byteLength > MAX_DOCUMENT_BYTES);
});

test("identifies the exact unsupported-format path without including document text in diagnostics", () => {
  const unsupported = { type: "doc", content: [{ type: "paragraph", content: [
    { type: "text", text: "Private text must not enter diagnostics", marks: [{ type: "link" }] },
  ] }] };
  const result = inspectDocumentContent(unsupported);
  assert.equal(result.valid, false);
  assert.equal(result.code, "structure");
  assert.equal(result.path, "$.content[0].content[0].marks[0].type");
  assert.equal(JSON.stringify(result).includes("Private text"), false);

  const attrs = inspectDocumentContent({ type: "doc", content: [{ type: "paragraph", attrs: { dir: null } }] });
  assert.equal(attrs.valid, false);
  assert.equal(attrs.code, "structure");
  assert.equal(attrs.path, "$.content[0].attrs");
});

test("separates serialization and depth failures from the size limit", () => {
  const cycle = { type: "doc", content: [] };
  cycle.content.push(cycle);
  for (const value of [cycle, undefined, 1n]) {
    const result = inspectDocumentContent(value);
    assert.equal(result.valid, false);
    assert.equal(result.code, "serialization");
    assert.equal(result.byteLength, null);
    assert.equal(result.path, "$");
  }

  let nested = { type: "bulletList", content: [{ type: "listItem", content: [paragraph] }] };
  for (let i = 0; i < 40; i++) {
    nested = { type: "bulletList", content: [{ type: "listItem", content: [paragraph, nested] }] };
  }
  const result = inspectDocumentContent({ type: "doc", content: [nested] });
  assert.equal(result.valid, false);
  assert.equal(result.code, "depth");
  assert.equal(typeof result.byteLength, "number");
  assert.match(result.path, /^\$\.content\[0\]/);
});

test("returns separate friendly save errors for size, nesting, unsupported formatting, and serialization", () => {
  const base = { id, title: "A valid title" };
  const oversized = validateSaveDocumentInput({ ...base, content: documentAtByteLength(MAX_DOCUMENT_BYTES + 1) });
  assert.match(oversized.error, /total saved content exceeds 500 kB/);

  const unsupported = validateSaveDocumentInput({ ...base, content: { type: "doc", content: [{ type: "image" }] } });
  assert.match(unsupported.error, /unsupported formatting/);
  assert.doesNotMatch(unsupported.error, /large|500 kB/);

  const unreadable = validateSaveDocumentInput({ ...base, content: undefined });
  assert.match(unreadable.error, /couldn’t be read/);

  let nested = { type: "bulletList", content: [{ type: "listItem", content: [paragraph] }] };
  for (let i = 0; i < 40; i++) {
    nested = { type: "bulletList", content: [{ type: "listItem", content: [paragraph, nested] }] };
  }
  const tooDeep = validateSaveDocumentInput({ ...base, content: { type: "doc", content: [nested] } });
  assert.match(tooDeep.error, /too many nested lists/);
});
