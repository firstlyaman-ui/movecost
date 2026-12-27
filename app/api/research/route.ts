import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { generateText, Output } from "ai";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 300;

// Default engine: Perplexity Sonar through Vercel AI Gateway. On Vercel it signs in with the
// deployment's own OIDC token, so no API key is needed. Sonar searches the web itself.
const SONAR = "perplexity/sonar";
const FORMATTER = "google/gemini-3.5-flash-lite"; // only used if Sonar's JSON can't be read
// Optional engine: Claude with its web-search tool, used only when ANTHROPIC_API_KEY is set.
const CLAUDE = "claude-opus-5-5";
const BETAS = ["server-side-fallback-2026-07-01"];

interface Head { section: string; key: string; label: string; min: number; avg: number }
interface Body {
  mode: "costs" | "ask";
  city: string;
  state?: string;
  business?: string | null;
  household?: string;
  cash?: number;
  heads?: Head[];
  question?: string;
  accessCode?: string;
}
type Send = (o: unknown) => void;
type Source = { url: string; title: string };

const Proposal = z.object({
  summary: z.string().describe("2-4 sentence plain-language summary of what the research found"),
  updates: z.array(z.object({
    section: z.enum(["reloc", "living", "setup", "bizMonthly", "reserves"]),
    key: z.string().describe("key of the existing head to update, or 'new' to add a head"),
    label: z.string(),
    min: z.number().describe("realistic minimum in INR"),
    avg: z.number().describe("realistic average in INR"),
    reason: z.string().describe("one sentence: why, citing the finding"),
    sourceUrl: z.string().describe("URL of the best supporting source, or empty string"),
    confidence: z.enum(["high", "medium", "low"]),
  })),
  insights: z.array(z.string()).describe("market insights: demand, competition, seasonality, regulations"),
  localities: z.array(z.object({ name: z.string(), why: z.string() })).describe("recommended localities for living / the business"),
  answer: z.string().describe("for mode=ask: the direct answer in markdown-free plain text; otherwise empty string"),
});
type ProposalT = z.infer<typeof Proposal>;

// Very small in-memory throttle (per warm instance). Set RESEARCH_ACCESS_CODE to fully restrict use.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_IPS = 5000;
const hits = new Map<string, number[]>();
let lastPrune = 0;

/** Drop expired timestamps and forget IPs with no recent hits so the map cannot grow unbounded. */
function pruneHits(now: number, force = false) {
  if (!force && now - lastPrune < 60_000 && hits.size < MAX_TRACKED_IPS) return;
  lastPrune = now;
  for (const [key, times] of hits) {
    const fresh = times.filter((t) => now - t < WINDOW_MS);
    if (fresh.length === 0) hits.delete(key);
    else hits.set(key, fresh);
  }
  // Hard cap: if a flood of distinct IPs is still inside the window, evict the oldest inserted keys.
  if (hits.size > MAX_TRACKED_IPS) {
    const extra = hits.size - MAX_TRACKED_IPS;
    let n = 0;
    for (const key of hits.keys()) {
      hits.delete(key);
      if (++n >= extra) break;
    }
  }
}

function throttled(ip: string) {
  const now = Date.now();
  pruneHits(now);
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > MAX_TRACKED_IPS) pruneHits(now, true);
  return arr.length > 10;
}

const HeadSchema = z.object({
  section: z.string().max(40),
  key: z.string().max(80),
  label: z.string().max(200),
  min: z.number().finite(),
  avg: z.number().finite(),
});

const BodySchema = z.object({
  mode: z.enum(["costs", "ask"]),
  city: z.string().trim().min(1).max(120),
  state: z.string().max(80).optional(),
  business: z.string().max(160).nullable().optional(),
  household: z.string().max(400).optional(),
  cash: z.number().finite().optional(),
  heads: z.array(HeadSchema).max(200).optional(),
  question: z.string().max(2000).optional(),
  accessCode: z.string().max(200).optional(),
});

/**
 * Paid research is open in local development. In production it requires RESEARCH_ACCESS_CODE;
 * if that variable is missing the endpoint refuses to call the AI instead of running open.
 */
function accessDenied(provided: string | undefined): Response | null {
  const code = process.env.RESEARCH_ACCESS_CODE?.trim();
  if (!code) {
    if (process.env.NODE_ENV === "production") {
      return Response.json(
        { error: "The research agent is disabled until RESEARCH_ACCESS_CODE is configured." },
        { status: 503 },
      );
    }
    return null;
  }
  if (provided !== code) return Response.json({ error: "This research agent needs an access code." }, { status: 401 });
  return null;
}

const SYSTEM = "You are a meticulous relocation and small-business cost researcher for Indian cities. Report only figures you found in sources; say when you could not verify something.";

const headList = (b: Body) => (b.heads ?? []).map((h) => `- [${h.section}/${h.key}] ${h.label}: min ₹${h.min}, avg ₹${h.avg}`).join("\n");

