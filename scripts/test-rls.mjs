import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function required(name, fallback) {
  const value = process.env[name] || (fallback && process.env[fallback]);
  if (!value) throw new Error(`Set ${name}${fallback ? ` (or ${fallback})` : ""} before testing RLS.`);
  return value;
}

function client(url, key) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const content = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "RLS test content" }] }],
};

function assertDenied(result, message) {
  assert.equal(result.error?.code, "42501", message);
}

async function testRls() {
  const url = required("SUPABASE_URL");
  const publicKey = required("SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
  const secretKey = required("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  const admin = client(url, secretKey);
  const createdUsers = [];

  async function testUser() {
    const email = `ajaia-rls-${randomUUID()}@example.invalid`;
    const password = randomBytes(32).toString("base64url");
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error("Could not create an isolated RLS test user. Check the setup key.");
    createdUsers.push(data.user.id);
    const authenticated = client(url, publicKey);
    const signIn = await authenticated.auth.signInWithPassword({ email, password });
    if (signIn.error) throw new Error("Could not authenticate an isolated RLS test user.");
    return { id: data.user.id, client: authenticated };
  }

  try {
    const owner = await testUser();
    const other = await testUser();
    const anonymous = client(url, publicKey);

    const inserted = await owner.client.from("documents").insert({ title: "Owner document", content }).select().single();
    assert.equal(inserted.error, null, "An authenticated owner must be able to insert a document.");
    assert.equal(inserted.data.owner_id, owner.id, "New document ownership must default to the authenticated user.");
    const id = inserted.data.id;

    const otherInserted = await other.client.from("documents").insert({ title: "Other document", content }).select().single();
    assert.equal(otherInserted.error, null, "A second user must be able to create their own document.");

    const ownRead = await owner.client.from("documents").select().eq("id", id).single();
    assert.equal(ownRead.error, null, "The owner must be able to reopen their document.");
    assert.deepEqual(ownRead.data.content, content, "Tiptap JSON must round-trip without being converted to HTML.");

    const editedContent = {
      type: "doc",
      content: [{
        type: "paragraph",
        content: [{ type: "text", marks: [{ type: "underline" }], text: "Edited and saved" }],
      }],
    };
    const ownUpdate = await owner.client.from("documents").update({ title: "Renamed document", content: editedContent }).eq("id", id).select().single();
    assert.equal(ownUpdate.error, null, "The owner must be able to save and rename.");
    assert.equal(ownUpdate.data.title, "Renamed document");

    const foreignRead = await other.client.from("documents").select("id").eq("id", id);
    assert.equal(foreignRead.error, null);
    assert.deepEqual(foreignRead.data, [], "Another user's document must be invisible, even when its ID is known.");
    const ownerCollection = await owner.client.from("documents").select("id");
    assert.equal(ownerCollection.error, null);
    assert.deepEqual(ownerCollection.data.map((row) => row.id), [id], "The document list must contain only the current owner's rows.");

    const foreignInsert = await other.client.from("documents").insert({ owner_id: owner.id, title: "Forged owner", content });
    assertDenied(foreignInsert, "A user must not insert a document owned by another user.");

    const foreignUpdate = await other.client.from("documents").update({ title: "Unauthorized edit" }).eq("id", id).select("id");
    assert.equal(foreignUpdate.error, null);
    assert.deepEqual(foreignUpdate.data, [], "A user must not update another user's row.");

    const transfer = await owner.client.from("documents").update({ owner_id: other.id }).eq("id", id);
    assertDenied(transfer, "WITH CHECK must reject changing a document's owner.");

    assertDenied(await anonymous.from("documents").select("id"), "Anonymous reads must be denied.");
    assertDenied(await anonymous.from("documents").insert({ owner_id: owner.id, title: "Anonymous insert", content }), "Anonymous inserts must be denied.");
    assertDenied(await anonymous.from("documents").update({ title: "Anonymous edit" }).eq("id", id), "Anonymous updates must be denied.");

    // Deletion is outside this slice, so no client role receives that privilege.
    assertDenied(await owner.client.from("documents").delete().eq("id", id), "Even the owner has no delete access in this slice.");
    assertDenied(await other.client.from("documents").delete().eq("id", id), "Other users must not delete a document.");
    assertDenied(await anonymous.from("documents").delete().eq("id", id), "Anonymous deletes must be denied.");

    const preserved = await owner.client.from("documents").select("owner_id,title,content").eq("id", id).single();
    assert.equal(preserved.error, null);
    assert.equal(preserved.data.owner_id, owner.id);
    assert.equal(preserved.data.title, "Renamed document", "Rejected writes must leave the document intact.");
    assert.deepEqual(preserved.data.content, editedContent, "Saved formatting must survive reopening and rejected writes.");
    console.log("RLS checks passed: owner access allowed; foreign and anonymous access denied.");
  } finally {
    // Removing only these temporary Auth users cascades to only their test documents.
    // No existing demo users or documents are modified by this test.
    for (const id of createdUsers) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) {
        console.error(`Could not remove temporary RLS test user ${id}. Remove it in Supabase Auth.`);
        process.exitCode = 1;
      }
    }
  }
}

testRls().catch((error) => {
  console.error(error instanceof Error ? error.message : "RLS verification failed.");
  process.exitCode = 1;
});
