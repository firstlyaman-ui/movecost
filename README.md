# MoveCost

Plan the cost of moving to an Indian city and starting a business there.

Enter a destination city, a business type and your liquid cash. MoveCost estimates:

- one-time relocation costs and monthly living costs (rent, groceries, utilities, EMIs and more), as minimum and average figures;
- business setup and monthly running costs, and the sales needed to break even;
- the emergency fund and working capital to set aside, with a verdict and readiness score;
- a 24-month cash-flow projection, how long your cash lasts, and risk warnings;
- the businesses that suit the city, the top 20 earning businesses and services there, and how the city compares with 32 others.

Every cost line can be edited, removed or added to. Changes are saved in the browser and included in shared links. Plans can be saved side by side, exported to CSV or printed.

Live site: https://movecost-sigma.vercel.app

## Research agent

The research agent checks the plan's figures against current web sources and proposes changes, which apply only when you click **Apply**. It can also answer free-form questions.

It chooses its AI engine automatically:

| Setting | Engine | Needs |
| --- | --- | --- |
| Default | Perplexity Sonar through Vercel AI Gateway | Nothing on Vercel: the deployment signs in with its own OIDC token. AI Gateway's free credit requires a card on the Vercel team. |
| `ANTHROPIC_API_KEY` set | Claude with web search | An Anthropic API key (billed to that account). |

Optional paid research requires explicit owner configuration of both RESEARCH_ENABLED=true and RESEARCH_ACCESS_CODE in every environment. The local calculator does not require either. The in-memory per-instance limit is 10 attempts per connection per hour, not a deployment-wide spending cap.

The agent only works on Vercel deployments (or locally with `vercel env pull`). GET /api/research returns 405 in all environments and never calls a provider.

## Project layout

```
app/
  page.tsx, layout.tsx      page shell
  globals.css               all styles (light and dark)
  api/research/route.ts     research agent endpoint (streams NDJSON)
components/
  Planner.tsx               inputs, results and page state
  EditableSection.tsx       cost table with edit / add / remove
  CashflowChart.tsx         24-month projection chart
  TopEarners.tsx            top 20 earning businesses and services
  ResearchAgent.tsx         research agent panel
lib/
  data.ts                   city and business cost data
  calc.ts                   cost model, verdict, projection, CSV
  earners.ts                earning estimates and ranking per city
  format.ts                 rupee formatting
```

All cost figures are 2026 planning estimates, not live data. Edit `lib/data.ts` and `lib/earners.ts` to update them.

## Development

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build
```

Pushing to `main` deploys to production on Vercel; other branches get preview deployments.

Optional AI research is disabled by default in every environment. An owner may explicitly set RESEARCH_ENABLED=true and a strong RESEARCH_ACCESS_CODE only after configuring an authorized provider, cost controls and privacy terms. Per-instance throttling is not a global spending cap. GET never invokes a provider. The planner itself runs without AI.
