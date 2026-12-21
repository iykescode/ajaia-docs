"use server";

import { createDemoClient, DemoSetupError } from "../supabase/server";
import type {
  ActionResult,
  DocumentRecord,
  DocumentSummary,
  SaveDocumentInput,
} from "./types";
import { isDocumentContent, isDocumentId, validateSaveDocumentInput } from "./validation";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";

const documentFields = "id,owner_id,title,content,created_at,updated_at";

function failure<T>(error: unknown, fallback: string): ActionResult<T> {
  return { data: null, error: error instanceof DemoSetupError ? error.message : fallback };
}

export async function shareDocumentWithBob(id: string) {
  const bobId = process.env.SUPABASE_DEMO_BOB_ID;
  if (!isDocumentId(id) || !bobId || !isDocumentId(bobId)) {
    return { error: "Sharing isn’t configured or the document is invalid." };
  }
  try {
    const { supabase, ownerId } = await createDemoClient();
    if (ownerId === bobId) return { error: "Switch to Alice to share a document." };
    const { error } = await supabase.rpc("share_demo_document", {
      doc_id: id,
      recipient_id: bobId,
    });
    if (error) {
      console.error("Share RPC failed:", error.code, error.message);
    }
    return { error: error ? "Couldn’t share this document. Check that you own it." : null };
  } catch {
    return { error: "Couldn’t share this document. Try again." };
  }
}

export async function switchDemoUser(formData: FormData) {
  const user = formData.get("user");
  if (user !== "alice" && user !== "bob") return;

  (await cookies()).set("demo-user", user, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  redirect("/");
}

export async function listDocuments(): Promise<ActionResult<DocumentSummary[]>> {
  try {
    const { supabase, ownerId } = await createDemoClient();
    const { data, error } = await supabase
        .from("documents")
        .select("id,title,updated_at,owner_id")
        .order("updated_at", { ascending: false })
        .order("id", { ascending: true });

    if (error) {
      return { data: null, error: "Couldn’t load your documents. Check Supabase setup and try again." };
    }

    return {
      data: data.map(({ owner_id, ...doc }) => ({
        ...doc,
        isOwned: owner_id === ownerId,
      })),
      error: null,
    };
  } catch (error) {
    return failure(error, "Couldn’t load your documents. Check your connection and try again.");
  }
}

export async function getDocument(id: string): Promise<ActionResult<DocumentRecord>> {
  if (!isDocumentId(id)) return { data: null, error: "Choose a valid document to open." };

  try {
    const { supabase } = await createDemoClient();
    const { data, error } = await supabase
      .from("documents")
      .select(documentFields)
      .eq("id", id)
      .single();
    if (error || !data) return { data: null, error: "Couldn’t open this document. It may be unavailable or belong to another user." };
    if (!isDocumentContent(data.content)) {
      return { data: null, error: "This document contains unsupported content and couldn’t be opened." };
    }
    return { data, error: null };
  } catch (error) {
    return failure(error, "Couldn’t open this document. Check your connection and try again.");
  }
}

export async function createDocument(): Promise<ActionResult<DocumentRecord>> {
  try {
    const { supabase, ownerId } = await createDemoClient();
    // Ownership comes from the authenticated session, never from client-supplied data.
    const { data, error } = await supabase
      .from("documents")
      .insert({
        owner_id: ownerId,
        title: "Untitled document",
        content: { type: "doc", content: [{ type: "paragraph" }] },
      })
      .select(documentFields)
      .single();
    if (error || !data) return { data: null, error: "Couldn’t create a document. Your current edits are still here. Try again." };
    return { data, error: null };
  } catch (error) {
    return failure(error, "Couldn’t create a document. Your current edits are still here. Try again.");
  }
}

export async function saveDocument(input: SaveDocumentInput): Promise<ActionResult<DocumentRecord>> {
  const validated = validateSaveDocumentInput(input);
  if (validated.error !== null) return validated;

  try {
    const { supabase, ownerId } = await createDemoClient();
    const { id, title, content } = validated.data;
    const { data, error } = await supabase
      .from("documents")
      .update({ title, content })
      .eq("id", id)
      .eq("owner_id", ownerId)
      .select(documentFields)
      .single();
    // A successful HTTP request that updates zero visible rows is not a successful save.
    if (error || !data) return { data: null, error: "Couldn’t save this document." };
    return { data, error: null };
  } catch (error) {
    return failure(error, "Couldn’t save this document.");
  }
}
