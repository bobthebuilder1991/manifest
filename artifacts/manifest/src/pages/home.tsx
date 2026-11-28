import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Mic, Glasses, Share2, Lightbulb, ArrowRight } from "lucide-react";
import { useGetTemplates } from "@workspace/api-client-react";
import { Wordmark, Eyebrow } from "@/components/manifest/brand";
import { HudPreview } from "@/components/manifest/hud-preview";
import { VoicePrompt } from "@/components/manifest/voice-prompt";
import { PENDING_PROMPT_KEY } from "@/lib/api";

const SAMPLES = [
  { title: "Investor meeting companion", text: "INVESTOR PREP           2/3\n\nNEXT  Partner meeting\n      ask: runway, hiring plan\n\n[x] Lead with traction\n[ ] Name the risk first\n[ ] Close on next step\n\n> tap: notes   dbl: home" },
  { title: "Networking assistant", text: "PEOPLE MET TODAY          4\n\nLAST  Product lead, logistics\n      follow up: intro deck\n\nOPENERS\n  What are you building now?\n  Who should I meet here?\n\n> up/down: switch screen" },
  { title: "Productivity tracker", text: "FOCUS BLOCK\n\n        18:42\n      remaining\n\nSESSIONS TODAY    3\nDEEP WORK MIN   105\n\n> tap: pause   dbl: reset" },
];

