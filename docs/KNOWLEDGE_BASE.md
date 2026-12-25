# Krikbuzz Live — Grounded AI Knowledge Base

"Ask the Match" answers strictly from live match records in the database and verified platform rules (`server/src/integrations/ai.ts` → `buildMatchFactsD1`; intent routing in `deterministicGroundedAnswer`), never inventing stats or guessing unknown facts.

---

## 1. What the AI Can Answer (Verified Sources)

| Category | Example Questions | Grounded Data Source |
|---|---|---|
| **Live Score & Status** | *"What is the current score?"*, *"What is the run rate?"*, *"Match summary?"* | `balls` table (`runs`, `extras`, `wickets`, legal-ball `overs`, `CRR`) |
| **Teams & Matchup** | *"Who is playing?"*, *"Who is batting right now?"* | `matches` (`team_a`, `team_b`, `current_innings`) + latest `balls` |
| **Top Batters & Strike Rate** | *"Who is the top scorer?"*, *"Who has the best strike rate?"* | Both innings, via the same `buildPlayerCards` used by the scorecard |
| **A named player** | *"How many runs has Kohli scored?"* | Matched against known lineups; unknown names get "no recorded data" |
| **Partnership** | *"How has the current partnership performed?"* | Runs/balls since the last wicket |
| **Top Bowlers** | *"Who is the best bowler?"*, *"Most wickets?"* | Aggregated `SUM(is_wicket)` and `runs + extras` per bowler |
| **2nd-Innings Chase** | *"What is the target?"*, *"How many runs needed to win?"*, *"Required run rate?"* | `matches.target`, `runsNeeded`, `ballsRemaining`, `RRR` |
| **1st-Innings Recap** | *"What happened in the 1st innings?"* | Computed 1st-innings scorecard from `balls` |
| **Boundaries, Extras & Last Ball** | *"How many sixes?"*, *"How many extras?"*, *"What happened on the last ball?"* | `balls` aggregate counts + `ORDER BY seq DESC LIMIT 1` |
| **Platform & Prediction Rules** | *"How does prediction scoring work?"*, *"What are the buckets?"* | `0-5`, `6-10`, `11+`; `10 pts` exact, `3 pts` adjacent; `5 msg / 10s` chat limit |

---

## 2. What the AI Strictly Refuses (Anti-Hallucination Guardrail)
- **Weather / Pitch / Stadium:** *"What is the weather forecast?"*, *"Where is the match being played?"*
- **Future Predictions / Opinions:** *"Who will win the match?"*, *"Will Kohli score a century?"* (any question containing will/would/odds/chances etc.)
- **External / Unrecorded Players:** Any player or stat not present in the `balls` table.

When asked any of these, the AI refuses cleanly and the UI displays **`Refused — not in recorded match data`**.


When an LLM key is configured it only rephrases answerable questions; any answer containing a number that is not in the knowledge base is discarded in favour of the deterministic answer.
