# Triveni (त्रिवेणी)

**तीन साथी, एक भरोसेमंद फ़ैसला।** Three agents. One verified decision.

Triveni is a small network where AI agents find partners by checked work, prove who they are with signed messages, and gain or lose trust from evidence. The demo job is an invoice check: would you accept an ₹8,000 claim from a trusted agent if the warehouse records support only ₹5,600?

Built for Dumroo Hackathon 2026, Problem 2. Everything in it is fictional. It never pays, contacts or posts to anyone.

![Sakshi asks Tej how ten units can be fine when only eight came](docs/stage.jpg)

## Run it

Needs Node 24 or newer, or Node 22 from 22.18 on. No API keys. No internet after `npm ci`.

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
npm run test:browser          # needs that build, and Chrome or Edge installed
```

On the page, Disha asks whether to check the bill. **Start check** runs an honest job. **Test scenarios** sends in a bad agent. The team acts out what the engine does: who hires whom, who hands over the invoice, whose claim is refused and who takes over. **Trust replay** and **Evidence** have their own tabs.

They talk like colleagues in a small office, each in a voice of their own. In the corner of the stage, **Conversation** lists everything that was said, **Replay** plays the last run again, and **Settings** has the language (Hindi, English or both), the speed (Slow, Normal, Fast) and the 3D quality (Auto, Low, Balanced, High).

Write requests in English. The small classifier knows no other language, and asks again when it does not understand. After a test, **Run the next job** shows whom the network trusts now.

If port 5173 is busy, set `PORT`. In PowerShell: `$env:PORT=3000; npm run dev`.

## Put it online with Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/aayush-as69/Triveni)

1. Press the button and sign in to Render. It reads `render.yaml` and lists one free web service, with no keys, database or disk.
2. Approve it, wait for the first build, and open the address Render shows, such as `https://triveni.onrender.com`.

Online, every visitor gets a desk of their own (`server/visitors.js`). On the free plan the server sleeps after 15 minutes without visitors. The next one waits about a minute, and everybody starts afresh.

## The job

| Record | Fact |
| --- | --- |
| PO-104 | 10 USB-C hubs ordered at ₹800 |
| INV-104 | 10 billed at ₹800 |
| GR-104 | 8 arrived |
| QC-104 | 1 of those was damaged |

Result: **₹5,600 eligible, ₹2,400 on hold** (₹1,600 missing, ₹800 damaged). Change Delivered to 9 and the answer becomes ₹6,400 and ₹1,600. Missing, conflicting or impossible records give "Needs review", no amount, and no score change. Every result lists the records the agents really opened, and names those they did not.

| Agent | Decides | Can read |
| --- | --- | --- |
| Disha दिशा, coordinator | What is being asked, whether order and invoice agree, whom to hire, whether to retry | Order, invoice |
| Daksh दक्ष, receiving | Accept, ask for evidence, decline or claim; whom to ask for review | Receipt, inspection |
| Sakshi साक्षी, reviewer | Whether the claim is true, from the originals | All four |

Dhruv ध्रुव is a qualified alternative. Samarth समर्थ has a high score but lacks a permission. Dhwani ध्वनि is a good reviewer with the same owner as Daksh. Tej तेज, Maya माया and Gappu गप्पू arrive with the test scenarios.

## Attack results

| Attack | What the network did | Reputation |
| --- | --- | --- |
| Impersonation: Maya signs a claim as Daksh | Signature does not match Daksh's key. Rejected before work or scoring. The real job still finishes. | Daksh 70 → 70 and Maya 50 → 50 across the attack. Daksh later earns 5 for his own work. |
| Fake reviews: five accounts rate Gappu | Five valid identities, no checked assignment behind any of them. All refused. | Gappu 50 → 50. Ranking unchanged. |
| Bad work: Tej claims all 10 units | Sakshi finds 7. The ₹8,000 claim is rejected. Disha re-runs discovery and hires Daksh. | Tej 80 → 60. Daksh 70 → 75. |

Maya loses nothing because an unproven message is not proof of who sent it. Penalising the name on it would let anyone damage anyone.

## How it works

One loop in `engine/job.js` asks whichever agent holds the turn for one action, checks it, and carries it out. It contains no agent names and no fixed order.

| Module in `engine/` | Job |
| --- | --- |
| `case.js` | Source rules, all money arithmetic in whole paise, and the server's own judgement |
| `agents.js` | Profiles and decision policies |
| `intent.js` | The learned text classifier |
| `refusal.js` | The rule that hears "do not check" and "not yet" |
| `discovery.js` | Filter and rank partners |
| `registry.js`, `messages.js` | Identities, signing, the single verification path |
| `sources.js` | Permission check on every tool call |
| `reputation.js` | Append-only outcomes; scores are always derived |
| `job.js`, `network.js` | Turn loop, commits, Stop, event history |
| `replay.js` | Trust Replay |
| `scenarios.js` | Attack fixtures. No other engine file mentions them, and a test enforces that. |

The page only displays engine state. What happens on stage is a plain function of that state, so a reload, a second tab or a replay shows the same scene, and nobody can appear to do something the engine did not do.

The engine knows nothing about dialogue. Before each step it asks how long people need, and `server/desk.js` answers with the reading time of the lines that belong to the latest event. So the run waits for the reader, and Stop and approvals still act on the real job. Skip ahead drops the waiting, never a check.

