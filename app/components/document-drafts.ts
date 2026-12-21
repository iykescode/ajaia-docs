import type { JSONContent } from "@tiptap/react";
import type { DocumentRecord } from "@/lib/documents/types";

export type DocumentDraft = {
  document: DocumentRecord;
  revision: number;
  savedRevision: number;
  saving: boolean;
  saveError: string | null;
};

export type DraftsState = Record<string, DocumentDraft>;

export type DraftsAction =
  | { type: "loaded"; document: DocumentRecord }
  | {
      type: "changed";
      id: string;
      patch: { title?: string; content?: JSONContent };
    }
  | { type: "save-started"; id: string }
  | {
      type: "save-succeeded";
      id: string;
      document: DocumentRecord;
      revision: number;
    }
  | { type: "save-failed"; id: string; error: string };

export function documentDraftsReducer(
  state: DraftsState,
  action: DraftsAction,
): DraftsState {
  if (action.type === "loaded") {
    const existing = state[action.document.id];

    // Reopening must not replace a draft or an in-flight save with database data.
    if (
      existing &&
      (existing.revision !== existing.savedRevision || existing.saving)
    ) {
      return state;
    }

    return {
      ...state,
      [action.document.id]: {
        document: action.document,
        revision: 0,
        savedRevision: 0,
        saving: false,
        saveError: null,
      },
    };
  }

  const draft = state[action.id];
  if (!draft) return state;

  switch (action.type) {
    case "changed": {
      const title = action.patch.title ?? draft.document.title;
      const content = action.patch.content ?? draft.document.content;
      if (title === draft.document.title && content === draft.document.content) {
        return state;
      }

      return {
        ...state,
        [action.id]: {
          ...draft,
          document: { ...draft.document, title, content },
          revision: draft.revision + 1,
        },
      };
    }
    case "save-started":
      return {
        ...state,
        [action.id]: { ...draft, saving: true, saveError: null },
      };
    case "save-succeeded":
      return {
        ...state,
        [action.id]: {
          ...draft,
          // A response only confirms the submitted revision; later typing stays unsaved.
          document: {
            ...draft.document,
            updated_at: action.document.updated_at,
          },
          savedRevision: action.revision,
          saving: false,
          saveError: null,
        },
      };
    case "save-failed":
      return {
        ...state,
        [action.id]: { ...draft, saving: false, saveError: action.error },
      };
  }
}
