import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Users, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: [{ title: "Project Users — Compassion Care" }] }),
  component: UsersPage,
});

interface UserRow {
  id: string;
  full_name: string | null;
  user_number: string | null;
  email: string | null;
  is_active: boolean;
  created_at: string;
  project_id: string | null;
  project_code?: string;
  report_count: number;
}

function UsersPage() {
  const { roles, loading } = useAuth();
  const navigate = useNavigate();
  const allowed = roles.includes("project_admin") || roles.includes("super_admin");
  const [rows, setRows] = useState<UserRow[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!loading && !allowed) navigate({ to: "/dashboard" });
  }, [loading, allowed, navigate]);

  useEffect(() => {
    if (!allowed) return;
    (async () => {
      setBusy(true);
      // RLS automatically scopes profiles to the project for project_admin,
      // and returns all for super_admin. Same for reports.
      const [{ data: profiles }, { data: projects }, { data: reports }] = await Promise.all([
        supabase.from("profiles")
          .select("id, full_name, user_number, email, is_active, created_at, project_id")
          .order("created_at", { ascending: false }),
        supabase.from("projects").select("id, project_code"),
        supabase.from("reports").select("user_id"),
      ]);
      const projectCodeById = new Map((projects ?? []).map((p) => [p.id, p.project_code]));
      const counts = new Map<string, number>();
      (reports ?? []).forEach((r) => counts.set(r.user_id, (counts.get(r.user_id) ?? 0) + 1));
      setRows((profiles ?? []).map((p) => ({
        ...p,
        project_code: p.project_id ? projectCodeById.get(p.project_id) : undefined,
        report_count: counts.get(p.id) ?? 0,
      })));
      setBusy(false);
    })();
  }, [allowed]);

  if (!allowed) return null;

  const filtered = rows.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (r.full_name ?? "").toLowerCase().includes(q) ||
      (r.user_number ?? "").toLowerCase().includes(q) ||
      (r.email ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-accent/10 text-accent grid place-items-center">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-display font-semibold">Project Users</h1>
          <p className="text-sm text-muted-foreground">
            Registered beneficiaries in your project. Data is isolated to your project.
          </p>
        </div>
      </div>

      <div className="mt-6 relative max-w-sm">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search by name, number or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="mt-6 rounded-2xl border border-border/60 bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Full name</TableHead>
              <TableHead>User number</TableHead>
              <TableHead>Project</TableHead>
              <TableHead>Registered</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Reports</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {busy && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-10">
                Loading…
              </TableCell></TableRow>
            )}
            {!busy && filtered.length === 0 && (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-10">
                No users in your project yet.
              </TableCell></TableRow>
            )}
            {filtered.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <div className="font-medium">{u.full_name ?? "—"}</div>
                  <div className="text-xs text-muted-foreground">{u.email}</div>
                </TableCell>
                <TableCell className="font-mono text-sm">{u.user_number ?? "—"}</TableCell>
                <TableCell>{u.project_code ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(u.created_at).toLocaleDateString()}
                </TableCell>
                <TableCell>
                  <Badge variant={u.is_active ? "default" : "secondary"}>
                    {u.is_active ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-medium">{u.report_count}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
