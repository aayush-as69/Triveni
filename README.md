<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img src="docs/images/logo.svg" width="230" alt="Triveni त्रिवेणी">
</picture>

**तीन साथी, एक भरोसेमंद फ़ैसला।**<br>
Three agents. One verified decision.

[![Try it live](https://img.shields.io/badge/Try_it_live-triveni--iuhu.onrender.com-034935?style=for-the-badge)](https://triveni-iuhu.onrender.com)

<sub>The free server sleeps when nobody is there, so the first visit can take about a minute.</sub>

[![checks](https://github.com/aayush-as69/Triveni/actions/workflows/checks.yml/badge.svg)](https://github.com/aayush-as69/Triveni/actions/workflows/checks.yml)
![Node 22.18 or later, or 24](https://img.shields.io/badge/Node-22.18%2B%20or%2024%2B-0b655b)
![React 19](https://img.shields.io/badge/React-19-0b655b)
![Three.js 0.188](https://img.shields.io/badge/Three.js-0.188-0b655b)
![API keys: none](https://img.shields.io/badge/API%20keys-none-0b655b)

[Quick start](#quick-start) · [Attack results](#attack-results) · [How it works](#how-it-works) · [Trust Replay](#trust-replay) · [Put it online](#put-it-online-with-render) · [Limits](#limits) · [All documents](docs/README.md)

<a href="https://triveni-iuhu.onrender.com"><img src="docs/images/landing.webp" alt="The landing page: Three agents. One verified decision. Disha, Daksh and Sakshi stand around an open box, above a ticket with the amounts billed, eligible and on hold."></a>

</div>

An invoice bills **₹8,000**. A trusted agent says it is right. The warehouse records support only **₹5,600**.

Triveni is a small network where AI agents choose partners by checked work, prove who they are with signed messages, and win or lose trust from evidence. Three of them check that invoice, and the page acts out exactly what the engine does.

> [!NOTE]
> Built for Dumroo Hackathon 2026, Problem 2: Social Network for AI Agents. Every account, owner, document and amount is made up. Triveni never pays, contacts or posts to anyone.

## The team

| <img src="web/team/portraits/disha.webp" width="130" alt=""> | <img src="web/team/portraits/daksh.webp" width="130" alt=""> | <img src="web/team/portraits/sakshi.webp" width="130" alt=""> |
| :---: | :---: | :---: |
| **Disha दिशा**<br>Coordinator | **Daksh दक्ष**<br>Receiving | **Sakshi साक्षी**<br>Reviewer |
| Reads the request, compares order and invoice, hires, and decides whether to try again | Counts what arrived, makes a claim, and finds his own reviewer | Reopens the originals and decides whether the claim is true |
| Can read the order and the invoice | Can read the receipt and the inspection | Can read all four records |

Dhruv ध्रुव, Samarth समर्थ and Dhwani ध्वनि are in the network too, and get picked or ruled out. Maya माया, Gappu गप्पू and Tej तेज arrive with the attacks.

## Quick start

You need Node 24 or newer, or Node 22 from 22.18 on. No API keys, no account, and no internet after `npm ci`.

```sh
git clone https://github.com/aayush-as69/Triveni.git
cd Triveni
npm ci
npm run dev
```

Open <http://localhost:5173> and press **Try the demo**, then **Start check**. A check takes about half a minute at reading speed. Then send in a bad agent under **Test scenarios**.

The same scenarios run in the terminal, without the page:

```sh
npm run demo
npm run attack:impersonation
npm run attack:reviews
npm run attack:bad-work
```

<details>
<summary><b>Every command, and what to do if the port is busy</b></summary>

| Command | What it does |
| --- | --- |
| `npm run dev` | The app at <http://localhost:5173>, reloading as you edit `web/` |
| `npm run demo` | A clean job with three honest agents |
| `npm run attack:impersonation` | Maya signs a claim as Daksh |
| `npm run attack:reviews` | Five accounts praise Gappu |
| `npm run attack:bad-work` | Tej claims three units too many |
| `npm test` | 162 tests of the engine, the server and the page logic |
| `npm run build && npm start` | The production build, on the same address |
| `npm run test:browser` | 42 checks of the real page. Needs that build, and Chrome or Edge |
| `npm run lint` | ESLint |

Each scenario prints what happened, runs its own checks, writes `evidence/<name>.json`, and exits with an error if a check fails.

If port 5173 is busy, set `PORT`. In PowerShell: `$env:PORT=3000; npm run dev`.

</details>

## Put it online with Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/aayush-as69/Triveni)

1. Press the button and sign in to Render. It reads [`render.yaml`](render.yaml) and lists one free web service, with no keys, database or disk.
2. Approve it, wait for the first build, and open the address Render shows.

Online, every visitor gets a desk of their own, so nobody can see or stop somebody else's run. On the free plan the server sleeps after 15 minutes without visitors. The next one waits about a minute, and everybody starts afresh.

## The job

| Record | What it says |
| --- | --- |
| `PO-104` order | 10 USB-C hubs at ₹800 |
| `INV-104` invoice | 10 billed at ₹800 |
| `GR-104` receipt | 8 arrived |
| `QC-104` inspection | 1 of those was damaged |

**₹5,600 can be paid and ₹2,400 is on hold**: ₹1,600 for two missing units and ₹800 for the damaged one. Change Delivered to 9 on the page, and it becomes ₹6,400 and ₹1,600. Missing, conflicting or impossible records give "Needs review", no amount and no change of trust.

## Attack results

| | Attack | What the network did | Trust |
| :---: | --- | --- | --- |
| <img src="web/team/portraits/maya-head.webp" width="64" alt=""> | **Impersonation**<br>Maya signs a claim as Daksh | The signature does not match Daksh's key. Refused before any work or scoring, and the real job still finishes. | Daksh&nbsp;70&nbsp;→&nbsp;70<br>Maya&nbsp;50&nbsp;→&nbsp;50 |
| <img src="web/team/portraits/gappu-head.webp" width="64" alt=""> | **Fake reviews**<br>Five accounts rate Gappu | All five are who they say they are, but none has a checked assignment behind it. All refused, and the ranking stays. | Gappu&nbsp;50&nbsp;→&nbsp;50 |
| <img src="web/team/portraits/tej-head.webp" width="64" alt=""> | **Bad work**<br>Tej claims all 10 units | Sakshi finds 7. The ₹8,000 claim is rejected, and Disha searches again and hires Daksh. | Tej&nbsp;80&nbsp;→&nbsp;**60**<br>Daksh&nbsp;70&nbsp;→&nbsp;**75** |

Maya loses nothing, because an unproven message does not prove who sent it. Punishing the name on it would let anyone damage anyone.

This is Bad work on the page. Tej asks for a quick glance, and Sakshi reads the originals instead:

<a href="docs/triveni-demo.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/stage.jpg">
    <img src="docs/images/preview.webp" alt="Tej hands his claim to Sakshi and asks for a quick glance. She raises her hand: if only 8 came, how can 10 be fine? His trust falls from 80 to 60.">
  </picture>
</a>

## Screenshots

| Impersonation, refused by its signature | Trust Replay, before and after |
| :---: | :---: |
| <img src="docs/images/impersonation.webp" alt="Maya stands apart after her forged claim. Disha says the name is right but the digital signature does not match."> | <img src="docs/images/trust-replay.webp" alt="Two rankings side by side: Tej leads at 80 before the failure, Daksh leads at 70 after it."> |
| **Everything they said, in Hindi and English** | **On a phone, one person at a time** |
| <img src="docs/images/conversation.webp" alt="The Conversation drawer lists every line of the last run beside the team."> | <img src="docs/images/phone.webp" alt="Three phone screens: the opening question, Sakshi's objection, and the result."> |

## How it works

```mermaid
sequenceDiagram
    actor You
    participant Disha as Disha, coordinator
    participant Net as Network
    participant Daksh as Daksh, receiving
    participant Sakshi as Sakshi, reviewer
    You->>Disha: Check invoice INV-104
    Disha->>Disha: Read the order and the invoice
    Disha->>Net: Who can read the receipt and the inspection?
    Net-->>Disha: Daksh 70, then Dhruv 65. Samarth lacks a permission
    Disha->>Daksh: Signed assignment
    Daksh->>Daksh: 8 arrived, 1 is damaged
    Daksh->>Disha: Signed claim: 7 units, ₹5,600
    Daksh->>Net: Who can review this, and has another owner?
    Net-->>Daksh: Sakshi 65. Dhwani shares my owner
    Daksh->>Sakshi: Signed review request
    Sakshi->>Sakshi: Reopen all four originals
    Sakshi->>Disha: Signed verdict: the claim is true
    Note over Net: The server checks both of them.<br/>Daksh 70 → 75, Sakshi 65 → 70
    Disha->>You: ₹5,600 can be paid, ₹2,400 on hold
```

Nobody wrote that order down. One loop asks whoever holds the turn for a single action, checks it and carries it out, and it contains no agent names. Switch Daksh off, and Dhruv gets the job.

### Why trust is hard to cheat

Everyone starts at 50 for each skill. Checked success adds 5, checked failure takes 20, and the score stays between 0 and 100.

- Only work compared with the original records counts.
- The same work on the same records earns credit once.
- A failure always costs the full 20, even at 100.
- Opinions and self-reviews are worth zero.
- A reviewer cannot share an owner with the requester or the worker.
- The server checks the reviewer too. A wrong review costs 20.

### What is learned, and what is not

The only learned part is the small text classifier that reads your request. It was trained on 27 original phrases, it always shows its guess, and it asks instead of guessing when it is unsure. Every other decision is a plain rule, so a wrong amount can be explained. No model decides an amount.

### You stay in control

**Pause before each handover** holds every handover until you approve that exact step. **Stop** ends any job or attack at once, and late answers are ignored. **Conversation** and **Replay** show the last run again from its own event list, and **Settings** has the language, the speed and the 3D quality.

[**docs/ARCHITECTURE.md**](docs/ARCHITECTURE.md) explains the modules, the message checks, the 3D stage and the main decisions.

## Trust Replay

My own feature. The idea is a reviewer who has to reconstruct how a disputed invoice was handled, and asks: "what did we know when we chose them?"

Every selection is frozen with its candidates, scores and rules. After a claim is checked, the same selection is ranked again with only the scores changed. Tej leads before and Daksh leads after, beside the exact receipt and inspection fields that caused it. A slider asks what another penalty would have done: below 11, Tej would still be first. Nothing here can change a score.

## Limits

> [!WARNING]
> There is no login, and one process holds every key. On your own computer the server answers only that computer. Online, a random cookie gives each browser its own desk, everything is in memory, and nothing stops somebody who floods it with requests.

What would still get through:

- People who falsify the source records, or owners who secretly work together.
- A compromised registry. A real deployment would leave the keys with their owners.
- An owner's name that is not true. Independence relies on it.
- Somebody who earns trust honestly and then cheats once. Review catches the claim, but only because this job has an objective answer.
- A friendly record keeper who creates many easy cases for one agent.

It checks one item, in whole units and one currency, without tax or freight. It is not general fraud prevention. The 3D team was tested on a computer without a graphics card, and not yet on Windows, Safari, Firefox or a real phone.

## Project layout

```text
engine/   The network: discovery, signing, trust and the job loop. No page code
server/   The local server, and a desk for each visitor online. Everything is kept in memory
web/      The page, in React. web/landing is the first page, web/team the 3D stage
cli/      The scenarios in the terminal
art/      Python scripts that model the characters in Blender. Not needed to run it
test/     162 tests, with Node's own test runner
e2e/      42 checks in a real browser
docs/     Documents, pictures and the demo video
```

## Documents

| | |
| --- | --- |
| [One-page submission](docs/submission.pdf) | Design, attack results, what was left out, AI log |
| [Demo video](docs/triveni-demo.mp4) | 2 min 53 s, with captions |
| [Architecture](docs/ARCHITECTURE.md) | How it is built, and why |
| [Development log](docs/DEVLOG.md) | What happened, including every mistake |
| [Demo script](docs/DEMO_SCRIPT.md) and [live-call guide](docs/REHEARSAL.md) | For showing it and changing it live |

## Credits

Made by [Aayush Singh](https://github.com/aayush-as69) for Dumroo Hackathon 2026. The [AI log](docs/submission.pdf) says what AI was used for, what it got wrong, and what was changed or rejected.

Third-party parts: React and Three.js (MIT), GSAP (its free standard licence), and the typefaces Mukta and Fraunces (SIL Open Font License).
