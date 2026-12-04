"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useProject } from "@/components/project-context";
import { useTable } from "@/lib/hooks";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ftime } from "@/lib/util";
import { ROLE_LABEL } from "@/lib/catalog";
import { ErrorNote, PageHeader } from "@/components/ui";

const CHANNELS = [
  ["general", "General"], ["site", "Site & construction"], ["design", "Design & engineering"],
  ["approvals", "Approvals & government"], ["finance", "Finance & lenders"], ["om", "Commissioning & O&M"],
];

export default function MessagesPage() {
  const { project, userId, members, memberName } = useProject();
  const [ch, setCh] = useState("general");
  const msgs = useTable("messages", project.id, { order: "created_at", ascending: false, limit: 300, filter: ["channel", ch] });
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [online, setOnline] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const list = [...msgs.rows].reverse();

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [list.length, ch]);

  // Presence: who is online in this project right now
  useEffect(() => {
    const sb = supabaseBrowser();
    const p = sb.channel(`presence:${project.id}`, { config: { presence: { key: userId } } });
    p.on("presence", { event: "sync" }, () => setOnline(Object.keys(p.presenceState())))
      .subscribe(async (s) => { if (s === "SUBSCRIBED") await p.track({ at: Date.now() }); });
    return () => { sb.removeChannel(p); };
  }, [project.id, userId]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim() && !file) return;
    setBusy(true); setErr(null);
    try {
      const sb = supabaseBrowser();
      let attachment_path: string | null = null;
      if (file) {
        attachment_path = `${project.id}/messages/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const { error } = await sb.storage.from("project-files").upload(attachment_path, file);
        if (error) throw error;
      }
      const { error } = await sb.from("messages").insert({ project_id: project.id, channel: ch, body: body.trim() || file!.name, attachment_path });
      if (error) throw error;
      setBody(""); setFile(null);
      await msgs.reload();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  const open = async (path: string) => {
    const { data } = await supabaseBrowser().storage.from("project-files").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  };

  return (
    <div>
      <PageHeader title="Messages" sub="Project-wide channels for the owner, contractors, consultants, lenders and government. Messages arrive instantly for everyone on the project." />
      <ErrorNote msg={msgs.error || err} />
      <div className="grid gap-4 lg:grid-cols-[220px_1fr_220px]">
        <div className="card p-2">
          {CHANNELS.map(([k, l]) => (
            <button key={k} onClick={() => setCh(k)} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${ch === k ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50"}`}># {l}</button>
          ))}
        </div>
        <div className="card flex h-[70vh] flex-col">
          <div className="card-h"><span className="card-t"># {CHANNELS.find(([k]) => k === ch)?.[1]}</span></div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {list.length === 0 ? <p className="muted text-center">No messages yet. Start the conversation.</p> : list.map((m) => {
              const mine = m.created_by === userId;
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
                  <div className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${mine ? "bg-brand-600 text-white" : "bg-slate-100"}`}>
                    <div className={`mb-0.5 text-xs ${mine ? "text-brand-100" : "text-slate-500"}`}>{mine ? "You" : memberName(m.created_by)} · {ftime(m.created_at)}</div>
                    <div className="whitespace-pre-wrap break-words">{m.body}</div>
                    {m.attachment_path ? <button onClick={() => open(m.attachment_path)} className={`mt-1 text-xs underline ${mine ? "text-white" : "text-brand-600"}`}>📎 {m.attachment_path.split("/").pop()?.replace(/^\d+-/, "")}</button> : null}
                  </div>
                </div>
              );
            })}
            <div ref={end} />
          </div>
          <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-100 p-3">
            <textarea className="input min-h-10 flex-1 resize-none" rows={2} placeholder="Write a message… (Enter to send, Shift+Enter for a new line)" value={body}
              onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement).requestSubmit(); } }} />
            <label className="btn cursor-pointer" title="Attach a file">📎<input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
            <button className="btn btn-primary" disabled={busy}>Send</button>
          </form>
          {file ? <div className="px-3 pb-2 text-xs text-slate-500">Attached: {file.name} <button className="text-red-600" onClick={() => setFile(null)}>remove</button></div> : null}
        </div>
        <div className="card p-3">
          <div className="label">People ({members.length})</div>
          <ul className="space-y-2">
            {[...members].sort((a, b) => Number(online.includes(b.user_id)) - Number(online.includes(a.user_id))).map((m) => (
              <li key={m.user_id} className="flex items-start gap-2 text-sm">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${online.includes(m.user_id) ? "bg-emerald-500" : "bg-slate-300"}`} />
                <span><span className="block">{m.name}</span><span className="block text-xs text-slate-500">{ROLE_LABEL[m.role]}{m.organization ? ` · ${m.organization}` : ""}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
