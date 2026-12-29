import { useCallback, useEffect, useState } from "react";

export type Role = "owner" | "manager";
export type Hostel = { id: number; name: string };
export type RentStatus = {
  charge_id: number;
  month: string;
  due: number;
  paid: number;
  unpaid: number;
  resident_name: string;
  room_name: string;
  hostel_id: number;
};

// Every tab gets these. hostelId is null when "All hostels" is chosen, and
// month is the first day of the month, like "2026-12-01".
export type TabProps = {
  role: Role;
  hostels: Hostel[];
  hostelId: number | null;
  month: string;
};

export const field = "w-full rounded-lg border border-gray-300 bg-white p-3";
export const primaryButton =
  "w-full rounded-lg bg-blue-600 p-3 font-semibold text-white disabled:opacity-50";
export const linkButton = "py-2 pr-4 text-blue-700 disabled:opacity-50";
export const card = "rounded-lg bg-white p-3";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", trailingZeroDisplay: "stripIfInteger",
});
export const money = (n: number) => rupees.format(n);

export function today() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

export function nextMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

export const monthName = (month: string) =>
  new Date(`${month}T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

// Sorts "2" before "10".
export const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

type Result<T> = { data: T; error: null } | { data: unknown; error: { message: string } };

// Supabase returns at most 1,000 rows per request by default, so fetch in
// pages. Otherwise totals would silently be wrong once there are more.
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<Result<T[]>>,
): Promise<T[]> {
  const size = 1000;
  const all: T[] = [];
  while (true) {
    const { data, error } = await page(all.length, all.length + size - 1);
    if (error) throw new Error(error.message);
    const rows = data as T[];
    all.push(...rows);
    if (rows.length < size) return all;
  }
}

// Loads data when a screen appears or its filters change. Wrap `load` in
// useCallback. Old data is hidden as soon as the filters change.
export function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ load: unknown; data?: T; error?: string }>({ load: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    load().then(
      (data) => { if (active) setState({ load, data }); },
      (e: Error) => { if (active) setState({ load, error: e.message }); },
    );
    return () => { active = false; };
  }, [load, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = state.load === load;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    reload,
  };
}

// Runs one save or delete at a time and keeps its error message.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError("");
    const { error } = await action;
    setBusy(false);
    if (error) setError(error.message);
    return !error;
  }

  return { busy, error, run };
}
