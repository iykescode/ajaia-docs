"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type JSONContent,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { MAX_DOCUMENT_BYTES } from "@/lib/documents/validation";
import type { DocumentDraft } from "./document-drafts";
import styles from "./document-editor.module.css";

type DocumentEditorProps = {
  draft: DocumentDraft;
  onChange: (patch: { title?: string; content?: JSONContent }) => void;
  onSave: () => void;
  readOnly?: boolean;
};

export default function DocumentEditor({
                                         draft,
                                         readOnly = false,
                                         onChange,
                                         onSave,
                                       }: DocumentEditorProps) {
  const [importMessage, setImportMessage] = useState("");
  const contentBytes = useMemo(
      () => new TextEncoder().encode(JSON.stringify(draft.document.content)).length,
      [draft.document.content],
  );
  const editor = useEditor({
    // Client components are still prerendered by Next.js; defer Tiptap's DOM setup.
    immediatelyRender: false,
    editable: !readOnly,
    shouldRerenderOnTransaction: false,
    extensions: [
      StarterKit.configure({
        // Keep pasted content and keyboard shortcuts within this slice's formats.
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: false,
        orderedList: false,
        strike: false,
        // The document title is separate, so body headings use level two.
        heading: { levels: [2] },
      }),
    ],
    content: draft.document.content,
    editorProps: {
      attributes: {
        class: styles.content,
        role: "textbox",
        "aria-multiline": "true",
        "aria-readonly": readOnly ? "true" : "false",
        "aria-labelledby": "document-body-label",
      },
    },
    onUpdate: ({ editor }) => {
      if (!readOnly) onChange({ content: editor.getJSON() });
    },
  });

  // Selection changes don't necessarily change the document, but must update pressed states.
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      underline: editor?.isActive("underline") ?? false,
      heading: editor?.isActive("heading", { level: 2 }) ?? false,
      bulletList: editor?.isActive("bulletList") ?? false,
    }),
  });

  const controls = [
    {
      label: "Bold",
      active: active?.bold,
      command: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      label: "Italic",
      active: active?.italic,
      command: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      label: "Underline",
      active: active?.underline,
      command: () => editor?.chain().focus().toggleUnderline().run(),
    },
    {
      label: "Heading",
      active: active?.heading,
      command: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: "Bullet list",
      active: active?.bulletList,
      command: () => editor?.chain().focus().toggleBulletList().run(),
    },
  ];

  async function importText(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !editor || readOnly) return;
    setImportMessage("");
    if (!/\.txt$/i.test(file.name) || file.size > 25_000) {
      setImportMessage("Choose a .txt file no larger than 25 KB.");
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) {
        setImportMessage("That file has no text to import.");
        return;
      }
      // Insert text nodes, not HTML, so a text file cannot add markup.
      const paragraphs = text.split(/\r\n|\r|\n/).map((line): JSONContent => ({
        type: "paragraph",
        ...(line.length ? { content: [{ type: "text", text: line }] } : {}),
      }));
      const added = editor.chain().focus("end").insertContent(paragraphs).run();
      setImportMessage(added ? "Text imported. Choose Save to keep it." : "Couldn’t insert that text.");
    } catch {
      setImportMessage("Couldn’t read that file.");
    }
  }

  return (
      <section className={styles.document} aria-label="Document editor">
        <div className={styles.titleArea}>
          <label className={styles.label} htmlFor="document-title">
            Document title
          </label>
          <input
              id="document-title"
              className={styles.title}
              type="text"
              value={draft.document.title}
              maxLength={200}
              readOnly={readOnly}
              disabled={!editor}
              placeholder="Untitled document"
              onChange={(event) => onChange({ title: event.target.value })}
          />
        </div>

        <div className={styles.bodyArea}>
          <p id="document-body-label" className={styles.label}>
            Document content
          </p>
          {!readOnly && (
              <>
                <div className={styles.toolbar} role="group" aria-label="Text formatting">
                  {controls.map((control) => (
                      <button
                          key={control.label}
                          type="button"
                          aria-pressed={control.active ?? false}
                          disabled={!editor}
                          // Keep the text selection when clicking a formatting control with the mouse.
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={control.command}
                      >
                        {control.label}
                      </button>
                  ))}
                </div>
                <label
                    className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-green-800 px-3 py-1.5 text-sm font-medium text-green-900 hover:bg-green-50 focus-within:ring-2 focus-within:ring-green-800"
                >
                  <span>Import .txt</span>
                  <span className="text-xs font-normal">Up to 25 KB</span>
                  <input
                      className="sr-only"
                      type="file"
                      accept=".txt,text/plain"
                      onChange={importText}
                      disabled={!editor}
                  />
                </label>
                {importMessage && <p role="status">{importMessage}</p>}
              </>
          )}
          {editor ? (
              <EditorContent editor={editor} />
          ) : (
              <p className={styles.loading} role="status">
                Loading editor…
              </p>
          )}
        </div>

        {readOnly ? (
            <p className={styles.storageNote}>View only · Shared with you</p>
        ) : (
            <footer className={styles.footer}>
              <div className={styles.saveInfo}>
                <p
                    className={styles.status}
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                >
                  {draft.saving
                      ? "Saving…"
                      : draft.revision === draft.savedRevision
                          ? "Saved to Supabase"
                          : "Unsaved changes"}
                </p>
                {draft.saveError && (
                    <p className={styles.saveError} role="alert">
                      {draft.saveError} Your edits are still here. Try saving again.
                    </p>
                )}
                {contentBytes >= MAX_DOCUMENT_BYTES * 0.9 && (
                    <p className={contentBytes > MAX_DOCUMENT_BYTES ? styles.saveError : styles.storageNote}>
                      {contentBytes > MAX_DOCUMENT_BYTES
                          ? "This document is over 500 KB. Shorten it before saving."
                          : "This document is nearing the 500 KB limit."}
                    </p>
                )}
                <p className={styles.storageNote}>
                  Rename this document by editing its title, then choose Save.
                </p>
              </div>
              <button
                  className={styles.saveButton}
                  type="button"
                  disabled={!editor || draft.saving}
                  onClick={onSave}
              >
                {draft.saving ? "Saving…" : "Save"}
              </button>
            </footer>
        )}
      </section>
  );
}
