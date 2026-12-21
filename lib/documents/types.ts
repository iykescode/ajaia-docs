import type { JSONContent } from "@tiptap/react";

export type DocumentRecord = {
  id: string;
  owner_id: string;
  title: string;
  content: JSONContent;
  created_at: string;
  updated_at: string;
};

export type DocumentSummary = Pick<DocumentRecord, "id" | "title" | "updated_at"> & { isOwned?: boolean };

export type SaveDocumentInput = Pick<DocumentRecord, "id" | "title" | "content">;

export type ActionResult<T> =
  | { data: T; error: null }
  | { data: null; error: string };
