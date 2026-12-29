"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { field, monthOf, today, useAction, useLoad, type Hostel, type Role } from "@/lib/helpers";
import ExpensesTab from "./expenses-tab";
import RentTab from "./rent-tab";
import ReportTab from "./report-tab";
import RoomsTab from "./rooms-tab";
import { ErrorText } from "./ui";

const ownerTabs = ["Report", "Rent", "Rooms", "Expenses"];
const managerTabs = ["Rent", "Expenses"];

async function loadPanel() {
  const role = await supabase.rpc("my_role");
  if (role.error?.code === "PGRST202") {
    throw new Error("The database needs an update. Run supabase/rooms-and-rent.sql in the Supabase SQL Editor.");
  }
  if (role.error) throw new Error(role.error.message);
  if (!role.data) return { role: null, hostels: [] };
  // Makes sure this month's rent exists for everyone before any tab reads it.
  const sync = await supabase.rpc("sync_rent_charges");
  if (sync.error) throw new Error(sync.error.message);
  const hostels = await supabase.from("hostels").select("id, name").order("name");
  if (hostels.error) throw new Error(hostels.error.message);
  return { role: role.data as Role, hostels: hostels.data as Hostel[] };
}

export default function Panel() {
  const { data, error, reload } = useLoad(loadPanel);
  const logOutAction = useAction();
  const [chosenTab, setTab] = useState("");
  const [hostelId, setHostelId] = useState<number | null>(null);
  const [month, setMonth] = useState(() => monthOf(today()));

  const tabs = data?.role === "owner" ? ownerTabs : managerTabs;
  const tab = chosenTab || tabs[0];

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Hostel Panel</h1>
        <button type="button" className="p-2 text-blue-700"
          onClick={() => logOutAction.run(supabase.auth.signOut({ scope: "local" }))}>
          Log Out
        </button>
      </div>
      <ErrorText>{error ?? logOutAction.error}</ErrorText>
      {!data && !error && <p>Loading…</p>}
      {data && !data.role && (
        <p>This login has no access yet. An owner needs to add it to the members table in Supabase.</p>
      )}

      {data?.role && (
        <>
          <nav className="flex gap-1 rounded-lg bg-gray-200 p-1">
            {tabs.map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)}
                aria-current={t === tab ? "page" : undefined}
                className={`flex-1 rounded-md p-2 ${t === tab ? "bg-white font-semibold" : ""}`}>
                {t}
              </button>
            ))}
          </nav>

          <div className="flex gap-2">
            <select aria-label="Hostel" className={field} value={hostelId ?? ""}
              onChange={(e) => setHostelId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">All hostels</option>
              {data.hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            {tab !== "Rooms" && (
              <input aria-label="Month" type="month" required className={field}
                value={month.slice(0, 7)}
                onChange={(e) => { if (e.target.value) setMonth(`${e.target.value}-01`); }} />
            )}
          </div>

          {(() => {
            const props = { role: data.role, hostels: data.hostels, hostelId, month };
            if (tab === "Report") return <ReportTab {...props} />;
            if (tab === "Rent") return <RentTab {...props} />;
            if (tab === "Rooms") return <RoomsTab {...props} onHostelsChanged={reload} />;
            return <ExpensesTab {...props} />;
          })()}
        </>
      )}
    </>
  );
}
