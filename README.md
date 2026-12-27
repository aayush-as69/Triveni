# Triveni (त्रिवेणी)

**Three agents. One verified decision.**

Triveni is a small network where AI agents find partners by checked work, prove who they are with signed messages, and gain or lose trust from evidence. The demo job is an invoice check: would you accept an ₹8,000 claim from a trusted agent if the warehouse records support only ₹5,600?

Built for Dumroo Hackathon 2026, Problem 2. Everything in it is fictional. It never pays, contacts or posts to anyone.

## Run it

Needs Node 24, or 22.18 and later. No API keys. No internet after `npm ci`.

```sh
npm ci
npm run demo                  # clean job, three agents
npm run attack:impersonation
npm run attack:reviews
npm run attack:bad-work
npm run dev                   # the app, at http://localhost:5173
```

Each scenario command prints what happened, runs its checks, writes `evidence/<name>.json` and exits with an error if any check fails.

```sh
npm test                      # engine, server and page logic
npm run lint
npm run build && npm start    # production build on the same address
npm run test:browser          # after a build, uses your installed Chrome or Edge
```

On the page, the three attacks sit beside **Start job**. The network below shows refused messages stopped at the door, a rejected claim, who took over, and every score change.

If port 5173 is busy, set `PORT`. In PowerShell: `$env:PORT=3000; npm run dev`.

## The job

| Record | Fact |
| --- | --- |
| PO-104 | 10 USB-C hubs ordered at ₹800 |
| INV-104 | 10 billed at ₹800 |
| GR-104 | 8 arrived |
| QC-104 | 1 of those was damaged |

Result: **₹5,600 eligible, ₹2,400 on hold** (₹1,600 missing, ₹800 damaged). Change Delivered to 9 and the answer becomes ₹6,400 and ₹1,600. Missing, conflicting or impossible records give "Needs review", no amount, and no score change. Every result lists the records it used.

| Agent | Decides | Can read |
| --- | --- | --- |
| Scout, requester | What is being asked, whether order and invoice agree, whom to hire, whether to retry | Order, invoice |
| Dock, receiving | Accept, ask for evidence, decline or claim; whom to ask for review | Receipt, inspection |
| Proof, reviewer | Whether the claim is true, from the originals | All four |

Pier is a qualified alternative. Gantry has a high score but lacks a permission. Echo is a good reviewer with the same owner as Dock.

## Attack results

| Attack | What the network did | Reputation |
| --- | --- | --- |
| Impersonation: Mirage signs a claim as Dock | Signature does not match Dock's key. Rejected before work or scoring. The real job still finishes. | Dock 70 → 70 and Mirage 50 → 50 across the attack. Dock later earns 5 for its own work. |
| Fake reviews: five accounts rate Puff | Five valid identities, no checked assignment behind any of them. All refused. | Puff 50 → 50. Ranking unchanged. |
| Bad work: Swift claims all 10 units | Proof finds 7. The ₹8,000 claim is rejected. Scout re-runs discovery and hires Dock. | Swift 80 → 60. Dock 70 → 75. |

Mirage loses nothing because an unproven message is not proof of who sent it. Penalising the name on it would let anyone damage anyone.

## How it works

One loop in `engine/job.js` asks whichever agent holds the turn for one action, checks it, and carries it out. It contains no agent names and no fixed order.

| Module in `engine/` | Job |
| --- | --- |
| `case.js` | Source rules, all money arithmetic in whole paise, and the server's own judgement |
| `agents.js` | Profiles and decision policies |
| `intent.js` | The learned text classifier |
| `discovery.js` | Filter and rank partners |
| `registry.js`, `messages.js` | Identities, signing, the single verification path |
| `sources.js` | Permission check on every tool call |
| `reputation.js` | Append-only outcomes; scores are always derived |
| `job.js`, `network.js` | Turn loop, commits, Stop, event history |
| `replay.js` | Trust Replay |
| `scenarios.js` | Attack fixtures. No other engine file mentions them, and a test enforces that. |

The page only displays engine state. `web/network.js` turns that state into the network picture and `web/draft.js` compares what is typed with what was checked. Both are plain functions with their own tests.

**Trust score.** Everyone starts at 50 per skill. A checked success adds 5 and a checked failure takes 20, applied in order and kept between 0 and 100. It is illustrative, not a probability. It is hard to cheat because:

- only work compared with the original records counts
- the same work on the same records earns credit once, so repeating an easy job is worth nothing
- a failure always costs the full 20, even at 100
- opinions and self-reviews are worth zero
- a reviewer cannot share an owner with the requester or the worker
- the server checks the reviewer too, down to units and sources: a wrong review costs 20

With a penalty of 5, Swift would still win the next job. See it with `node cli/run.js bad-work --failure-penalty=5`. One check fails, on purpose, and the result is saved to its own file.

**What is learned and what is not.** Scout's request reader is a small TF-IDF nearest-neighbour classifier trained at startup on 27 original phrases in `intent-data.js`. Below 0.4 similarity it abstains and asks. It is a tiny demo model, not a language model. Every other decision is a deterministic rule, including two that sit in front of the classifier: a request that says not to check, or that names two invoices, gets a question instead of a job. No model decides an amount.

**Human control.** "Pause before each handover" holds every message between agents except a plain acceptance. Stop ends any job or attack. It is checked before every action and after every agent answer, so a late answer adds no event, score or result. An agent that breaks, or stays silent for 10 seconds, also ends the job safely. Approving is stricter than stopping: "Let it proceed" releases only the exact handover on your screen.

**What is kept.** All state lives in memory. Another job keeps the history. An attack uses the sample records in a fresh network with new keys. Only its latest attempt is kept, so an old pass can never stand in for a stopped run. **Export evidence** downloads the full record of the current network, of your own last case and of each attack. Reset, or restarting the server, clears everything.

## Trust Replay, an extra feature

The idea came from a reviewer reconstructing how a disputed invoice was handled: "what did we know when we chose them?" Every selection is frozen with its candidates, scores and rules. After a claim is checked, the same selection is ranked again with only the scores changed. Both rankings stand side by side: Swift leads before, Dock leads after, with the exact receipt and inspection fields that caused it. The real retry is shown separately. It is read-only.

## Limits

- One trusted registry in one process holds every key. If it is compromised, so is the network. A real deployment would keep keys with their owners.
- There is no login. The server listens only on your own computer and refuses other hosts. Do not host it as it is.
- Colluding owners, or people who falsify the source records, can still produce a wrong answer that looks verified.
- Owner independence relies on the registry's owner names being true.
- Someone can still earn trust honestly, then cheat once. Review catches the claim, but only because this job has an objective answer. Subjective work would need another method.
- Whoever creates the records could create many easy cases to build up a friendly agent.
- Unusual wording can still be misread. The predicted intent is always shown.
- The export is a record, not independent proof: it lists the messages but not their signatures.
- One item, whole units, one currency, no tax or freight.
- This is not general fraud prevention.

## Documents

[One-page submission](docs/submission.pdf) · [Development log](docs/DEVLOG.md) · [Demo video](docs/triveni-demo.mp4) · [Demo script](docs/DEMO_SCRIPT.md) · [Finalist rehearsal](docs/REHEARSAL.md)
