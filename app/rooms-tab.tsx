"use client";

import { useCallback, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import {
  byName, card, fetchAll, field, linkButton, money, monthName, monthOf, primaryButton, today,
  useAction, useLoad, type Hostel, type TabProps,
} from "@/lib/helpers";
import { ErrorText, Labelled } from "./ui";

type Room = { id: number; hostel_id: number; name: string; beds: number };
type Resident = {
  id: number;
  room_id: number;
  name: string;
  monthly_rent: number;
  start_date: string;
  end_date: string | null;
};

export default function RoomsTab({ hostels, hostelId, onHostelsChanged }: TabProps & {
  onHostelsChanged: () => void;
}) {
  const load = useCallback(async () => {
    const [rooms, residents] = await Promise.all([
      fetchAll<Room>((from, to) => {
        let q = supabase.from("rooms").select("id, hostel_id, name, beds");
        if (hostelId) q = q.eq("hostel_id", hostelId);
        return q.order("id").range(from, to);
      }),
      // People who have already left are not shown.
      fetchAll<Resident>((from, to) =>
        supabase.from("residents").select("id, room_id, name, monthly_rent, start_date, end_date")
          .or(`end_date.is.null,end_date.gte.${today()}`).order("id").range(from, to)),
    ]);
    return { rooms, residents };
  }, [hostelId]);
  const { data, error, reload } = useLoad(load);

  const shown = hostels.filter((h) => hostelId === null || h.id === hostelId);

  return (
    <>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p>Loading…</p>}
      {data && shown.map((h) => (
        <HostelSection key={h.id} hostel={h} onRenamed={onHostelsChanged} onChange={reload}
          rooms={data.rooms.filter((r) => r.hostel_id === h.id).sort((a, b) => byName(a.name, b.name))}
          residents={data.residents} />
      ))}
      {hostelId === null && <AddHostel onAdded={onHostelsChanged} />}
    </>
  );
}

function AddHostel({ onAdded }: { onAdded: () => void }) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");

  async function add(event: FormEvent) {
    event.preventDefault();
    if (await run(supabase.from("hostels").insert({ name: name.trim() }))) {
      setName("");
      onAdded();
    }
  }

  return (
    <form onSubmit={add} className="space-y-3">
      <Labelled label="New hostel name">
        <input className={field} required value={name} onChange={(e) => setName(e.target.value)} />
      </Labelled>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy} className={primaryButton}>Add Hostel</button>
    </form>
  );
}

function HostelSection({ hostel, rooms, residents, onRenamed, onChange }: {
  hostel: Hostel; rooms: Room[]; residents: Resident[];
  onRenamed: () => void; onChange: () => void;
}) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState<"" | "rename" | "rooms">("");
  const [name, setName] = useState(hostel.name);
  const [roomNames, setRoomNames] = useState("");
  const [beds, setBeds] = useState("1");

  const inRoom = (id: number) => residents.filter((r) => r.room_id === id);
  const totalBeds = rooms.reduce((sum, r) => sum + r.beds, 0);
  const free = rooms.reduce((sum, r) => sum + Math.max(r.beds - inRoom(r.id).length, 0), 0);

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (await run(supabase.from("hostels").update({ name: name.trim() }).eq("id", hostel.id))) {
      setOpen("");
      onRenamed();
    }
  }

  async function addRooms(event: FormEvent) {
    event.preventDefault();
    const names = [...new Set(roomNames.split(",").map((n) => n.trim()).filter(Boolean))];
    if (await run(supabase.from("rooms").insert(
      names.map((n) => ({ hostel_id: hostel.id, name: n, beds: Number(beds) }))))) {
      setRoomNames("");
      setOpen("");
      onChange();
    }
  }

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{hostel.name}</h2>
      <p>{rooms.length} rooms · {totalBeds} beds · {free} empty</p>
      <div>
        <button type="button" className={linkButton}
          onClick={() => setOpen(open === "rooms" ? "" : "rooms")}>Add rooms</button>
        <button type="button" className={linkButton}
          onClick={() => setOpen(open === "rename" ? "" : "rename")}>Rename hostel</button>
      </div>
      {open === "rename" && (
        <form onSubmit={rename} className="space-y-3">
          <Labelled label="Hostel name">
            <input className={field} required value={name} onChange={(e) => setName(e.target.value)} />
          </Labelled>
          <button disabled={busy} className={primaryButton}>Save Name</button>
        </form>
      )}
      {open === "rooms" && (
        <form onSubmit={addRooms} className="space-y-3">
          <Labelled label="Room numbers, separated by commas">
            <input className={field} required pattern=".*[^,\s].*" placeholder="101, 102, 103"
              value={roomNames} onChange={(e) => setRoomNames(e.target.value)} />
          </Labelled>
          <Labelled label="Beds in each of these rooms">
            <input className={field} type="number" min="1" max="50" required value={beds}
              onChange={(e) => setBeds(e.target.value)} />
          </Labelled>
          <button disabled={busy} className={primaryButton}>Save Rooms</button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
      {rooms.map((r) => (
        <RoomCard key={r.id} room={r} residents={inRoom(r.id)} onChange={onChange} />
      ))}
    </section>
  );
}

