"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  createDocument,
  getDocument,
  listDocuments,
  saveDocument, shareDocumentWithBob,
} from "@/lib/documents/actions";
import type { DocumentSummary } from "@/lib/documents/types";
import { prepareDocumentSave } from "@/lib/documents/serialization";
import DocumentEditor from "./document-editor";
import { documentDraftsReducer } from "./document-drafts";
import styles from "./documents-workspace.module.css";
import { ShareButton } from "../share-button";

export default function DocumentsWorkspace({
                                             activeUser = "alice",
                                           }: { activeUser?: "alice" | "bob" }) {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [drafts, dispatch] = useReducer(documentDraftsReducer, {});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [operation, setOperation] = useState<string | null>("list");
  const [error, setError] = useState<string | null>(null);
  const opening = useRef(false);
  const hasOpenedDocument = useRef(false);
  const saving = useRef(new Set<string>());

  const loadDocuments = useCallback(() => {
    if (opening.current) return;
    opening.current = true;

    startTransition(async () => {
      setOperation("list");
      setError(null);
      try {
        const result = await listDocuments();
        if (result.error !== null) {
          setError(result.error);
          return;
        }

        setDocuments(result.data);
        // A list retry must not replace the content of an already mounted Tiptap instance.
        if (hasOpenedDocument.current) return;
        const first = result.data[0];
        if (!first) return;

        const opened = await getDocument(first.id);
        if (opened.error !== null) {
          setError(opened.error);
          return;
        }
        dispatch({ type: "loaded", document: opened.data });
        hasOpenedDocument.current = true;
        setSelectedId((current) => current ?? opened.data.id);
      } catch {
        setError("Couldn’t load your documents. Check your connection and try again.");
      } finally {
        setOperation(null);
        opening.current = false;
      }
    });
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const hasUnsavedChanges = Object.values(drafts).some(
    (draft) => draft.revision !== draft.savedRevision,
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [hasUnsavedChanges]);

  function openDocument(id: string) {
    if (opening.current || selectedId === id) return;
    setError(null);

    // Reopen clean documents from Supabase, but never replace unsaved edits with a database copy.
    const cached = drafts[id];
    if (
      cached &&
      (cached.revision !== cached.savedRevision || cached.saving || cached.saveError)
    ) {
      hasOpenedDocument.current = true;
      setSelectedId(id);
      return;
    }

    opening.current = true;
    setOperation(id);
    startTransition(async () => {
      try {
        const result = await getDocument(id);
        if (result.error !== null) {
          setError(result.error);
          return;
        }
        dispatch({ type: "loaded", document: result.data });
        hasOpenedDocument.current = true;
        setSelectedId(result.data.id);
      } catch {
        setError("Couldn’t open that document. Your current edits are still here.");
      } finally {
        setOperation(null);
        opening.current = false;
      }
    });
  }

  function newDocument() {
    if (opening.current) return;
    opening.current = true;
    setOperation("create");
    setError(null);

    startTransition(async () => {
      try {
        const result = await createDocument();
        if (result.error !== null) {
          setError(result.error);
          return;
        }
        setDocuments((current) => [result.data, ...current]);
        dispatch({ type: "loaded", document: result.data });
        hasOpenedDocument.current = true;
        setSelectedId(result.data.id);
      } catch {
        setError("Couldn’t create a document. Your current edits are still here.");
      } finally {
        setOperation(null);
        opening.current = false;
      }
    });
  }

  function saveSelectedDocument() {
    if (!selectedId || saving.current.has(selectedId)) return;
    const draft = drafts[selectedId];
    if (!draft) return;

    // Save an immutable snapshot; typing may continue while this request is in flight.
    const { document, revision } = draft;
    saving.current.add(document.id);
    dispatch({ type: "save-started", id: document.id });
    startTransition(async () => {
      try {
        const result = await saveDocument(prepareDocumentSave({
          id: document.id,
          title: document.title,
          content: document.content,
        }));
        if (result.error !== null) {
          dispatch({ type: "save-failed", id: document.id, error: result.error });
          return;
        }

        dispatch({
          type: "save-succeeded",
          id: document.id,
          document: result.data,
          revision,
        });
        setDocuments((current) => current.map((item) =>
          item.id === document.id
            ? {
                ...item,
                id: result.data.id,
                title: result.data.title,
                updated_at: result.data.updated_at,
              }
            : item,
        ));
      } catch {
        dispatch({
          type: "save-failed",
          id: document.id,
          error: "Couldn’t save the document.",
        });
      } finally {
        saving.current.delete(document.id);
      }
    });
  }

  const selected = selectedId ? drafts[selectedId] : null;

  return (
    <>
      <section className={styles.documents} aria-labelledby="my-documents-heading">
        <div className={styles.header}>
          <h2 id="my-documents-heading">My documents</h2>
          <button type="button" disabled={operation !== null} onClick={newDocument}>
            {operation === "create" ? "Creating…" : "New document"}
          </button>
        </div>
        <p className={styles.hint}>
          Demo workspace · Unsaved edits stay here while you switch documents.
        </p>
        {operation === "list" && <p role="status">Loading documents…</p>}
        {error && (
          <div className={styles.error}>
            <p role="alert">{error}</p>
            <button type="button" disabled={operation !== null} onClick={loadDocuments}>
              Retry loading
            </button>
          </div>
        )}
        {[
          { title: "Owned by me", items: documents.filter((doc) => doc.isOwned !== false) },
          { title: "Shared with me", items: documents.filter((doc) => doc.isOwned === false) },
        ].map(({ title, items }) => (
            <div key={title}>
              <h3>{title}</h3>
              {items.length === 0 ? (
                  operation === null && !error && <p>No documents yet.</p>
              ) : (
                  <ul className={styles.list}>
                    {items.map((document) => {
                      const draft = drafts[document.id];
                      const dirty = draft && draft.revision !== draft.savedRevision;

                      return (
                          <li key={document.id}>
                            <button
                                type="button"
                                aria-current={selectedId === document.id ? "true" : undefined}
                                disabled={operation !== null}
                                onClick={() => openDocument(document.id)}
                            >
                <span className={styles.documentTitle}>
                  {(draft?.document.title ?? document.title).trim() || "Untitled document"}
                </span>
                              <span className={styles.documentState}>
                  {operation === document.id ? "Opening…"
                      : draft?.saving ? "Saving…"
                          : draft?.saveError ? "Save failed"
                              : dirty ? "Unsaved"
                                  : selectedId === document.id ? "Open"
                                      : ""}
                </span>
                            </button>
                            {activeUser === "alice" && document.isOwned !== false && (
                                <ShareButton id={document.id} shareAction={shareDocumentWithBob} />
                            )}
                          </li>
                      );
                    })}
                  </ul>
              )}
            </div>
        ))}
      </section>

      {selected ? (
        <DocumentEditor
          // A separate editor instance keeps undo history from crossing document boundaries.
          key={selected.document.id}
          draft={selected}
          readOnly={documents.find((doc) => doc.id === selected.document.id)?.isOwned === false}
          onChange={(patch) => dispatch({ type: "changed", id: selected.document.id, patch })}
          onSave={saveSelectedDocument}
        />
      ) : operation !== null ? (
        <p className="editor-loading" role="status">
          Loading editor…
        </p>
      ) : (
        <p className={styles.empty}>
          Choose a document above or create a new document to start writing.
        </p>
      )}
    </>
  );
}
