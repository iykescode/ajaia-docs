import { Suspense } from "react";
import { cookies } from "next/headers";
import DocumentsWorkspace from "./components/documents-workspace";
import { switchDemoUser } from "@/lib/documents/actions";

async function DemoWorkspace() {
    const activeUser = (await cookies()).get("demo-user")?.value === "bob"
        ? "bob"
        : "alice";

    return (
        <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
                <strong>Viewing as {activeUser === "bob" ? "Bob" : "Alice"}</strong>
                {(["alice", "bob"] as const).map((user) => (
                    <form key={user} action={switchDemoUser}>
                        <input type="hidden" name="user" value={user} />
                        <button
                            type="submit"
                            disabled={activeUser === user}
                            className="rounded-md border border-green-800 px-3 py-1.5 disabled:opacity-50"
                        >
                            Switch to {user === "bob" ? "Bob" : "Alice"}
                        </button>
                    </form>
                ))}
            </div>
            <DocumentsWorkspace key={activeUser} activeUser={activeUser} />
        </>
    );
}

export default function Home() {
    return (
        <main className="workspace">
            <header className="workspace-header">
                <p className="brand">Ajaia Docs</p>
                <h1>A place to put your thoughts.</h1>
            </header>
            <Suspense fallback={<p className="editor-loading" role="status">Loading editor…</p>}>
                <DemoWorkspace />
            </Suspense>
        </main>
    );
}