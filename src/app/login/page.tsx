"use client";
import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const nextRaw = params.get("next") || "/projects";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/projects";
  const [mode, setMode] = useState<"in" | "up" | "magic">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const sb = supabaseBrowser();
    const redirect = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push(next); router.refresh();
      } else if (mode === "up") {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirect, data: { full_name: name, organization: org } } });
        if (error) throw error;
        if (data.session) { router.push(next); router.refresh(); }
        else setMsg({ ok: true, text: "Check your email to confirm your account, then sign in." });
      } else {
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setMsg({ ok: true, text: "A sign-in link is on its way to your inbox." });
      }
    } catch (x: any) {
      setMsg({ ok: false, text: x.message ?? "Something went wrong." });
    } finally { setBusy(false); }
  };

  const forgot = async () => {
    if (!email) { setMsg({ ok: false, text: "Enter your email above first." }); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/account` });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "If that email has an account, a link to set a new password is on its way. Check spam too." });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="text-3xl font-semibold">HydroWatch</div>
          <p className="mt-1 text-sm text-brand-100">Hydropower project monitoring, from feasibility to operation</p>
        </div>
        <div className="card p-6">
          <div className="mb-5 flex rounded-lg bg-slate-100 p-1 text-sm">
            {([["in", "Sign in"], ["up", "Create account"], ["magic", "Email link"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setMode(k)} className={`flex-1 rounded-md py-1.5 ${mode === k ? "bg-white font-medium shadow-sm" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
          <form onSubmit={submit} className="space-y-3">
            {mode === "up" ? (
              <>
                <label className="block"><span className="label">Full name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></label>
                <label className="block"><span className="label">Organisation</span><input className="input" value={org} onChange={(e) => setOrg(e.target.value)} placeholder="e.g. ABC Hydro Ltd, XYZ Contractors" /></label>
              </>
            ) : null}
            <label className="block"><span className="label">Email</span><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            {mode !== "magic" ? (
              <label className="block"><span className="label">Password</span><input className="input" type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
            ) : null}
            {mode === "in" ? <button type="button" onClick={forgot} className="text-xs text-brand-600 hover:underline">Forgot password?</button> : null}
            {msg ? <div className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.text}</div> : null}
            <button className="btn btn-primary w-full py-2" disabled={busy}>
              {busy ? "Please wait…" : mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send sign-in link"}
            </button>
          </form>
          <p className="mt-4 text-center text-xs text-slate-500">Invited to a project? Create an account with the same email you were invited with and you&apos;ll see it straight away.</p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