const STEPS = [
  { icon: Lightbulb, k: "Imagine it", d: "Think of the small thing you wish your glasses did. A counter, a checklist, a cue card, a timer." },
  { icon: Mic, k: "Speak it", d: "Dictate it in plain language. Your words become editable text you review before anything is built." },
  { icon: Glasses, k: "Wear it", d: "Preview the 576 x 288 view in the browser, then connect your Even G2 when you choose to." },
  { icon: Share2, k: "Share it", d: "Send a private link to the definition. Your entries and records always stay with you." },
];

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [sample, setSample] = useState(0);
  const [, setLocation] = useLocation();
  const templates = useGetTemplates();

  const go = () => {
    sessionStorage.setItem(PENDING_PROMPT_KEY, prompt.trim());
    setLocation("/sign-up");
  };

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-3.5">
          <Link href="/"><Wordmark /></Link>
          <div className="flex items-center gap-2">
            <Link href="/sign-in" className="rounded-full px-4 py-2 text-sm hover:bg-muted" data-testid="link-sign-in">Sign in</Link>
            <Link href="/sign-up" className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90" data-testid="link-sign-up">Create account</Link>
          </div>
        </div>
      </header>

      <section className="paper-grid relative border-b border-border">
        <div className="mx-auto grid max-w-[1240px] gap-12 px-5 pb-16 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div className="rise">
            <Eyebrow className="text-accent">Voice-first studio for Even Realities G2 and R1</Eyebrow>
            <h1 className="mt-4 text-[2.7rem] font-semibold leading-[0.98] sm:text-[4rem]">
              Describe a tool.<br /><span className="text-accent">Wear</span> it by lunch.
            </h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted-foreground">
              manifest turns a sentence into a small personal app for your glasses. No code, no SDK manuals. Imagine it. Speak it. Wear it. Share it.
            </p>
            <div className="mt-8">
              <VoicePrompt
                value={prompt} onChange={setPrompt} onSubmit={go}
                submitLabel="Continue" voiceEnabled={false} voiceDisabledHint="Sign in to dictate. Typing works now."
                placeholder="A cue card for investor meetings that tracks which questions I have answered..."
                testId="home-prompt"
              />
              <p className="mt-2 text-[12.5px] text-muted-foreground">You will create an account next; your idea is kept in this tab and placed in the builder.</p>
            </div>
          </div>
          <div className="rise lg:pt-6" style={{ animationDelay: "120ms" }}>
            <HudPreview text={SAMPLES[sample].text} caption="Illustrative example" badge="Example" footer="Illustrative sample written for this page. Not a real user app, not hardware output." testId="hud-example" />
            <div className="mt-4 flex flex-wrap gap-1.5">
              {SAMPLES.map((s, i) => (
                <button key={s.title} type="button" onClick={() => setSample(i)} className={`rounded-full border px-3 py-1 text-[12.5px] transition-colors ${i === sample ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"}`} data-testid={`button-sample-${i}`}>
                  {s.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-16">
        <Eyebrow>How it flows</Eyebrow>
        <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, k, d }, i) => (
            <div key={k} className="bg-card p-6">
              <div className="flex items-center justify-between"><Icon className="h-5 w-5 text-accent" /><span className="font-mono text-[11px] text-muted-foreground">0{i + 1}</span></div>
              <h3 className="mt-6 text-xl font-semibold">{k}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-secondary/50">
        <div className="mx-auto max-w-[1240px] px-5 py-16">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <Eyebrow>Example prompts</Eyebrow>
              <h2 className="mt-2 text-3xl font-semibold">Start from a sentence someone already wrote</h2>
            </div>
            <p className="max-w-sm text-[14px] text-muted-foreground">Tap one to drop it into the prompt above. These are starting points, not finished apps.</p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {templates.isLoading && [0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-muted" />)}
            {templates.isError && <p className="text-sm text-muted-foreground">Example prompts could not load right now. You can still write your own above.</p>}
            {templates.data?.map((t, i) => (
              <button
                key={t.id} type="button"
                onClick={() => { setPrompt(t.prompt); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className={`group rounded-2xl border border-card-border bg-card p-6 text-left transition-transform hover:-translate-y-0.5 ${i === 0 ? "lg:row-span-2" : ""}`}
                data-testid={`button-example-${t.id}`}
              >
                <div className="font-mono text-[11px] uppercase tracking-wider text-accent">{t.category}</div>
                <h3 className="mt-2 text-lg font-semibold">{t.name}</h3>
                <p className="mt-1 text-[14px] text-muted-foreground">{t.description}</p>
                <p className="mt-4 border-l-2 border-accent/50 pl-3 text-[13.5px] italic leading-relaxed text-foreground/80">"{t.prompt}"</p>
                <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium group-hover:text-accent">Use this prompt <ArrowRight className="h-3.5 w-3.5" /></span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1240px] gap-10 px-5 py-16 lg:grid-cols-2">
        <div>
          <Eyebrow>What you get</Eyebrow>
          <h2 className="mt-2 text-3xl font-semibold">A studio, not a code editor</h2>
          <ul className="mt-6 space-y-4 text-[15px]">
            {[
              ["Conversation editing", "Ask for changes in words. Every edit becomes a version you can roll back to."],
              ["A live preview that runs", "Counters count, timers tick, checklists check, forms feed calculations."],
              ["Honest release gates", "Validation, source export and packaging tell you exactly what passed and what has not been verified."],
              ["Calendar, only when you say so", "Read and write access are separate, off by default, and every write asks you to confirm."],
            ].map(([a, b]) => (
              <li key={a} className="flex gap-4"><span className="mt-2 h-1.5 w-6 shrink-0 rounded-full bg-accent" /><span><span className="font-medium">{a}.</span> <span className="text-muted-foreground">{b}</span></span></li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-card-border bg-card p-6">
          <Eyebrow>Straight answers</Eyebrow>
          <dl className="mt-4 space-y-4 text-[14px]">
            <div><dt className="font-medium">Is the browser preview the real glasses?</dt><dd className="text-muted-foreground">No. It is a readable approximation of the 576 x 288 display. Hardware connection is a separate, explicit step.</dd></div>
            <div><dt className="font-medium">Is there an app marketplace?</dt><dd className="text-muted-foreground">No. You build for yourself and share private links to definitions.</dd></div>
            <div><dt className="font-medium">Does sharing expose my data?</dt><dd className="text-muted-foreground">Never. Links carry the definition only; your records stay in your account.</dd></div>
          </dl>
          <Link href="/sign-up" className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground" data-testid="link-cta-bottom">Start building <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1240px] flex-col justify-between gap-2 px-5 py-8 text-[13px] text-muted-foreground sm:flex-row">
          <span>manifest. Imagine it. Speak it. Wear it. Share it.</span>
          <span>Independent studio for Even Realities G2 and R1.</span>
        </div>
      </footer>
    </div>
  );
}