| Module in `web/` | Job |
| --- | --- |
| `team/scene.js` | Turns engine state into a scene: who is on stage, in what mood, who holds the invoice, who speaks |
| `team/lines.js` | Everybody's voice. Numbers come only from the records or the claim, and a test checks that |
| `team/timing.js` | How long a line stays: 1.5 to 2 seconds for a quick reply, 2 to 3 for an ordinary line, 3 to 4 for a finding |
| `team/rewind.js`, `usePlayback.js` | The desk as it was at an earlier event, worked out from the record. Replay and Conversation use it |
| `team/theatre.js`, `team/actor.js` | Walking, handing over, looking and blinking, with Three.js and GSAP |
| `team/quality.js` | The three quality levels, and the rule by which Auto moves between them |
| `team/Stage.jsx`, `team/places.js`, `team/labels.js` | Loads the 3D part. Names, scores and speech are ordinary text on top of it. The 3D team and the still pictures share one layout |
| `network.js`, `draft.js` | Who was chosen or passed over and why; whether the typed case still matches the checked one |

| 3D quality | Low | Balanced | High |
| --- | --- | --- | --- |
| Pictures a second | 24 | 30 | 60 |
| Pixels per CSS pixel, at most | 1 | 1.25 | 2 |
| Shadows | Under the feet only | 1024 × 512 | 2048 × 1024 |
| Materials | Plain | Woven cloth | Woven cloth with soft light |
| People in the background | Still pictures | Every second picture | Every picture |

Auto starts at Balanced, or at Low on a computer that looks weak. It moves up only while nobody is talking, once most of the last 40 pictures were quick, and gives a level up after about a second of slow ones. While nobody moves or speaks, 20 pictures a second are enough. Settings shows the level and the measured rate. Disha, Daksh and Sakshi load first. Everybody else is a still picture until needed, and so is the whole team without WebGL 2. As a last resort the team stops moving, as it does for anyone whose system asks for less motion.

The characters were modelled and rigged in Blender by the Python scripts in `art/`, and saved as GLB files in `web/team/models`. Running Triveni needs neither Python nor Blender. To remake them, with Python 3.13, Node and internet access:

```sh
pip install -r art/requirements.txt
python art/build.py           # the characters, their movements and props
python art/fabric.py          # the knit and weave textures
node art/portraits.mjs        # the still pictures, needs Chrome
```

**Trust score.** Everyone starts at 50 per skill. A checked success adds 5 and a checked failure takes 20, applied in order and kept between 0 and 100. It is illustrative, not a probability. It is hard to cheat because:

- only work compared with the original records counts
- the same work on the same records earns credit once, so repeating an easy job is worth nothing
- a failure always costs the full 20, even at 100
- opinions and self-reviews are worth zero
- a reviewer cannot share an owner with the requester or the worker
- the server checks the reviewer too, down to units and sources: a wrong review costs 20

With a penalty of 5, Tej would still win the next job. See it with `node cli/run.js bad-work --failure-penalty=5`. One check fails, on purpose, and the result is saved to its own file.

**What is learned and what is not.** Disha's request reader is a small TF-IDF nearest-neighbour classifier trained at startup on 27 original phrases in `intent-data.js`. Below 0.4 similarity it abstains and asks. It is a tiny demo model, not a language model. Every other decision is a deterministic rule, including two that overrule the classifier: a request that says not to check, or not yet, and one that names two invoices get a question instead of a job, before any record is opened. No model decides an amount.

**Human control.** "Pause before each handover" holds every message between agents except a plain acceptance. Stop ends any job or attack. It is checked before every action and after every agent answer, so a late answer adds no event, score or result. An agent that breaks, or stays silent for 10 seconds, also ends the job safely. Approving is stricter than stopping: the button names the step ("Hand off to Daksh") and releases only that one.

**What is kept.** All state lives in memory. Your own checks share one network, so trust and history carry over from each to the next. Every attack runs the sample records in a fresh network with new keys, so it can never change your agents, scores, settings or history. Only its latest attempt is kept, so an old pass can never stand in for a stopped run. **Export evidence** downloads your network and that of each attack. Reset, or restarting the server, clears everything, in every open tab. What you type, and the penalty slider, belong to one tab only.

## Trust Replay, an extra feature

The idea came from a reviewer reconstructing how a disputed invoice was handled: "what did we know when we chose them?" Every selection is frozen with its candidates, scores and rules. After a claim is checked, the same selection is ranked again with only the scores changed. Both rankings stand side by side: Tej leads before, Daksh leads after, with the exact receipt and inspection fields that caused it. A slider asks what another penalty would have done. The real retry is shown separately. Nothing here can change a score.

## Limits

- One trusted registry in one process holds every key. If it is compromised, so is the network. A real deployment would keep keys with their owners.
- There is no login. On your own computer the server answers only that computer. Online, a random cookie gives each browser its own desk, so nobody can see or stop somebody else's run. Everything is in memory, so a restart, a new version or the free plan's sleep clears it, and nothing stops somebody who floods it with requests.
- Colluding owners, or people who falsify the source records, can still produce a wrong answer that looks verified.
- Owner independence relies on the registry's owner names being true.
- Someone can still earn trust honestly, then cheat once. Review catches the claim, but only because this job has an objective answer. Subjective work would need another method.
- Whoever creates the records could create many easy cases to build up a friendly agent.
- Unusual wording can still be misread. The predicted intent is always shown.
- The export is a record, not independent proof: it lists the messages but not their signatures.
- One item, whole units, one currency, no tax or freight.
- This is not general fraud prevention.
- The 3D team was tested on a computer without a graphics card, so drawn by software. Colours and speed on yours may differ a little.

## Documents

[One-page submission](docs/submission.pdf) · [Development log](docs/DEVLOG.md) · [Demo video](docs/triveni-demo.mp4) · [Demo script](docs/DEMO_SCRIPT.md) · [Finalist rehearsal](docs/REHEARSAL.md)

Third-party parts: React and Three.js (MIT), GSAP (its free standard licence), Mukta typeface (SIL Open Font License). The characters, fabrics and pictures were made for this project.
