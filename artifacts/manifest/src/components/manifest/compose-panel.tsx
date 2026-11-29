import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { MessageCircleQuestion, RotateCcw } from "lucide-react";
import { useComposeApp, type ChatMessage, type Template } from "@workspace/api-client-react";
import { VoicePrompt } from "./voice-prompt";
import { errMsg, PENDING_PROMPT_KEY, useInvalidateApps } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

export function ComposePanel({ templates }: { templates?: Template[] }) {
  const [prompt, setPrompt] = useState("");
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [questions, setQuestions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const compose = useComposeApp();
  const invalidate = useInvalidateApps();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  useEffect(() => {
    const p = sessionStorage.getItem(PENDING_PROMPT_KEY);
    if (p) { setPrompt(p); sessionStorage.removeItem(PENDING_PROMPT_KEY); }
  }, []);

  function submit() {
    const text = prompt.trim();
    setError(null);
    compose.mutate(
      { data: { prompt: text, messages: thread.length ? thread : undefined } },
      {
        onSuccess: (res) => {
          if (res.kind === "clarification" || !res.app) {
            setThread((t) => [...t, { role: "user", content: text }, { role: "assistant", content: res.message }]);
            setQuestions(res.questions ?? []);
            setPrompt("");
            return;
          }
          invalidate(res.app.id);
          toast({ title: `${res.app.name} is ready`, description: res.message });
          setLocation(`/studio/${res.app.id}`);
        },
        onError: (e) => setError(errMsg(e, "The builder could not respond.")),
      },
    );
  }

  return (
    <div id="create" className="min-w-0 max-w-full scroll-mt-24 [overflow-wrap:anywhere]">
      {thread.length > 0 && (
        <div className="mb-4 space-y-3 rounded-2xl border border-border bg-secondary/50 p-4" data-testid="panel-clarification">
          {thread.map((m, i) => (
            <div key={i} className={m.role === "user" ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-[14px] text-primary-foreground" : "max-w-[90%] text-[14px] leading-relaxed"}>
              {m.role === "assistant" && <MessageCircleQuestion className="mb-1 h-4 w-4 text-accent" />}
              {m.content}
            </div>
          ))}
          {questions.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-[14px] text-foreground/85">
              {questions.map((q, i) => <li key={i}>{q}</li>)}
            </ul>
          )}
          <button type="button" onClick={() => { setThread([]); setQuestions([]); }} className="flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground" data-testid="button-reset-thread">
            <RotateCcw className="h-3 w-3" /> Start over
          </button>
        </div>
      )}
      <VoicePrompt
        value={prompt} onChange={setPrompt} onSubmit={submit}
        pending={compose.isPending} pendingLabel="Building with the model"
        submitLabel={thread.length ? "Answer" : "Build it"}
        placeholder={thread.length ? "Answer the questions above, in your own words." : undefined}
        testId="compose"
      />
      {compose.isPending && <p className="mt-2 text-[12.5px] text-muted-foreground">Request sent. The model is writing your tool definition; this usually takes a few seconds.</p>}
      {error && <p className="mt-2 text-[13px] text-destructive" role="alert" data-testid="text-compose-error">{error}</p>}
      {templates && templates.length > 0 && thread.length === 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="self-center font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Start from</span>
          {templates.map((t) => (
            <button key={t.id} type="button" onClick={() => setPrompt(t.prompt)} className="rounded-full border border-border bg-card px-3 py-1.5 text-[13px] transition-colors hover:border-accent hover:text-accent" data-testid={`button-template-${t.id}`}>
              {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
