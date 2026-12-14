import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Shared notification model.
 *
 * Notifications are *derived live* from existing data (reports, registrations,
 * the audit trail) — there is no notifications table. "Read" and "deleted"
 * (dismissed) state is therefore persisted per user in `localStorage`, and this
 * module is the single source of truth so the header badge and the notification
 * page always agree.
 */

export type NotifType =
  "report" | "counseling" | "assignment" | "registration" | "security" | "admin";

export interface Notif {
  id: string;
  type: NotifType;
  title: string;
  description: string;
  at: string;
  to: string;
}

export const ADMIN_NOTIFICATIONS_KEY = "cc.project-admin.notifications.read";
export const SUPER_ADMIN_NOTIFICATIONS_KEY = "cc.sa.notifications.read";

interface PersistedState {
  read: string[];
  dismissed: string[];
}

const listeners = new Map<string, Set<() => void>>();
const snapshots = new Map<string, PersistedState>();

const EMPTY: PersistedState = { read: [], dismissed: [] };

function readState(key: string): PersistedState {
  const cached = snapshots.get(key);
  if (cached) return cached;
  let read: string[] = [];
  let dismissed: string[] = [];
  if (typeof window !== "undefined") {
    try {
      const r = window.localStorage.getItem(key);
      if (r) read = JSON.parse(r) as string[];
      const d = window.localStorage.getItem(`${key}:dismissed`);
      if (d) dismissed = JSON.parse(d) as string[];
    } catch {
      /* ignore malformed storage */
    }
  }
  const snap: PersistedState = { read, dismissed };
  snapshots.set(key, snap);
  return snap;
}

function persist(key: string, next: PersistedState) {
  snapshots.set(key, next);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, JSON.stringify(next.read));
      window.localStorage.setItem(`${key}:dismissed`, JSON.stringify(next.dismissed));
    } catch {
      /* ignore quota / privacy-mode errors */
    }
  }
  listeners.get(key)?.forEach((cb) => cb());
}

function subscribe(key: string, cb: () => void) {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(cb);
  return () => {
    set.delete(cb);
  };
}

function useNotificationState(key: string) {
  const [state, setState] = useState<PersistedState>(EMPTY);

  useEffect(() => {
    setState(readState(key));
    return subscribe(key, () => setState(readState(key)));
  }, [key]);

  const update = useCallback(
    (mutate: (prev: PersistedState) => PersistedState) => {
      const prev = readState(key);
      const next = mutate(prev);
      if (next === prev) return; // no change → no write, no re-render
      persist(key, next);
    },
    [key],
  );

  return { state, update };
}

// ---------------------------------------------------------------------------
// Derivation — reads existing data, never writes to the database.
// ---------------------------------------------------------------------------

