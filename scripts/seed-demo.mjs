import { createClient } from "@supabase/supabase-js";

function required(name, fallback) {
  const value = process.env[name] || (fallback && process.env[fallback]);
  if (!value) throw new Error(`Set ${name}${fallback ? ` (or ${fallback})` : ""} before seeding.`);
  return value;
}

function createServerClient(url, key) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function seed() {
  const url = required("SUPABASE_URL");
  const publicKey = required("SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
  const secretKey = required("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
  const email = required("SUPABASE_DEMO_EMAIL").trim().toLowerCase();
  const password = required("SUPABASE_DEMO_PASSWORD");
  if (password.length < 12) throw new Error("Use a demo password of at least 12 characters.");

  // Administrative access creates the Auth identity only. Document writes below
  // use an ordinary authenticated client, so the seed exercises the real RLS.
  const admin = createServerClient(url, secretKey);
  let demoUser;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error("Could not look up the demo user. Check the setup-only Supabase secret key.");
    demoUser = data.users.find((user) => user.email?.toLowerCase() === email);
    if (demoUser || data.users.length < 200) break;
  }

  if (!demoUser) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: "Demo user" },
    });
    if (error || !data.user) throw new Error("Could not create the demo user. Check the Auth configuration and setup key.");
    demoUser = data.user;
  }

  const client = createServerClient(url, publicKey);
  const { data: auth, error: authError } = await client.auth.signInWithPassword({ email, password });
  if (authError || auth.user?.id !== demoUser.id) {
    // Don't reset an existing account's password just because a seed was rerun.
    throw new Error("The demo user could not sign in. Check its configured password and confirmation status.");
  }

  const { data: existing, error: readError } = await client.from("documents").select("id").limit(1);
  if (readError) throw new Error("Could not read documents. Apply the documents migration before seeding.");
  if (existing.length > 0) {
    console.log("Demo user is ready. Existing documents were left unchanged.");
    return;
  }

  const { error: insertError } = await client.from("documents").insert({
    title: "A fresh page",
    content: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Every good idea starts with a few words. This is a space to collect yours." }],
        },
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Start somewhere" }],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Write a first draft, highlight what " },
            { type: "text", marks: [{ type: "bold" }], text: "matters" },
            { type: "text", text: ", and give your thoughts a little structure." },
          ],
        },
        {
          type: "bulletList",
          content: [
            "Capture an idea before it slips away.",
            "Turn a thought into a plan.",
            "Make this page your own.",
          ].map((text) => ({
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text }] }],
          })),
        },
      ],
    },
  });
  if (insertError) throw new Error("Could not seed the sample document. Check the documents migration and RLS policies.");
  console.log("Demo user and sample document are ready.");
}

seed().catch((error) => {
  // Supabase error objects can include request details; keep credentials out of logs.
  console.error(error instanceof Error ? error.message : "Demo setup failed.");
  process.exitCode = 1;
});
