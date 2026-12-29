"use client";

import { useCallback, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import {
  byName, card, fetchAll, field, linkButton, money, monthName, primaryButton, today,
  useAction, useLoad, type RentStatus, type Role, type TabProps,
} from "@/lib/helpers";
import { ErrorText, Labelled } from "./ui";

export default function RentTab({ role, hostels, hostelId, month }: TabProps) {
  const load = useCallback(async () => {
    const query = (earlier: boolean) =>
      fetchAll<RentStatus>((from, to) => {
        let q = supabase.from("rent_status").select("*");
        q = earlier ? q.lt("month", month).gt("unpaid", 0) : q.eq("month", month);
        if (hostelId) q = q.eq("hostel_id", hostelId);
        return q.order("charge_id").range(from, to);
      });
    const [current, earlier] = await Promise.all([query(false), query(true)]);
    return { current, earlier };
  }, [hostelId, month]);
  const { data, error, reload } = useLoad(load);
  const [openId, setOpenId] = useState<number | null>(null);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <p>Loading…</p>;

  const hostelName = (id: number) => hostels.find((h) => h.id === id)?.name ?? "";
  const sort = (rows: RentStatus[]) => [...rows].sort((a, b) =>
    byName(hostelName(a.hostel_id), hostelName(b.hostel_id)) ||
    byName(a.room_name, b.room_name) || a.month.localeCompare(b.month));

  const list = (rows: RentStatus[], showMonth: boolean) => sort(rows).map((r) => (
    <div key={r.charge_id} className={card}>
      <button type="button" className="flex w-full justify-between gap-2 text-left"
        aria-expanded={openId === r.charge_id}
        onClick={() => setOpenId(openId === r.charge_id ? null : r.charge_id)}>
        <span>
          Room {r.room_name} · {r.resident_name}
          <span className="block text-sm text-gray-600">
            {[hostelId === null && hostelName(r.hostel_id), showMonth && monthName(r.month),
              `Rent ${money(r.due)}`].filter(Boolean).join(" · ")}
          </span>
        </span>
        <strong className={r.unpaid > 0 ? "text-red-700" : "text-green-700"}>
          {r.unpaid > 0 ? `${money(r.unpaid)} unpaid`
            : r.paid > r.due ? `${money(r.paid - r.due)} extra` : "Paid"}
        </strong>
      </button>
      {openId === r.charge_id && <RentDetails rent={r} role={role} onChange={reload} />}
    </div>
  ));

  return (
    <>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Rent for {monthName(month)}</h2>
        {data.current.length === 0 && <p>No residents owe rent for this month.</p>}
        {list(data.current, false)}
      </section>
      {data.earlier.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Still unpaid from earlier months</h2>
          {list(data.earlier, true)}
        </section>
      )}
    </>
  );
}

function RentDetails({ rent, role, onChange }: {
  rent: RentStatus; role: Role; onChange: () => void;
}) {
  const load = useCallback(() =>
    fetchAll<{ id: number; amount: number; paid_on: string }>((from, to) =>
      supabase.from("rent_payments").select("id, amount, paid_on")
        .eq("charge_id", rent.charge_id).order("id").range(from, to)),
    [rent.charge_id]);
  const payments = useLoad(load);
  const { busy, error, run } = useAction();
  const [amount, setAmount] = useState(String(rent.unpaid));
  const [paidOn, setPaidOn] = useState(today);
  const [due, setDue] = useState<string | null>(null); // null = not editing

  async function save(action: Parameters<typeof run>[0]) {
    if (await run(action)) {
      payments.reload();
      onChange();
      return true;
    }
    return false;
  }

  async function pay(event: FormEvent) {
    event.preventDefault();
    const left = rent.unpaid - Number(amount);
    if (await save(supabase.rpc("record_payment", {
      p_charge_id: rent.charge_id, p_amount: Number(amount), p_paid_on: paidOn,
    }))) setAmount(left.toFixed(2));
  }

  async function changeDue(event: FormEvent) {
    event.preventDefault();
    if (await save(supabase.from("rent_charges").update({ amount: Number(due) })
      .eq("id", rent.charge_id))) {
      setAmount(String(Math.max(Number(due) - rent.paid, 0)));
      setDue(null);
    }
  }

  async function deletePayment(id: number, paid: number) {
    if (!window.confirm(`Delete this payment of ${money(paid)}?`)) return;
    if (await save(supabase.from("rent_payments").delete().eq("id", id))) {
      setAmount(String(Math.max(rent.due - rent.paid + paid, 0)));
    }
  }

  return (
    <div className="mt-3 space-y-3 border-t border-gray-200 pt-3">
      {payments.data?.map((p) => (
        <div key={p.id} className="flex items-center justify-between">
          <span>{money(p.amount)} paid on {p.paid_on}</span>
          {role === "owner" && (
            <button type="button" disabled={busy} className="text-red-700"
              onClick={() => deletePayment(p.id, p.amount)}>Delete</button>
          )}
        </div>
      ))}
      <ErrorText>{payments.error}</ErrorText>

      {rent.unpaid > 0 && (
        <form onSubmit={pay} className="space-y-3">
          <Labelled label="Amount received (₹)">
            <input className={field} type="number" min="0.01" step="0.01" max={rent.unpaid} required
              value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Labelled>
          <Labelled label="Paid on">
            <input className={field} type="date" required value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)} />
          </Labelled>
          <button disabled={busy} className={primaryButton}>Record Payment</button>
        </form>
      )}

      {role === "owner" && due === null && (
        <button type="button" className={linkButton} onClick={() => setDue(String(rent.due))}>
          Change rent for this month
        </button>
      )}
      {due !== null && (
        <form onSubmit={changeDue} className="space-y-3">
          <Labelled label={`Rent for ${monthName(rent.month)} (₹)`}>
            <input className={field} type="number" min="0" step="0.01" required value={due}
              onChange={(e) => setDue(e.target.value)} />
          </Labelled>
          <button disabled={busy} className={primaryButton}>Save Rent</button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
