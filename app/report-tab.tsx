"use client";

import { useCallback } from "react";
import { supabase } from "@/lib/supabase";
import {
  byName, card, fetchAll, money, monthName, nextMonth, useLoad, type RentStatus, type TabProps,
} from "@/lib/helpers";
import { ErrorText } from "./ui";

export default function ReportTab({ hostels, hostelId, month }: TabProps) {
  const load = useCallback(async () => {
    const [rent, expenses] = await Promise.all([
      fetchAll<RentStatus>((from, to) => {
        let q = supabase.from("rent_status").select("*").eq("month", month);
        if (hostelId) q = q.eq("hostel_id", hostelId);
        return q.order("charge_id").range(from, to);
      }),
      fetchAll<{ amount: number; hostel_id: number | null }>((from, to) => {
        let q = supabase.from("expenses").select("amount, hostel_id")
          .gte("date", month).lt("date", nextMonth(month));
        if (hostelId) q = q.eq("hostel_id", hostelId);
        return q.order("id").range(from, to);
      }),
    ]);
    return { rent, expenses };
  }, [hostelId, month]);
  const { data, error } = useLoad(load);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <p>Loading…</p>;

  // id undefined = everything, null = expenses saved without a hostel
  function totals(id?: number | null) {
    const rent = data!.rent.filter((r) => id === undefined || r.hostel_id === id);
    const spent = data!.expenses.filter((e) => id === undefined || e.hostel_id === id);
    const received = rent.reduce((sum, r) => sum + r.paid, 0);
    const expenses = spent.reduce((sum, e) => sum + e.amount, 0);
    return {
      received,
      expenses,
      unpaid: rent.reduce((sum, r) => sum + r.unpaid, 0),
      profit: received - expenses,
    };
  }

  const all = totals();
  const hostelName = (id: number) => hostels.find((h) => h.id === id)?.name ?? "";
  const unpaid = data.rent.filter((r) => r.unpaid > 0).sort((a, b) =>
    byName(hostelName(a.hostel_id), hostelName(b.hostel_id)) || byName(a.room_name, b.room_name));
  const perHostel = [
    ...hostels.map((h) => ({ name: h.name, ...totals(h.id) })),
    ...(data.expenses.some((e) => e.hostel_id === null)
      ? [{ name: "No hostel set", ...totals(null) }] : []),
  ];

  return (
    <>
      <div className={card}>
        <p>Profit for {monthName(month)}</p>
        <p className={`text-3xl font-bold ${all.profit < 0 ? "text-red-700" : ""}`}>
          {money(all.profit)}
        </p>
        <p className="text-sm text-gray-600">Rent received minus expenses</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {([["Rent received", all.received], ["Expenses", all.expenses], ["Unpaid rent", all.unpaid]] as const)
          .map(([label, value]) => (
            <div key={label} className={card}>
              <p className="text-sm text-gray-600">{label}</p>
              <strong>{money(value)}</strong>
            </div>
          ))}
      </div>

      {hostelId === null && perHostel.length > 1 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">By hostel</h2>
          {perHostel.map((h) => (
            <div key={h.name} className={card}>
              <div className="flex justify-between">
                <span>{h.name}</span>
                <strong className={h.profit < 0 ? "text-red-700" : ""}>{money(h.profit)}</strong>
              </div>
              <p className="text-sm text-gray-600">
                Rent {money(h.received)} · Expenses {money(h.expenses)} · Unpaid {money(h.unpaid)}
              </p>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Rooms with unpaid rent</h2>
        {unpaid.length === 0 && <p>Nothing unpaid for this month.</p>}
        {unpaid.map((r) => (
          <div key={r.charge_id} className={`${card} flex justify-between gap-2`}>
            <span>
              Room {r.room_name} · {r.resident_name}
              {hostelId === null && <span className="block text-sm text-gray-600">{hostelName(r.hostel_id)}</span>}
            </span>
            <strong>{money(r.unpaid)}</strong>
          </div>
        ))}
      </section>
    </>
  );
}
