"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function logIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    // On success, page.tsx is notified and swaps this form for the panel.
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setBusy(false);
  }

  const field = "w-full rounded-lg border border-gray-300 bg-white p-3";

  return (
    <form onSubmit={logIn} className="space-y-3">
      <h1 className="text-2xl font-bold">Hostel Panel</h1>
      <input aria-label="Email" className={field} type="email" required
        autoComplete="email" placeholder="Email" value={email}
        onChange={(e) => setEmail(e.target.value)} />
      <input aria-label="Password" className={field} type="password" required
        autoComplete="current-password" placeholder="Password" value={password}
        onChange={(e) => setPassword(e.target.value)} />
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy}
        className="w-full rounded-lg bg-blue-600 p-3 font-semibold text-white disabled:opacity-50">
        {busy ? "Logging in…" : "Log In"}
      </button>
    </form>
  );
}
