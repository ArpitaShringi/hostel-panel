"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import LoginForm from "./login-form";
import Panel from "./panel";

export default function Home() {
  // undefined = still checking, null = logged out
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    // Fires once with the saved session, then on every login and logout.
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <main className="min-h-screen w-full bg-gray-100 p-4 text-gray-900">
      <div className="mx-auto max-w-md space-y-4">
        {session === undefined && <p>Loading…</p>}
        {session === null && <LoginForm />}
        {session && <Panel key={session.user.id} />}
      </div>
    </main>
  );
}
