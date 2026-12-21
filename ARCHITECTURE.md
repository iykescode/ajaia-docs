# Ajaia Docs: Architecture Note

## What I chose to build

I prioritized a usable document flow over trying to recreate Google Docs: create and rename a document, format it, import plain text, save and reopen it, then share it with someone who can read it but not edit it. The demo uses two seeded users, Alice and Bob, so reviewers can test both sides without creating accounts.

## How it fits together

- **Next.js and TypeScript:** The workspace keeps track of the selected document and unsaved drafts. Server actions handle document creation, reads, and saves.
- **Tiptap:** The editor represents formatting as a JSON document. Saves send plain JSON to the server, where the content is validated before storage. The user saves explicitly, and the workspace keeps edits in place when a save fails.
- **Supabase:** Documents and share records are persisted in Postgres. Row-level security limits normal writes to the owner and gives a recipient read access only after a share is created. The view-only editor mirrors that rule in the UI; it is not the enforcement layer.
- **Plain-text import:** The browser reads a `.txt` file up to 25 KB and inserts its contents as text paragraphs. The original file is not stored, and the imported text goes through the existing save path.
- **Vercel:** The deployed app uses the hosted Supabase project. The server’s environment configuration holds the demo credentials. The UI lets reviewers select a demo persona, so the app should only be used with sample data.

## Tradeoffs and what I’d do next

I kept sharing to Alice → Bob, view-only, and used explicit Save instead of building real-time co-editing. I left out comments, version history, Word import, and production signup. With another 2–4 hours, I’d replace the demo switch with real sign-in, let an owner share with any registered user and revoke access, and add an end-to-end test for an owner saving a document and a recipient being able to read but not edit it.