function researchPrompt(b: Body) {
  const base = `Destination: ${b.city}${b.state ? ", " + b.state : ""}, India.
Business planned: ${b.business ?? "none (moving for a job)"}.
Household: ${b.household ?? "not given"}. Liquid cash: ₹${b.cash ?? "unknown"}.`;
  if (b.mode === "ask") {
    return `${base}

The person planning this move asks: "${b.question}"

Research this on the web (current ${new Date().getFullYear()} information, Indian sources preferred) and report findings with the numbers you found and where each came from. Then also note any cost heads below that your findings show are clearly off.

Current cost estimates in the planner:
${headList(b)}`;
  }
  return `${base}

You are checking a relocation + business-setup budget against current market data. Search the web to verify the most important and most uncertain heads below for ${b.city}: residential rent for the chosen home size in mid-range localities, commercial rent per sq ft on typical high streets for this business, security-deposit norms, grocery and utility costs, staff wages, licence/registration fees for this business type, and any head that is clearly missing (for example a mandatory licence or a local cost). Prefer listing portals, government fee schedules and recent news. Note the source for every number. Also note 3-5 localities that suit living and this business, and market insights (demand, competition, seasonality, rules).

Current cost estimates in the planner (INR; monthly sections are per month):
${headList(b)}`;
}

const formatRules = (b: Body) => `Only propose an update when the research gives a sourced figure that differs meaningfully (>10%) from the planner, or a missing head. Use the existing head's exact key and section; use key "new" for new heads. Keep amounts in INR on the same basis as the planner (monthly for living/bizMonthly, one-time otherwise). ${b.mode === "ask" ? "Put the direct answer to the question in 'answer', with the key numbers." : "Leave 'answer' empty."}`;

// ---------- Engine 1: Perplexity Sonar via AI Gateway (no key on Vercel) ----------
async function runGateway(b: Body, send: Send, reqSignal?: AbortSignal): Promise<{ data: ProposalT; sources: Source[] }> {
  send({ type: "status", text: `Searching the web for ${b.city}…` });
  const signal = reqSignal ? AbortSignal.any([reqSignal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000);
  try {
    const r = await generateText({
      model: SONAR,
      system: SYSTEM,
      prompt: `${researchPrompt(b)}\n\nReturn the result in the required JSON format. ${formatRules(b)}`,
      output: Output.object({ schema: Proposal }),
      maxOutputTokens: 6000,
      abortSignal: signal,
    });
    return { data: r.output, sources: urlSources(r.sources) };
  } catch (e) {
    if (isAuthError(e) || isBillingError(e)) throw e; // retrying won't help
    // Sonar occasionally returns JSON that doesn't match the schema: fall back to plain notes, then format them.
    send({ type: "status", text: "Re-reading the findings…" });
    const notes = await generateText({ model: SONAR, system: SYSTEM, prompt: researchPrompt(b), maxOutputTokens: 4000, abortSignal: signal });
    send({ type: "status", text: "Turning findings into proposed changes…" });
    const f = await generateText({
      model: FORMATTER,
      prompt: `Mode: ${b.mode}. Convert these research notes into the JSON format. ${formatRules(b)}\n\nPlanner heads:\n${headList(b)}\n\nResearch notes:\n${notes.text}`,
      output: Output.object({ schema: Proposal }),
      maxOutputTokens: 6000,
      abortSignal: signal,
    });
    return { data: f.output, sources: urlSources(notes.sources) };
  }
}

function urlSources(src: readonly { sourceType: string; url?: string; title?: string }[] | undefined): Source[] {
  const seen = new Map<string, string>();
  for (const s of src ?? []) if (s.sourceType === "url" && s.url && !seen.has(s.url)) seen.set(s.url, s.title ?? "");
  return [...seen].slice(0, 12).map(([url, title]) => ({ url, title }));
}

// ---------- Engine 2: Claude with web search (only if ANTHROPIC_API_KEY is set) ----------
async function runClaude(b: Body, send: Send, reqSignal?: AbortSignal): Promise<{ data: ProposalT; sources: Source[] }> {
  const client = new Anthropic();
  send({ type: "status", text: "Planning research…" });
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: researchPrompt(b) }];
  const sources = new Map<string, string>();
  let notes = "";
  // Research phase: web search runs server-side; resume if the server pauses a long turn.
  const claudeSignal = reqSignal ? AbortSignal.any([reqSignal, AbortSignal.timeout(240_000)]) : AbortSignal.timeout(240_000);
  for (let turn = 0; turn < 4; turn++) {
    const s = client.beta.messages.stream({
      model: CLAUDE,
      max_tokens: 32000,
      betas: BETAS,
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: SYSTEM,
      tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 8, user_location: { type: "approximate", country: "IN", city: b.city } }],
      messages,
    }, { signal: claudeSignal });
    s.on("contentBlock", (block) => {
      if (block.type === "server_tool_use" && block.name === "web_search") {
        const q = (block.input as { query?: string })?.query;
        if (q) send({ type: "status", text: `Searching: ${q}` });
      } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) if (r.type === "web_search_result") sources.set(r.url, r.title);
        send({ type: "status", text: `Reading ${block.content.length} results…` });
      }
    });
    const msg = await s.finalMessage();
    for (const block of msg.content) if (block.type === "text") notes += block.text;
    if (msg.stop_reason === "refusal") throw new Error("The model declined this research request.");
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    break;
  }

  send({ type: "status", text: "Turning findings into proposed changes…" });
  const parsed = await client.beta.messages.parse({
    model: CLAUDE,
    max_tokens: 16000,
    betas: BETAS,
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Proposal) },
    messages: [{
      role: "user",
      content: `Mode: ${b.mode}. Convert these research notes into the JSON format.\n${formatRules(b)}\n\nPlanner heads:\n${headList(b)}\n\nResearch notes:\n${notes}`,
    }],
  }, { signal: claudeSignal });
  const data = parsed.parsed_output;
  if (!data) throw new Error("Could not read the agent's findings.");
  return { data, sources: [...sources].slice(0, 12).map(([url, title]) => ({ url, title })) };
}