export async function fetchProjectAdminNotifications(): Promise<Notif[]> {
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  // RLS scopes these queries to the administrator's own project.
  const [{ data: reports }, { data: newUsers }] = await Promise.all([
    supabase
      .from("reports")
      .select("id, subject, status, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("profiles")
      .select("id, full_name, email, created_at")
      .gte("created_at", monthAgo)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const list: Notif[] = [];

  (reports ?? []).forEach((r) => {
    if (r.status === "new") {
      list.push({
        id: `report:${r.id}`,
        type: "report",
        title: "New confidential report submitted",
        description: `“${r.subject}” needs triage`,
        at: r.created_at,
        to: "/admin/reports",
      });
    } else if (["in_counseling", "responded", "escalated"].includes(r.status)) {
      list.push({
        id: `counseling:${r.id}`,
        type: "counseling",
        title: "Case awaiting follow-up",
        description: `“${r.subject}” is ${r.status.replace("_", " ")}`,
        at: r.created_at,
        to: "/admin/counseling",
      });
    }
  });

  (newUsers ?? []).forEach((u) => {
    list.push({
      id: `user:${u.id}`,
      type: "registration",
      title: "New beneficiary registered",
      description: u.full_name ?? u.email ?? "A new account was created in your project",
      at: u.created_at,
      to: "/admin/users",
    });
  });

  list.sort((a, b) => b.at.localeCompare(a.at));
  return list;
}

const SECURITY_PREFIX = ["admin."];

export async function fetchSuperAdminNotifications(): Promise<Notif[]> {
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const [{ data: reports }, { data: newUsers }, { data: logs }, { data: projs }] =
    await Promise.all([
      supabase
        .from("reports")
        .select("id, subject, status, project_id, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("profiles")
        .select("id, full_name, email, created_at")
        .gte("created_at", monthAgo)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("audit_logs")
        .select("id, action, entity_type, created_at")
        .order("created_at", { ascending: false })
        .limit(150),
      supabase.from("projects").select("id, project_code"),
    ]);

  const code = new Map((projs ?? []).map((p) => [p.id, p.project_code]));

  const list: Notif[] = [];

  (reports ?? []).forEach((r) => {
    const project = code.get(r.project_id) ?? "—";
    if (r.status === "new") {
      list.push({
        id: `report:${r.id}`,
        type: "report",
        title: "New confidential report submitted",
        description: `“${r.subject}” · ${project}`,
        at: r.created_at,
        to: "/super-admin/reports",
      });
    } else if (["in_counseling", "responded"].includes(r.status)) {
      list.push({
        id: `counseling:${r.id}`,
        type: "counseling",
        title: "Case awaiting follow-up",
        description: `“${r.subject}” is ${r.status.replace("_", " ")} · ${project}`,
        at: r.created_at,
        to: "/super-admin/counseling",
      });
    }
  });

  (newUsers ?? []).forEach((u) => {
    list.push({
      id: `user:${u.id}`,
      type: "registration",
      title: "New user registration",
      description: u.full_name ?? u.email ?? "A new account was created",
      at: u.created_at,
      to: "/super-admin/users",
    });
  });

  (logs ?? []).forEach((l) => {
    const isSecurity = SECURITY_PREFIX.some((p) => l.action.startsWith(p));
    list.push({
      id: `audit:${l.id}`,
      type: isSecurity ? "security" : "admin",
      title: l.action.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      description: l.entity_type ? `Entity: ${l.entity_type}` : "Platform activity",
      at: l.created_at,
      to: isSecurity ? "/super-admin/security" : "/super-admin/audit-logs",
    });
  });

  list.sort((a, b) => b.at.localeCompare(a.at));
  return list;
}

// ---------------------------------------------------------------------------
// Hook — used by both the header shells (badge) and the notification pages.
// ---------------------------------------------------------------------------

export interface NotificationsApi {
  /** Everything that still exists (deleted/dismissed items removed). */
  items: Notif[];
  read: Set<string>;
  unreadCount: number;
  loading: boolean;
  markRead: (id: string) => void;
  markAllRead: () => void;
  /** Permanently removes a message from this user's notification list. */
  dismiss: (id: string) => void;
}

/**
 * @param key          per-role storage key so admin and super admin state are independent
 * @param fetcher      stable module-level function that derives the notifications
 * @param refreshToken when this value changes the notifications are re-fetched;
 *                     pass `null` to defer fetching until the caller is ready
 */
export function useNotifications(
  key: string,
  fetcher: () => Promise<Notif[]>,
  refreshToken: string | null,
): NotificationsApi {
  const { state, update } = useNotificationState(key);
  const [all, setAll] = useState<Notif[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (refreshToken === null) return;
    let cancelled = false;
    setLoading(true);
    fetcher()
      .then((list) => {
        if (cancelled) return;
        setAll(list);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAll([]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, refreshToken]);

  const readSet = useMemo(() => new Set(state.read), [state.read]);
  const dismissedSet = useMemo(() => new Set(state.dismissed), [state.dismissed]);

  const items = useMemo(() => all.filter((n) => !dismissedSet.has(n.id)), [all, dismissedSet]);

  const unreadCount = useMemo(
    () => items.filter((n) => !readSet.has(n.id)).length,
    [items, readSet],
  );

  // Drop read/dismissed ids whose source row no longer exists, so stored state
  // never grows without bound and the badge cannot get stuck.
  useEffect(() => {
    if (loading) return;
    const ids = new Set(all.map((n) => n.id));
    update((prev) => {
      const read = prev.read.filter((id) => ids.has(id));
      const dismissed = prev.dismissed.filter((id) => ids.has(id));
      if (read.length === prev.read.length && dismissed.length === prev.dismissed.length) {
        return prev;
      }
      return { read, dismissed };
    });
  }, [loading, all, update]);

  const markRead = useCallback(
    (id: string) =>
      update((prev) => (prev.read.includes(id) ? prev : { ...prev, read: [...prev.read, id] })),
    [update],
  );

  const markAllRead = useCallback(
    () =>
      update((prev) => ({
        ...prev,
        read: [...new Set([...prev.read, ...all.map((n) => n.id)])],
      })),
    [update, all],
  );

  const dismiss = useCallback(
    (id: string) =>
      update((prev) =>
        prev.dismissed.includes(id) ? prev : { ...prev, dismissed: [...prev.dismissed, id] },
      ),
    [update],
  );

  return { items, read: readSet, unreadCount, loading, markRead, markAllRead, dismiss };
}
