"use client";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function AccountPage() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const { data } = await sb.auth.getUser();
      setEmail(data.user?.email ?? "");
      if (data.user) {
        const { data: p } = await sb.from("profiles").select("full_name, organization").eq("id", data.user.id).maybeSingle();
        setName(p?.full_name ?? ""); setOrg(p?.organization ?? "");
      }
    })();
  }, []);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const sb = supabaseBrowser();
    const { data } = await sb.auth.getUser();
    const { error } = await sb.from("profiles").update({ full_name: name, organization: org || null }).eq("id", data.user!.id);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Profile saved." });
  };
  const savePw = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setMsg({ ok: false, text: "The two passwords don't match." }); return; }
    const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
    if (error) setMsg({ ok: false, text: error.message });
    else { setMsg({ ok: true, text: "Password changed. Use it next time you sign in." }); setPw(""); setPw2(""); }
  };

  return (
    <div className="mx-auto max-w-lg p-6">
      <Link href="/projects" className="text-sm text-brand-600">← Your projects</Link>
      <h1 className="page-title mt-2 mb-4">Your account</h1>
      {msg ? <div className={`mb-4 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.text}</div> : null}
      <form onSubmit={saveProfile} className="card mb-5 space-y-3 p-4">
        <div className="card-t">Profile</div>
        <div className="muted">{email}</div>
        <label className="block"><span className="label">Full name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label className="block"><span className="label">Organisation</span><input className="input" value={org} onChange={(e) => setOrg(e.target.value)} /></label>
        <button className="btn btn-primary">Save profile</button>
      </form>
      <form onSubmit={savePw} className="card space-y-3 p-4">
        <div className="card-t">Set a new password</div>
        <label className="block"><span className="label">New password</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        <label className="block"><span className="label">Repeat new password</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
        <button className="btn btn-primary">Change password</button>
      </form>
    </div>
  );
}
