import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Shield,
  Lock,
  Heart,
  Users,
  User,
  ShieldCheck,
  Crown,
  Info,
  BookOpen,
  Target,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Compassion Care — Confidential Reporting & Counseling" },
      {
        name: "description",
        content:
          "A secure, confidential platform for children, youth and guardians to report challenges and receive counseling support from trusted Compassion project staff.",
      },
      { property: "og:title", content: "Compassion Care — Confidential Reporting & Counseling" },
      {
        property: "og:description",
        content:
          "Secure, confidential reporting and counseling management for Compassion projects.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen flex flex-col bg-black text-white">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden bg-black">
          <div className="absolute inset-0 -z-10 bg-black" />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.08),transparent_60%)]" />

          <div className="mx-auto max-w-6xl px-6 py-24 md:py-32 text-primary-foreground">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
              <Lock className="h-3.5 w-3.5" /> Confidential & child-safe
            </span>
            <h1 className="mt-6 text-4xl md:text-6xl font-display font-semibold leading-[1.05] max-w-3xl">
              A safe place to share what you're carrying.
            </h1>
            <p className="mt-5 text-lg md:text-xl text-white/80 max-w-2xl leading-relaxed">
              Compassion Care lets children, youth, guardians and community members confidentially
              report personal, emotional, spiritual or family challenges — and receive support from
              trusted project counselors.
            </p>
            <div className="mt-10 grid sm:grid-cols-3 gap-3 max-w-3xl">
              {[
                {
                  to: "/auth/user",
                  icon: User,
                  title: "User",
                  desc: "Beneficiaries, guardians & youth",
                },
                {
                  to: "/auth/admin",
                  icon: ShieldCheck,
                  title: "Project Admin",
                  desc: "Counselors & project staff",
                },
                {
                  to: "/auth/super-admin",
                  icon: Crown,
                  title: "Super Admin",
                  desc: "Platform administrators",
                },
              ].map(({ to, icon: Icon, title, desc }) => (
                <Link
                  key={title}
                  to={to}
                  className="group rounded-2xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] backdrop-blur p-5 text-left transition"
                >
                  <div className="h-10 w-10 rounded-xl bg-white/10 grid place-items-center group-hover:bg-white/20 transition">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="mt-4 font-semibold">{title}</div>
                  <div className="text-xs text-white/70 mt-1">{desc}</div>
                  <div className="mt-3 text-xs text-white/90 font-medium">Sign in →</div>
                </Link>
              ))}
            </div>
            <div className="mt-6 text-sm text-white/70">
              New beneficiary?{" "}
              <Link to="/auth/user" className="text-white underline underline-offset-4 font-medium">
                Create your account
              </Link>
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                icon: Lock,
                title: "Confidential by design",
                body: "Reports are encrypted and isolated per project. Beneficiaries can also submit anonymously.",
              },
              {
                icon: Heart,
                title: "Compassionate response",
                body: "Project counselors triage, respond, and follow up — with clear case status the whole way.",
              },
              {
                icon: Users,
                title: "Project-level isolation",
                body: "Each Compassion project (KE0258, KE0259, …) only sees its own beneficiaries and cases.",
              },
            ].map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-2xl bg-card p-7 shadow-(--shadow-soft) border border-border/60"
              >
                <div className="h-11 w-11 rounded-xl bg-accent/10 text-accent grid place-items-center">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* About */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
              <Info className="h-3.5 w-3.5" /> About the project
            </span>
            <h2 className="mt-5 text-3xl md:text-4xl font-display font-semibold">
              About Compassion Connect
            </h2>
            <p className="mt-4 text-white/80 leading-relaxed">
              Compassion Connect is a web-based Reporting and Counseling Management System developed
              by <span className="text-white font-medium">Harryan Rams</span> to improve how
              beneficiary registration, confidential reports, counseling requests, prayer requests,
              assistance requests, and project administration are managed through a secure,
              centralized platform.
            </p>
          </div>

          <div className="mt-10 grid md:grid-cols-3 gap-6">
            {[
              {
                icon: BookOpen,
                title: "The story behind the project",
                body: "Compassion Connect started with an idea: to develop a digital platform that could make reporting, counseling, communication, and project management easier, more organized, and more accessible. The journey began with planning and designing the system, then building its first version and continuing development with modern web tools.",
              },
              {
                icon: Target,
                title: "Our vision",
                body: "To provide a secure, reliable, and centralized digital platform that strengthens communication, supports beneficiaries, improves project administration, and makes reporting and counseling management more effective.",
              },
              {
                icon: User,
                title: "About the creator",
                body: "Harryan Rams is the creator and developer of Compassion Connect. The project represents his journey in learning, exploring technology, solving real-world challenges, and developing digital solutions that can make a meaningful difference.",
              },
            ].map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-2xl bg-card p-7 shadow-(--shadow-soft) border border-border/60"
              >
                <div className="h-11 w-11 rounded-xl bg-accent/10 text-accent grid place-items-center">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{body}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid sm:grid-cols-3 gap-4 rounded-2xl border border-white/15 bg-white/[0.04] backdrop-blur p-6">
            {[
              ["Project", "Compassion Connect"],
              ["Developer", "Harryan Rams"],
              ["Status", "Under Development"],
            ].map(([label, value]) => (
              <div key={label}>
                <div className="text-xs uppercase tracking-wider text-white/50">{label}</div>
                <div className="mt-1 font-medium text-white">{value}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Trust band */}
        <section className="bg-black border-y border-white/10">
          <div className="mx-auto max-w-6xl px-6 py-16 grid md:grid-cols-[1.2fr_1fr] gap-10 items-center">
            <div>
              <h2 className="text-3xl font-display font-semibold">Built for child protection.</h2>
              <p className="mt-4 text-muted-foreground leading-relaxed">
                Strict role-based access, full audit trails, and project data isolation mean that a
                counselor at one project can never see another project's reports. Emergency
                escalation paths surface urgent cases without exposing identities.
              </p>
            </div>
            <div className="rounded-2xl bg-card border border-border/60 p-6 shadow-(--shadow-soft) space-y-4">
              {[
                ["Anonymous reporting", "Beneficiaries can hide their identity."],
                ["Role-based access", "Beneficiary, Project Admin, Super Admin."],
                ["Audit logging", "Every sensitive action is recorded."],
              ].map(([t, d]) => (
                <div key={t} className="flex gap-3">
                  <Shield className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                  <div>
                    <div className="font-medium">{t}</div>
                    <div className="text-sm text-muted-foreground">{d}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60">
        <div className="mx-auto max-w-6xl px-6 py-8 text-sm text-muted-foreground flex flex-wrap justify-between gap-4">
          <span>© {new Date().getFullYear()} Compassion Care</span>
          <span>Confidential · Secure · Child-safe</span>
        </div>
      </footer>
    </div>
  );
}
