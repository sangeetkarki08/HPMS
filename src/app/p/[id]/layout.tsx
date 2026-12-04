import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ProjectProvider } from "@/components/project-context";
import { Shell } from "@/components/shell";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) redirect(`/login?next=/p/${id}`);
  const [{ data: project }, { data: me }] = await Promise.all([
    sb.from("projects").select("*").eq("id", id).maybeSingle(),
    sb.from("project_members").select("role, finance_access").eq("project_id", id).eq("user_id", u.user.id).maybeSingle(),
  ]);
  if (!project || !me) notFound();
  return (
    <ProjectProvider project={project} userId={u.user.id} role={me.role} financeAccess={me.finance_access}>
      <Shell>{children}</Shell>
    </ProjectProvider>
  );
}
