# Ajaia Docs

A lightweight shared document workspace built with Next.js, TypeScript, Tiptap, and Supabase. It focuses on one flow: create a document, save it, and share it with a teammate who can read it but not edit it.

## Live demo

<!-- Replace with your Vercel URL before submitting. -->
**Live app:** [Add the Vercel URL here]

This is a demo with two seeded personas. No separate sign-in screen is required. Use sample information only; visitors can switch between the demo personas.

## Try it

1. Switch to **Alice**. Create a document, give it a title, and add some formatting.
2. Use **Import .txt** to add plain text from a file of up to 25 KB. Click **Save**, then refresh and reopen the document to check that the title and formatting persisted.
3. Click **Share with Bob** next to the document.
4. Switch to **Bob** and open the document under **Shared with me**. The editor is view-only for that document. Bob can still create and edit his own documents.

The editor supports bold, italic, underline, headings, and bullet lists.

## Run locally

You’ll need Node.js 20.9 or newer, npm, and a Supabase project dedicated to the demo.

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Open your Supabase project’s SQL Editor. Apply the SQL files under `supabase/migrations/` in filename order, starting with the documents migration and then the sharing migration. Apply each migration only once to a new project.
3. In **Authentication → Users**, create two confirmed demo users. Copy Bob’s user UID, which is separate from his email.
4. Create `.env.local` at the project root:

   ```dotenv
   SUPABASE_URL=
   SUPABASE_PUBLISHABLE_KEY=
   SUPABASE_DEMO_EMAIL=
   SUPABASE_DEMO_PASSWORD=
   SUPABASE_DEMO_BOB_EMAIL=
   SUPABASE_DEMO_BOB_PASSWORD=
   SUPABASE_DEMO_BOB_ID=
   ```

   The first demo email and password are Alice’s. Use the Supabase publishable key (or the legacy anon key as `SUPABASE_ANON_KEY`). Do not use a service-role key or commit your environment file.
5. Start the app:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). To check the production build, run `npm run build`.

## How it works

- **Editor:** Tiptap stores the document as structured JSON, so formatting survives a save and reopen. Saving is explicit. The server validates document content and applies a size limit.
- **File import:** The browser reads a `.txt` file and inserts its lines as plain-text paragraphs. The file itself is not uploaded or stored. Click Save to persist the imported text.
- **Persistence and access:** Next.js server actions use the active demo identity to access Supabase. Row-level security allows owners to edit their own documents and recipients to read documents shared with them. The read-only UI reflects the database rule; it isn’t the only protection.
- **Demo scope:** Sharing is one-way (Alice to Bob). Real account signup, live co-editing, comments, and version history are outside the scope of this version.

## AI workflow

See [AI_WORKFLOW.md](AI_WORKFLOW.md) for how I used Codex and ChatGPT, what I changed, and how I checked the results.
