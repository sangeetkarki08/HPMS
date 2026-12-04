"use client";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Role } from "@/lib/catalog";

export type Project = Record<string, any> & { id: string; name: string };
export type Member = { user_id: string; role: Role; organization: string | null; finance_access: boolean; name: string; email: string };

type Ctx = {
  project: Project;
  setProject: (p: Project) => void;
  userId: string;
  role: Role;
  canWrite: boolean;
  canManage: boolean;
  canFinance: boolean;
  members: Member[];
  reloadMembers: () => Promise<void>;
  memberName: (id?: string | null) => string;
};

const C = createContext<Ctx | null>(null);

export function ProjectProvider({ project: initial, userId, role, financeAccess, children }: {
  project: Project; userId: string; role: Role; financeAccess: boolean; children: ReactNode;
}) {
  const [project, setProject] = useState(initial);
  const [members, setMembers] = useState<Member[]>([]);

  const reloadMembers = async () => {
    const sb = supabaseBrowser();
    const { data: ms } = await sb.from("project_members").select("*").eq("project_id", initial.id);
    const ids = (ms ?? []).map((m) => m.user_id);
    const { data: ps } = ids.length ? await sb.from("profiles").select("id,email,full_name").in("id", ids) : { data: [] as any[] };
    const pm = new Map((ps ?? []).map((p: any) => [p.id, p]));
    setMembers((ms ?? []).map((m: any) => ({
      user_id: m.user_id, role: m.role, organization: m.organization, finance_access: m.finance_access,
      name: pm.get(m.user_id)?.full_name || pm.get(m.user_id)?.email || "Member", email: pm.get(m.user_id)?.email || "",
    })));
  };

  useEffect(() => {
    reloadMembers();
    const sb = supabaseBrowser();
    const ch = sb.channel(`proj:${initial.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_members", filter: `project_id=eq.${initial.id}` }, () => reloadMembers())
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [initial.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Ctx>(() => ({
    project, setProject, userId, role, members, reloadMembers,
    canWrite: ["owner", "admin", "consultant", "contractor"].includes(role),
    canManage: ["owner", "admin"].includes(role),
    canFinance: ["owner", "admin", "lender"].includes(role) || financeAccess,
    memberName: (id) => (id ? members.find((m) => m.user_id === id)?.name ?? "Former member" : "–"),
  }), [project, userId, role, members, financeAccess]); // eslint-disable-line react-hooks/exhaustive-deps

  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useProject() {
  const v = useContext(C);
  if (!v) throw new Error("useProject outside ProjectProvider");
  return v;
}
