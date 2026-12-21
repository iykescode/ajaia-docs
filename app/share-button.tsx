"use client";

import { useState } from "react";
import styles from "./share-button.module.css";

export function ShareButton({
                                id,
                                shareAction,
                            }: {
    id: string;
    shareAction: (id: string) => Promise<{ error: string | null }>;
}) {
    const [message, setMessage] = useState("");
    const [pending, setPending] = useState(false);

    async function share() {
        setPending(true);
        setMessage("");
        try {
            const result = await shareAction(id);
            setMessage(result.error ?? "Shared with Bob.");
        } catch {
            setMessage("Couldn’t share. Try again.");
        } finally {
            setPending(false);
        }
    }

    return (
        <div>
            <button className={styles.shareButton} type="button" onClick={share} disabled={pending}>
                {pending ? "Sharing…" : "Share with Bob"}
            </button>
            <p role="status">{message}</p>
        </div>
    );
}