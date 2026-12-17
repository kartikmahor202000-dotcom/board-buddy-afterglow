import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/brand-mark";
import { GoogleButton } from "@/components/google-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Limeboard" },
      { name: "description", content: "Sign in to open your private kanban boards." },
      { property: "og:title", content: "Sign in — Limeboard" },
      { property: "og:description", content: "Sign in to open your private kanban boards." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  // Also covers the return from a full-page provider redirect, which lands back here.
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) void navigate({ to: "/boards", replace: true });
    });
    return () => {
      active = false;
    };
  }, [navigate]);

  async function signIn(provider: "google" | "lovable") {
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: `${window.location.origin}/auth`,
    });
    if (result.error) {
      setBusy(false);
      toast.error("Sign-in didn't work. Please try again.");
      return;
    }
    if (result.redirected) return;
    void navigate({ to: "/boards", replace: true });
  }

  return (
    <main className="app-backdrop flex min-h-screen items-center justify-center p-4">
      <ThemeToggle className="fixed top-4 right-4 rounded-full" />
      <div className="w-full max-w-sm rounded-4xl bg-card p-8 shadow-soft">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <span className="text-xl font-semibold tracking-tight">Limeboard</span>
        </div>
        <h1 className="mt-8 text-3xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to pick up your boards right where you left them.
        </p>
        <div className="mt-8 grid gap-3">
          <GoogleButton onClick={() => void signIn("google")} disabled={busy} />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void signIn("lovable")}
            className="h-11 w-full gap-[10px] rounded-full text-[14px] shadow-none"
          >
            <LovableMark className="size-[18px]" />
            Continue with Lovable
          </Button>
        </div>
      </div>
    </main>
  );
}
