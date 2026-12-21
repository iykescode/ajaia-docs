import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { DocumentRecord } from "../documents/types";
import { cookies } from "next/headers";

type Database = {
  public: {
    Tables: {
      documents: {
        Row: DocumentRecord;
        Insert: Pick<DocumentRecord, "owner_id" | "title" | "content"> &
          Partial<Pick<DocumentRecord, "id" | "created_at" | "updated_at">>;
        Update: Partial<Pick<DocumentRecord, "title" | "content">>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      share_demo_document: {
        Args: { doc_id: string; recipient_id: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export class DemoSetupError extends Error {}

function isServiceKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  // Detect a legacy service-role key accidentally placed in the public-key setting.
  try {
    const payload: unknown = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString());
    return typeof payload === "object" && payload !== null &&
      "role" in payload && payload.role === "service_role";
  } catch {
    return false;
  }
}

export async function createDemoClient() {
  const isBob = (await cookies()).get("demo-user")?.value === "bob";
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  const email = isBob
      ? process.env.SUPABASE_DEMO_BOB_EMAIL
      : process.env.SUPABASE_DEMO_EMAIL;
  const password = isBob
      ? process.env.SUPABASE_DEMO_BOB_PASSWORD
      : process.env.SUPABASE_DEMO_PASSWORD;

  if (!url || !key || !email || !password) {
    throw new DemoSetupError(
      "Supabase is not configured. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, " +
      "SUPABASE_DEMO_EMAIL and SUPABASE_DEMO_PASSWORD, then seed the demo user.",
    );
  }
  if (isServiceKey(key)) {
    throw new DemoSetupError("Use a Supabase publishable or anon key for the app, not a service key.");
  }

  // Every visitor uses this seeded demo identity until real user sign-in is added.
  // A fresh user session (never a service role) makes RLS apply to every database request.
  const supabase = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user || !data.session) {
    throw new DemoSetupError(
      "Couldn’t sign in as the demo user. Check the demo credentials and run the seed script.",
    );
  }

  return { supabase, ownerId: data.user.id };
}
