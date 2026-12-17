import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, MessageCircle, MoonStar, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { supabase } from "@/integrations/supabase/client";

const title = "Limeboard — kanban boards with a built-in assistant";
const description =
  "Plan your work on as many boards and lists as you like, and ask the built-in assistant to add, move and edit tasks for you.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: MessageCircle, title: "Ask the assistant", text: "“Move the invoice task to Done” — it changes the board for you." },
  { icon: Save, title: "Always saved", text: "Boards, tasks and chats are waiting when you come back." },
  { icon: MoonStar, title: "Day and night", text: "Switch to night mode whenever your eyes ask for it." },
];

function Index() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
  }, []);

  return (
    <main className="app-backdrop min-h-screen px-4 py-6 sm:px-8">
      <header className="mx-auto flex max-w-5xl items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <span className="text-xl font-semibold tracking-tight">Limeboard</span>
        </div>
        <ThemeToggle className="rounded-full" />
      </header>

      <section className="mx-auto mt-16 max-w-5xl sm:mt-24">
        <h1 className="max-w-3xl text-5xl font-semibold tracking-tight text-balance sm:text-7xl">
          Your work, on boards that talk back.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">{description}</p>
        <Link
          to="/boards"
          className="mt-8 inline-flex h-13 items-center gap-2 rounded-full bg-primary px-7 text-base font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
        >
          {signedIn ? "Open my boards" : "Sign in to start"}
          <ArrowRight className="size-4" />
        </Link>

        <div className="mt-16 grid gap-4 sm:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-3xl bg-surface p-6 backdrop-blur-sm">
              <span className="flex size-11 items-center justify-center rounded-full bg-lime text-lime-foreground">
                <f.icon className="size-5" />
              </span>
              <h2 className="mt-4 text-lg font-semibold">{f.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
