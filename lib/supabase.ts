import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error("Supabase URL or publishable key is missing from .env.local");
}

// One shared client for the whole app. It runs in the browser, so it must only
// ever use the publishable key. Row level security is what protects the data.
export const supabase = createClient(url, publishableKey);