function RoomCard({ room, residents, onChange }: {
  room: Room; residents: Resident[]; onChange: () => void;
}) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState<"" | "edit" | "add">("");
  const [name, setName] = useState(room.name);
  const [beds, setBeds] = useState(String(room.beds));
  const free = Math.max(room.beds - residents.length, 0);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(supabase.from("rooms").update({ name: name.trim(), beds: Number(beds) })
      .eq("id", room.id))) {
      setOpen("");
      onChange();
    }
  }

  async function remove() {
    if (!window.confirm(`Delete room ${room.name}?`)) return;
    if (await run(supabase.from("rooms").delete().eq("id", room.id))) onChange();
  }

  return (
    <div className={`${card} space-y-2`}>
      <div className="flex justify-between">
        <strong>Room {room.name}</strong>
        <span className={free ? "text-gray-600" : "text-green-700"}>
          {free ? `${free} of ${room.beds} beds empty` : "Full"}
        </span>
      </div>
      {residents.map((r) => <ResidentRow key={r.id} resident={r} onChange={onChange} />)}
      <div>
        <button type="button" className={linkButton}
          onClick={() => setOpen(open === "add" ? "" : "add")}>Add resident</button>
        <button type="button" className={linkButton}
          onClick={() => setOpen(open === "edit" ? "" : "edit")}>Edit room</button>
      </div>
      {open === "add" && (
        <AddResident roomId={room.id} onAdded={() => { setOpen(""); onChange(); }} />
      )}
      {open === "edit" && (
        <form onSubmit={save} className="space-y-3">
          <Labelled label="Room number">
            <input className={field} required value={name} onChange={(e) => setName(e.target.value)} />
          </Labelled>
          <Labelled label="Beds">
            <input className={field} type="number" min={Math.max(residents.length, 1)} max="50"
              required value={beds} onChange={(e) => setBeds(e.target.value)} />
          </Labelled>
          <button disabled={busy} className={primaryButton}>Save Room</button>
          {residents.length === 0 && (
            <button type="button" disabled={busy} className="p-2 text-red-700" onClick={remove}>
              Delete room
            </button>
          )}
        </form>
      )}
      <ErrorText>
        {error.includes("foreign key") ? "This room has past residents, so it can't be deleted." : error}
      </ErrorText>
    </div>
  );
}

