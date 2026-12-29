"use client";

import { useCallback, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import {
  card, fetchAll, field, linkButton, money, monthName, nextMonth, primaryButton, today,
  useAction, useLoad, type Hostel, type TabProps,
} from "@/lib/helpers";
import { ErrorText, Labelled } from "./ui";

type Expense = {
  id: number;
  hostel_id: number | null;
  category: string;
  amount: number;
  date: string;
  note: string;
};

const categories = [
  "Owner rent", "Salary", "Electricity", "Water",
  "Food", "Internet", "Repairs", "Other",
];

export default function ExpensesTab({ role, hostels, hostelId, month }: TabProps) {
  const load = useCallback(() =>
    fetchAll<Expense>((from, to) => {
      let q = supabase.from("expenses").select("id, hostel_id, category, amount, date, note")
        .gte("date", month).lt("date", nextMonth(month));
      if (hostelId) q = q.eq("hostel_id", hostelId);
      return q.order("date", { ascending: false }).order("id", { ascending: false }).range(from, to);
    }), [hostelId, month]);
  const { data, error, reload } = useLoad(load);
  const { busy, error: deleteError, run } = useAction();
  const [editingId, setEditingId] = useState<number | null>(null);

  async function remove(e: Expense) {
    if (!window.confirm(`Delete ${e.category} ${money(e.amount)}?`)) return;
    if (await run(supabase.from("expenses").delete().eq("id", e.id))) reload();
  }

  const hostelName = (id: number | null) =>
    hostels.find((h) => h.id === id)?.name ?? "No hostel set";

  return (
    <>
      {hostels.length === 0
        ? <p>{role === "owner" ? "Add a hostel in the Rooms tab first." : "An owner needs to add a hostel first."}</p>
        : <ExpenseForm key={hostelId ?? "all"} hostels={hostels} hostelId={hostelId} onSaved={reload} />}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">
          {role === "owner" ? "Expenses" : "Expenses you added"} in {monthName(month)}
        </h2>
        <ErrorText>{error ?? deleteError}</ErrorText>
        {!data && !error && <p>Loading…</p>}
        {role === "owner" && data && (
          <p>Total: {money(data.reduce((sum, e) => sum + e.amount, 0))}</p>
        )}
        {data?.length === 0 && <p>No expenses in this month.</p>}
        {data?.map((e) => (
          <div key={e.id} className={card}>
            {editingId === e.id ? (
              <ExpenseForm hostels={hostels} hostelId={e.hostel_id} expense={e}
                onSaved={() => { setEditingId(null); reload(); }}
                onCancel={() => setEditingId(null)} />
            ) : (
              <>
                <div className="flex justify-between gap-2">
                  <span>{e.category} · {e.date}</span>
                  <strong>{money(e.amount)}</strong>
                </div>
                <p className="text-sm text-gray-600">
                  {[hostelName(e.hostel_id), e.note].filter(Boolean).join(" · ")}
                </p>
                {role === "owner" && (
                  <div>
                    <button type="button" className={linkButton} onClick={() => setEditingId(e.id)}>Edit</button>
                    <button type="button" disabled={busy} className="p-2 text-red-700"
                      onClick={() => remove(e)}>Delete</button>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </section>
    </>
  );
}

function ExpenseForm({ hostels, hostelId, expense, onSaved, onCancel }: {
  hostels: Hostel[]; hostelId: number | null; expense?: Expense;
  onSaved: () => void; onCancel?: () => void;
}) {
  const { busy, error, run } = useAction();
  const [hostel, setHostel] = useState(
    String(hostelId ?? (hostels.length === 1 ? hostels[0].id : "")));
  const [category, setCategory] = useState(expense?.category ?? categories[0]);
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [date, setDate] = useState(expense?.date ?? today());
  const [note, setNote] = useState(expense?.note ?? "");

  async function save(event: FormEvent) {
    event.preventDefault();
    const values = {
      hostel_id: Number(hostel), category, amount: Number(amount), date, note: note.trim(),
    };
    const table = supabase.from("expenses");
    if (await run(expense ? table.update(values).eq("id", expense.id) : table.insert(values))) {
      setAmount("");
      setNote("");
      onSaved();
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <Labelled label="Hostel">
        <select className={field} required value={hostel} onChange={(e) => setHostel(e.target.value)}>
          <option value="" disabled>Choose a hostel</option>
          {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </Labelled>
      <Labelled label="Category">
        <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Labelled>
      <Labelled label="Amount (₹)">
        <input className={field} type="number" min="0.01" step="0.01" required value={amount}
          onChange={(e) => setAmount(e.target.value)} />
      </Labelled>
      <Labelled label="Date">
        <input className={field} type="date" required value={date}
          onChange={(e) => setDate(e.target.value)} />
      </Labelled>
      <Labelled label="Note (optional)">
        <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
      </Labelled>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy} className={primaryButton}>{expense ? "Save Changes" : "Add Expense"}</button>
      {onCancel && <button type="button" className={linkButton} onClick={onCancel}>Cancel</button>}
    </form>
  );
}
