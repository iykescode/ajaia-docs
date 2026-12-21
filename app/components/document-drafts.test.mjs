import assert from "node:assert/strict";
import test from "node:test";
import { documentDraftsReducer } from "./document-drafts.ts";

function document(id = "first", title = "First document") {
  return {
    id,
    owner_id: "demo-user",
    title,
    content: { type: "doc", content: [{ type: "paragraph" }] },
    created_at: "2026-12-20T10:00:00Z",
    updated_at: "2026-12-20T10:00:00Z",
  };
}

function loaded(record = document()) {
  return documentDraftsReducer({}, { type: "loaded", document: record });
}

test("a successful save confirms the submitted revision without overwriting later edits", () => {
  let state = loaded();
  state = documentDraftsReducer(state, {
    type: "changed",
    id: "first",
    patch: { title: "Submitted title" },
  });
  const submitted = structuredClone(state.first);
  state = documentDraftsReducer(state, { type: "save-started", id: "first" });
  const laterContent = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Still typing" }] }],
  };
  state = documentDraftsReducer(state, {
    type: "changed",
    id: "first",
    patch: { title: "Newer title", content: laterContent },
  });
  state = documentDraftsReducer(state, {
    type: "save-succeeded",
    id: "first",
    revision: submitted.revision,
    document: {
      ...submitted.document,
      updated_at: "2026-12-20T10:05:00Z",
    },
  });

  assert.equal(state.first.document.title, "Newer title");
  assert.deepEqual(state.first.document.content, laterContent);
  assert.equal(state.first.document.updated_at, "2026-12-20T10:05:00Z");
  assert.equal(state.first.savedRevision, submitted.revision);
  assert.ok(state.first.revision > state.first.savedRevision);
  assert.equal(state.first.saving, false);
});

test("a failed save retains both title and rich-text content and keeps the error visible while editing", () => {
  const content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Keep me", marks: [{ type: "bold" }] }] }],
  };
  let state = loaded();
  state = documentDraftsReducer(state, {
    type: "changed",
    id: "first",
    patch: { title: "Unsaved rename", content },
  });
  state = documentDraftsReducer(state, { type: "save-started", id: "first" });
  const beforeFailure = structuredClone(state.first);
  state = documentDraftsReducer(state, {
    type: "save-failed",
    id: "first",
    error: "Couldn’t save. Try again.",
  });

  assert.deepEqual(state.first.document, beforeFailure.document);
  assert.equal(state.first.revision, beforeFailure.revision);
  assert.equal(state.first.savedRevision, 0);
  assert.equal(state.first.saving, false);
  assert.equal(state.first.saveError, "Couldn’t save. Try again.");

  state = documentDraftsReducer(state, {
    type: "changed",
    id: "first",
    patch: { title: "Continue editing" },
  });
  assert.deepEqual(state.first.document.content, content);
  assert.equal(state.first.saveError, "Couldn’t save. Try again.");

  state = documentDraftsReducer(state, { type: "save-started", id: "first" });
  assert.equal(state.first.saveError, null);
  assert.equal(state.first.saving, true);
});

test("opening another document and reopening a dirty draft keeps each document’s edits separate", () => {
  let state = loaded();
  state = documentDraftsReducer(state, {
    type: "changed",
    id: "first",
    patch: { title: "Unsaved first title" },
  });
  const firstDraft = state.first;
  state = documentDraftsReducer(state, {
    type: "loaded",
    document: document("second", "Second document"),
  });
  state = documentDraftsReducer(state, {
    type: "changed",
    id: "second",
    patch: { title: "Unsaved second title" },
  });
  state = documentDraftsReducer(state, {
    type: "loaded",
    document: document("first", "Stale database title"),
  });

  assert.strictEqual(state.first, firstDraft);
  assert.equal(state.first.document.title, "Unsaved first title");
  assert.equal(state.second.document.title, "Unsaved second title");
  assert.notEqual(state.first.revision, state.first.savedRevision);
  assert.notEqual(state.second.revision, state.second.savedRevision);
});

test("a normal save clears dirty status and updates metadata without mutating the previous state", () => {
  const original = loaded();
  const changed = documentDraftsReducer(original, {
    type: "changed",
    id: "first",
    patch: { title: "Saved rename" },
  });
  let state = documentDraftsReducer(changed, { type: "save-started", id: "first" });
  state = documentDraftsReducer(state, {
    type: "save-succeeded",
    id: "first",
    revision: changed.first.revision,
    document: { ...changed.first.document, updated_at: "2026-12-20T11:00:00Z" },
  });

  assert.equal(state.first.revision, state.first.savedRevision);
  assert.equal(state.first.document.title, "Saved rename");
  assert.equal(state.first.document.updated_at, "2026-12-20T11:00:00Z");
  assert.equal(state.first.saveError, null);
  assert.equal(state.first.saving, false);
  assert.equal(original.first.document.title, "First document");
  assert.equal(original.first.revision, 0);
  assert.equal(changed.first.document.updated_at, "2026-12-20T10:00:00Z");
});

test("a pending save cannot be replaced by a repeated load", () => {
  let state = loaded();
  state = documentDraftsReducer(state, { type: "save-started", id: "first" });
  const pending = state;
  state = documentDraftsReducer(state, {
    type: "loaded",
    document: document("first", "Unexpected replacement"),
  });

  assert.strictEqual(state, pending);
  assert.equal(state.first.document.title, "First document");
  assert.equal(state.first.saving, true);
});