function AddResident({ roomId, onAdded }: { roomId: number; onAdded: () => void }) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  const [rent, setRent] = useState("");
  const [start, setStart] = useState(() => monthOf(today()));
  const [firstRent, setFirstRent] = useState("");
  const partMonth = start !== "" && !start.endsWith("-01");

  async function add(event: FormEvent) {
    event.preventDefault();
    if (await run(supabase.rpc("add_resident", {
      p_room_id: roomId, p_name: name.trim(), p_monthly_rent: Number(rent),
      p_start_date: start, p_first_month_rent: Number(partMonth ? firstRent : rent),
    }))) onAdded();
  }

  return (
    <form onSubmit={add} className="space-y-3">
      <Labelled label="Name">
        <input className={field} required value={name} onChange={(e) => setName(e.target.value)} />
      </Labelled>
      <Labelled label="Monthly rent (₹)">
        <input className={field} type="number" min="0.01" step="0.01" required value={rent}
          onChange={(e) => setRent(e.target.value)} />
      </Labelled>
      <Labelled label="Track rent from (already living here? Use the 1st of this month)">
        <input className={field} type="date" required value={start}
          onChange={(e) => setStart(e.target.value)} />
      </Labelled>
      {partMonth && (
        <Labelled label={`Rent for ${monthName(monthOf(start))}, a part month (₹)`}>
          <input className={field} type="number" min="0" step="0.01" required value={firstRent}
            onChange={(e) => setFirstRent(e.target.value)} />
        </Labelled>
      )}
      <ErrorText>{error}</ErrorText>
      <button disabled={busy} className={primaryButton}>Save Resident</button>
    </form>
  );
}

function ResidentRow({ resident, onChange }: { resident: Resident; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState<"" | "edit" | "leave">("");
  const [name, setName] = useState(resident.name);
  const [rent, setRent] = useState(String(resident.monthly_rent));
  const [end, setEnd] = useState(today);
  const [lastRent, setLastRent] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await run(supabase.from("residents")
      .update({ name: name.trim(), monthly_rent: Number(rent) }).eq("id", resident.id))) {
      setOpen("");
      onChange();
    }
  }

  async function moveOut(event: FormEvent) {
    event.preventDefault();
    if (await run(supabase.rpc("move_out_resident", {
      p_resident_id: resident.id, p_end_date: end, p_last_month_rent: Number(lastRent),
    }))) {
      setOpen("");
      onChange();
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${resident.name}? Only do this if they were added by mistake.`)) return;
    if (await run(supabase.from("residents").delete().eq("id", resident.id))) onChange();
  }

  return (
    <div className="space-y-2 border-t border-gray-200 pt-2">
      <div className="flex justify-between gap-2">
        <span>
          {resident.name}
          {resident.end_date && (
            <span className="block text-sm text-gray-600">Leaving {resident.end_date}</span>
          )}
        </span>
        <span>{money(resident.monthly_rent)}/month</span>
      </div>
      <div className="text-sm">
        <button type="button" className={linkButton}
          onClick={() => setOpen(open === "edit" ? "" : "edit")}>Edit</button>
        <button type="button" className={linkButton}
          onClick={() => setOpen(open === "leave" ? "" : "leave")}>Move out</button>
      </div>
      {open === "edit" && (
        <form onSubmit={save} className="space-y-3">
          <Labelled label="Name">
            <input className={field} required value={name} onChange={(e) => setName(e.target.value)} />
          </Labelled>
          <Labelled label="Monthly rent from next month (₹)">
            <input className={field} type="number" min="0.01" step="0.01" required value={rent}
              onChange={(e) => setRent(e.target.value)} />
          </Labelled>
          <button disabled={busy} className={primaryButton}>Save Resident</button>
          <button type="button" disabled={busy} className="p-2 text-red-700" onClick={remove}>
            Delete resident
          </button>
        </form>
      )}
      {open === "leave" && (
        <form onSubmit={moveOut} className="space-y-3">
          <Labelled label="Last day">
            <input className={field} type="date" required min={resident.start_date} value={end}
              onChange={(e) => setEnd(e.target.value)} />
          </Labelled>
          {end && (
            <Labelled label={`Total rent for ${monthName(monthOf(end))} (₹)`}>
              <input className={field} type="number" min="0" step="0.01" required value={lastRent}
                onChange={(e) => setLastRent(e.target.value)} />
            </Labelled>
          )}
          <button disabled={busy} className={primaryButton}>Save Move Out</button>
        </form>
      )}
      <ErrorText>
        {error.includes("foreign key") ? "Rent payments are recorded for this person. Use Move out instead." : error}
      </ErrorText>
    </div>
  );
}