// ---------- Errors ----------
const msgOf = (e: unknown) => (e instanceof Error ? e.message : "");
const nameOf = (e: unknown) => (e as { name?: string })?.name ?? "";
const isAuthError = (e: unknown) => /Authentication|LoadAPIKey/i.test(nameOf(e)) || /Unauthenticated|AI_GATEWAY_API_KEY|No authentication/i.test(msgOf(e));
const isBillingError = (e: unknown) => /credit|insufficient|quota|balance|402/i.test(msgOf(e));

function errorText(e: unknown) {
  if (e instanceof Anthropic.RateLimitError) return "The research agent is busy (rate limited). Try again in a minute.";
  if (e instanceof Anthropic.AuthenticationError) return "The research agent's Anthropic API key is invalid.";
  if (e instanceof Anthropic.APIError) {
    if (process.env.NODE_ENV === "production") return "Research failed. Please try again.";
    return `Research failed: ${e.message}`;
  }
  const msg = msgOf(e);
  if (isAuthError(e)) return "The research agent can't sign in to Vercel AI Gateway. It only works on the Vercel deployment.";
  if (/credit card/i.test(msg)) return "The research agent isn't switched on yet: the site owner needs to add a card in Vercel → AI Gateway to unlock the free monthly credit.";
  if (isBillingError(e)) return "The research agent's free AI credit for this month is used up. Try again next month.";
  if (/RateLimit/i.test(nameOf(e)) || /429/.test(msg)) return "The research agent is busy (rate limited). Try again in a minute.";
  if (/Timeout|Abort/i.test(nameOf(e))) return "The research took too long. Please try again.";
  if (process.env.NODE_ENV === "production") return "Research failed. Please try again.";
  return msg ? `Research failed: ${msg}` : "Research failed. Please try again.";
}

/** Raw error, shown only on preview deployments to help debugging. */
function previewDetail(e: unknown) {
  if (process.env.VERCEL_ENV !== "preview") return {};
  const cause = JSON.stringify((e as { cause?: unknown })?.cause ?? "");
  return { detail: `${nameOf(e)}: ${msgOf(e)} ${cause}`.slice(0, 1500) };
}

async function run(b: Body, send: Send, signal?: AbortSignal) {
  try {
    const { data, sources } = process.env.ANTHROPIC_API_KEY ? await runClaude(b, send, signal) : await runGateway(b, send, signal);
    send({ type: "result", data, sources });
  } catch (e) {
    console.error("research failed", e);
    send({ type: "error", text: errorText(e), ...previewDetail(e) });
  }
}

export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Invalid research request." }, { status: 400 });
  const body: Body = parsed.data;

  const denied = accessDenied(body.accessCode);
  if (denied) return denied;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (throttled(ip)) return Response.json({ error: "Too many research runs from this connection. Try again in an hour." }, { status: 429 });
  if (body.mode === "ask" && !body.question?.trim()) return Response.json({ error: "City (and a question in ask mode) is required." }, { status: 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      await run(body, (o) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n")), req.signal);
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

// Smoke test for preview deployments only (they sit behind Vercel login). Disabled in production.
export async function GET(req: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 405 });
  const provided = req.headers.get("x-access-code") ?? new URL(req.url).searchParams.get("accessCode") ?? undefined;
  const denied = accessDenied(provided);
  if (denied) return denied;
  const events: unknown[] = [];
  await run({ mode: "ask", city: "Jaipur", state: "Rajasthan", business: "Café / Coffee shop", question: "What is the typical monthly rent for a 2BHK flat in a mid-range locality of Jaipur?", heads: [{ section: "living", key: "rent", label: "House rent (2 BHK)", min: 10900, avg: 16000 }] }, (o) => events.push(o), req.signal);
  return Response.json({ engine: process.env.ANTHROPIC_API_KEY ? "claude" : "gateway", events });
}
