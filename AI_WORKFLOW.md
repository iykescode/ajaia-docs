# AI Workflow: Ajaia Docs

## Tools and approach

I used **OpenAI Codex in WebStorm (Sol Ultra)** to scaffold the rich-text editor, add Supabase persistence, and investigate a save bug. I used **ChatGPT** to break down the brief, review code and error messages, and draft targeted changes for sharing, the demo-user switch, view-only mode, and text import.

My approach was to give AI one task at a time, inspect the suggested changes, and test what a reviewer would actually do in the browser. I used WebStorm, DevTools Network, the dev-server terminal, Supabase’s SQL Editor, and the local production build to verify results.

## How I changed my process mid-assessment

I reached my Codex usage limit partway through the timed assessment. Rather than wait for it to reset or hand the whole project to another agent, I switched to **editing the files myself in WebStorm**. I shared the relevant snippets and errors with ChatGPT and asked for small changes I could understand and test independently. For example, I shared the actual document actions and migration before applying the sharing changes. When something failed, I reproduced it and checked the underlying error rather than asking for a broad rewrite. This let me finish the main flow with the time I had left.

## 1. Editor prototype, then database persistence

**Where AI helped:** Codex sped up wiring the Tiptap toolbar and the first document screen. The prototype supported basic rich text and saved a draft in the browser.

**What I changed:** I treated browser-only storage as a temporary step for testing the editor. It couldn’t support a second user opening the same document, so I moved persistence to hosted Supabase. I kept an explicit Save button, stored the editor’s structured JSON, and used seeded demo users rather than building full account management.

**How I verified it:** I tested editing and saving before connecting Supabase. After adding Supabase, I opened the same document in another browser session and saw the saved edits there.

## 2. A tiny edit triggered a misleading save error

**What happened:** A small edit showed a “too large or unsupported formatting” error even though the request returned HTTP 200. I checked DevTools Network and compared a failing save with one that worked. Codex reproduced the issue through the actual Save handler with a **359-byte document containing a heading**, nowhere near the 500,000-byte cap. The action returned an error in its response even though the HTTP request itself succeeded.

**What we fixed:** The heading attributes were being encoded as a temporary reference by the Server Action transport, not coming through as an ordinary object like `{ level: 2 }`. The validator correctly rejected that shape. We converted the editor snapshot to plain JSON before sending it, kept the validation and size cap, and separated the error messages so a format problem didn’t look like a size problem.

**What I changed in the UI:** Codex initially added a raw byte counter. I replaced it with a warning near the size limit and a clear error if the document goes over. Most people don’t need to see a byte count while writing.

**How I verified it:** I checked the result from the action, not just the HTTP status. The same heading edit saved after the fix, and fresh reads through the app and Supabase retained the heading and the text.

## 3. Sharing, demo switching, and access checks

**Where AI helped:** After switching to manual edits, I used ChatGPT to draft the sharing migration and the app changes around it. I kept the existing owner-only update policy and added read access for a recipient only after the owner shares a document.

**What went wrong and how I fixed it:** Alice’s first share attempt showed a generic ownership error. I added a terminal log after the Supabase call and found **`PGRST202`**, meaning the API couldn’t find the sharing function. I ran the sharing migration in the SQL Editor for the hosted project and retried. The share succeeded without weakening the access rules.

**What I changed after testing:** The initial demo switch wasn’t clear or reliable in the UI. I used separate forms with explicit Alice/Bob values and added a **Viewing as** label so I could see which identity was active. Bob could open a shared document but initially still saw editing controls. I verified his save was refused, then removed the misleading editing controls and showed **View only**. Bob also initially saw a “Share with Bob” button on his own documents. I hid it for Bob rather than building reverse sharing under the deadline. Bob can still create and edit his own documents.

**How I verified it:** I switched between both identities, shared an Alice document, opened it as Bob, and checked that Bob’s attempted save was rejected. I then confirmed the shared document opened in view-only mode.

## 4. Plain-text import and final checks

**Where AI helped:** ChatGPT helped draft the small import handler and integrate it with the existing editor and Save flow.

**What I decided:** I supported `.txt` files up to **25 KB**, inserted the lines as plain-text paragraphs rather than HTML, and did not store the original file. I replaced the browser’s default file input with an **Import .txt** control that makes the supported format and size visible. I also made **Share with Bob** visually distinct from the button that opens a document. I did not add Word import, real-time co-editing, comments, version history, or production authentication.

**How I verified it:** I imported a text file in the browser and confirmed the import worked. I tested the demo-user switch and Bob’s view-only flow and ran `npm run build` successfully. I’m not treating that build check as proof of automated test coverage.

## Takeaway

AI saved me time on the first implementation and helped me narrow down confusing failures. The most useful results came after I supplied the actual code or error, checked the proposed change, and verified what happened in the app. The shipping decisions stayed mine: keep validation, enforce sharing access in the database, and prioritize one working flow over more features.
