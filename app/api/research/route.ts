import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 300;

const MODEL = "claude-opus-5-5";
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

// Very small in-memory throttle (per warm instance). Set RESEARCH_ACCESS_CODE to fully restrict use.
const hits = new Map<string, number[]>();
function throttled(ip: string) {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 10;
}

function researchPrompt(b: Body) {
  const heads = (b.heads ?? []).map((h) => `- [${h.section}/${h.key}] ${h.label}: min ₹${h.min}, avg ₹${h.avg}`).join("\n");
  const base = `Destination: ${b.city}${b.state ? ", " + b.state : ""}, India.
Business planned: ${b.business ?? "none (moving for a job)"}.
Household: ${b.household ?? "not given"}. Liquid cash: ₹${b.cash ?? "unknown"}.`;
  if (b.mode === "ask") {
    return `${base}

The person planning this move asks: "${b.question}"

Research this on the web (current ${new Date().getFullYear()} information, Indian sources preferred) and write findings with the numbers you found and where each came from. Then also note any cost heads below that your findings show are clearly off.

Current cost estimates in the planner:
${heads}`;
  }
  return `${base}

You are checking a relocation + business-setup budget against current market data. Use web search to verify the most important and most uncertain heads below for ${b.city}: residential rent for the chosen home size in mid-range localities, commercial rent per sq ft on typical high streets for this business, security-deposit norms, grocery and utility costs, staff wages, licence/registration fees for this business type, and any head that is clearly missing (for example a mandatory licence or a local cost). Prefer listing portals, government fee schedules and recent news. Note the source for every number. Also note 3-5 localities that suit living and this business, and market insights (demand, competition, seasonality, rules).

Current cost estimates in the planner (INR; monthly sections are per month):
${heads}

Write your findings as notes: for each head you checked, the figure you found, the source URL, and whether the planner's number looks too low, too high or about right.`;
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "The research agent is not configured yet: add ANTHROPIC_API_KEY in the Vercel project's environment variables and redeploy." }, { status: 503 });
  }
  const body = (await req.json()) as Body;
  const code = process.env.RESEARCH_ACCESS_CODE;
  if (code && body.accessCode !== code) return Response.json({ error: "This research agent needs an access code." }, { status: 401 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (throttled(ip)) return Response.json({ error: "Too many research runs from this connection. Try again in an hour." }, { status: 429 });
  if (!body.city || (body.mode === "ask" && !body.question?.trim())) return Response.json({ error: "City (and a question in ask mode) is required." }, { status: 400 });

  const client = new Anthropic();
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        send({ type: "status", text: "Planning research…" });
        const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: researchPrompt(body) }];
        const sources = new Map<string, string>();
        let notes = "";
        // Research phase: web search runs server-side; resume if the server pauses a long turn.
        for (let turn = 0; turn < 4; turn++) {
          const s = client.beta.messages.stream({
            model: MODEL,
            max_tokens: 32000,
            betas: BETAS,
            fallbacks: "default",
            output_config: { effort: "medium" },
            system: "You are a meticulous relocation and small-business cost researcher for Indian cities. Report only figures you found in sources; say when you could not verify something.",
            tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 8, user_location: { type: "approximate", country: "IN", city: body.city } }],
            messages,
          });
          s.on("contentBlock", (block) => {
            if (block.type === "server_tool_use" && block.name === "web_search") {
              const q = (block.input as { query?: string })?.query;
              if (q) send({ type: "status", text: `Searching: ${q}` });
            } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
              for (const r of block.content) if (r.type === "web_search_result") sources.set(r.url, r.title);
              send({ type: "status", text: `Reading ${Array.isArray(block.content) ? block.content.length : 0} results…` });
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
          model: MODEL,
          max_tokens: 16000,
          betas: BETAS,
          fallbacks: "default",
          output_config: { effort: "low", format: betaZodOutputFormat(Proposal) },
          messages: [{
            role: "user",
            content: `Mode: ${body.mode}. Convert these research notes into the JSON format.
Only propose an update when the notes give a sourced figure that differs meaningfully (>10%) from the planner, or a missing head. Use the existing head's exact key and section; use key "new" for new heads. Keep amounts in INR on the same basis as the planner (monthly for living/bizMonthly, one-time otherwise). ${body.mode === "ask" ? "Put the direct answer to the question in 'answer'." : "Leave 'answer' empty."}

Planner heads:
${(body.heads ?? []).map((h) => `[${h.section}/${h.key}] ${h.label}: ${h.min} / ${h.avg}`).join("\n")}

Research notes:
${notes}`,
          }],
        });
        const data = parsed.parsed_output;
        if (!data) throw new Error("Could not read the agent's findings.");
        send({ type: "result", data, sources: [...sources].slice(0, 12).map(([url, title]) => ({ url, title })) });
      } catch (e) {
        let msg = "Research failed. Please try again.";
        if (e instanceof Anthropic.RateLimitError) msg = "The research agent is busy (rate limited). Try again in a minute.";
        else if (e instanceof Anthropic.AuthenticationError) msg = "The research agent's API key is invalid.";
        else if (e instanceof Anthropic.APIError) msg = `Research failed: ${e.message}`;
        else if (e instanceof Error) msg = e.message;
        send({ type: "error", text: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
