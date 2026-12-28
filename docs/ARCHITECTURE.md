# Architecture

How Triveni is built, and why. For what it does and how to run it, start with the [README](../README.md).

- [The parts](#the-parts)
- [One job](#one-job)
- [How a message is checked](#how-a-message-is-checked)
- [Choosing a partner](#choosing-a-partner)
- [Trust](#trust)
- [Networks and memory](#networks-and-memory)
- [The local server](#the-local-server)
- [The page and the team](#the-page-and-the-team)
- [3D quality](#3d-quality)
- [Main decisions](#main-decisions)
- [Making the characters again](#making-the-characters-again)

## The parts

```mermaid
flowchart LR
    subgraph Browser
        Page["React page<br/>web/"]
        Stage["3D stage<br/>web/team/"]
    end
    subgraph Server["Local server, server/"]
        App["app.js<br/>who may ask, and how"]
        Desk["desk.js<br/>your network, and one for each test"]
    end
    subgraph Engine["Engine, engine/"]
        Job["job.js<br/>the turn loop"]
        Agents["agents.js<br/>what each agent decides"]
        Check["messages.js, registry.js<br/>keys and signatures"]
        Find["discovery.js<br/>filter and rank"]
        Trust["reputation.js<br/>checked outcomes only"]
        Case["case.js, sources.js<br/>records, money, permissions"]
    end
    CLI["Terminal<br/>cli/run.js"]
    Page -->|buttons and polling| App --> Desk --> Job
    CLI --> Job
    Page --> Stage
    Job <--> Agents
    Job --> Check
    Job --> Find --> Trust
    Job --> Case
    Job --> Trust
```

The engine knows nothing about the page, the server or the dialogue. The page only shows engine state and has no rules of its own. The attacks are inputs, not special cases: only `scenarios.js` mentions them, and a test enforces that.

| Module in `engine/` | Job |
| --- | --- |
| `case.js` | Source rules, all money arithmetic in whole paise, and the server's own judgement |
| `agents.js` | Profiles and decision policies |
| `intent.js`, `intent-data.js` | The learned text classifier and its 27 phrases |
| `refusal.js` | The rule that hears "do not check" and "not yet" |
| `discovery.js` | Filter and rank partners |
| `registry.js`, `messages.js` | Identities, signing, and the single path that checks a message |
| `sources.js` | Permission check on every record that is opened |
| `reputation.js` | Append-only outcomes. Scores are always worked out from them |
| `job.js`, `network.js` | Turn loop, commits, Stop and the event history |
| `replay.js` | Trust Replay |
| `scenarios.js` | The attacks |

## One job

One loop asks whichever agent holds the turn for one action, checks it, and carries it out. An action is one of four: use a tool, ask the network for a partner, send a message, or finish. Whoever receives a message gets the next turn. The loop contains no agent names and no fixed order.

```mermaid
stateDiagram-v2
    [*] --> running
    running --> paused: a handover waits for you
    paused --> running: you approve that step
    running --> completed: the claim is verified
    running --> needs_review: bad records, no reviewer, a wrong review or a broken agent
    running --> needs_context: the request is unclear
    running --> answered: only the records were asked for
    running --> stopped: Stop
    paused --> stopped: Stop
    completed --> [*]
    needs_review --> [*]
    needs_context --> [*]
    answered --> [*]
    stopped --> [*]
```

- An agent sees only what it was told or has read itself.
- A job allows one replacement worker, and at most 60 actions.
- An agent that breaks, or stays silent for 10 seconds, ends the job safely with "Needs review".
- Stop is checked before every action and after every answer, so a late answer adds no event, score or result.
- Only a claim that somebody independent verified can end in an amount.

**Pausing.** The engine has no timing of its own. Before each step it asks how long people need, and `server/desk.js` answers with the reading time of the lines that belong to the latest event. So the real job waits for the reader, and Stop and approvals act on it, not on a film of it. Skip ahead drops the waiting, never a check.

## How a message is checked

Every message, honest or hostile, goes through `verifyMessage` in `engine/messages.js`. The checks run in this order, and the first that fails refuses it:

| | Check | Refused, for example |
| :---: | --- | --- |
| 1 | The sender is in the registry | A stranger |
| 2 | The Ed25519 signature matches the sender's registered key | Maya signing as Daksh |
| 3 | The message was not used before | A copy sent twice |
| 4 | It points to an open assignment of the current job | A rating with no work behind it |
| 5 | It is a kind of message that counts | An opinion |
| 6 | That kind is allowed on this assignment | A worker sending a verdict |
| 7 | Sender and recipient belong to this step | Somebody else's handover |
| 8 | It belongs to the current step | An answer that comes too late |
| 9 | No claim was made yet for this assignment | A second, different claim |
| 10 | It is complete | A verdict without an amount |

A signature covers the whole message in one canonical form, so nothing in it can be changed afterwards.

## Choosing a partner

`rankCandidates` in `engine/discovery.js` is a pure function: candidates and a question in, a ranking out. That is also what lets Trust Replay ask the same question again.

1. **Rule out** whoever lacks the skill or a permission, is switched off, is already in the job, shares an owner with somebody who must stay independent, or has already failed this job.
2. **Rank** the rest by trust in that skill, then by the number of checked successes.

The job sets the independence rule, not the agent, and checks it again at the moment of the assignment.

## Trust

Everyone starts at 50 for each skill. A checked success adds 5, a checked failure takes 20, and each is applied in order and kept between 0 and 100. The score is illustrative, not a probability.

```mermaid
flowchart LR
    Claim["Worker's claim"] --> Truth{"Matches the<br/>original records?"}
    Verdict["Reviewer's verdict"] --> Truth2{"Matches the<br/>original records?"}
    Truth -->|yes| Same{"Same work<br/>credited before?"}
    Truth -->|no| Minus["−20"]
    Truth2 -->|yes| Same
    Truth2 -->|no| Minus2["−20, and the job<br/>needs review"]
    Same -->|no| Plus["+5"]
    Same -->|yes| Zero["No change"]
```

The worker subtracts damaged from delivered. The reviewer subtracts everything held from what was billed. The server does its own calculation and compares both with it. If the records themselves are missing or impossible, nobody's score moves, because that is nobody's fault.

**Why a failure costs 20.** With a penalty of 5, Tej would still win the next job. See it with `node cli/run.js bad-work --failure-penalty=5`. One check fails, on purpose, and the result goes to a file of its own.

## Networks and memory

All state lives in memory. Restarting the server clears it.

- **Your own checks** share one network, so trust and history carry over from each to the next.
- **Every attack** runs the sample records in a fresh network with new keys. It can never change your agents, scores, settings or history. Only its latest attempt is kept, so an old pass can never stand in for a stopped run.
- **Run the next job** continues inside the test on screen, to show whom that network trusts now.
- **Export evidence** downloads your network and that of each attack. It lists the messages but not their signatures, so it is a record and not independent proof.
- **Reset** clears everything, in every open tab. What you type, and the penalty slider, belong to one tab only.

## The local server

`server/app.js` listens on `127.0.0.1` only. It answers the page on this computer and refuses other hosts, other origins, bodies over 10 KB and anything that is not JSON. No other site can put the page in a frame. Known mistakes get a readable message. Anything else gets a plain one, and the details stay in the terminal.

**Online,** Render sets `RENDER_EXTERNAL_HOSTNAME`. The server then listens to the outside, answers only that name over https, and `server/visitors.js` gives every visitor a desk of their own through a random cookie. There are at most 200 desks, and one that nobody has used for 30 minutes goes, together with its run.

Answers are numbered, so the page can ignore one that arrives late. Stop goes out ahead of everything else and is never refused. Approving is stricter: the button names the step ("Hand off to Daksh") and releases only that one.

## The page and the team

What happens on stage is a plain function of engine state. A reload, a second tab or a replay shows the same scene, and nobody can appear to do something the engine did not do.

```mermaid
flowchart LR
    Events["Engine events"] --> Scene["scene.js<br/>who stands where, in what<br/>mood, and who speaks"]
    Lines["lines.js<br/>nine voices"] --> Scene
    Scene --> Labels["Names, scores and speech<br/>as ordinary text"]
    Scene --> Theatre["theatre.js<br/>walking and handing over in 3D"]
    Scene --> Pictures["Still pictures,<br/>without WebGL 2"]
    Events --> Rewind["rewind.js<br/>any earlier moment"] --> Scene
```

| Module in `web/` | Job |
| --- | --- |
| `team/scene.js` | Turns engine state into a scene: who is on stage, in what mood, who holds the invoice, who speaks |
| `team/lines.js` | Everybody's voice. Numbers come only from the records or the claim, and a test checks that |
| `team/timing.js` | How long a line stays: 1.5 to 2 seconds for a quick reply, 2 to 3 for an ordinary line, 3 to 4 for a finding |
| `team/rewind.js`, `usePlayback.js` | The desk as it was at an earlier event, worked out from the record. Replay and Conversation use it |
| `team/theatre.js`, `team/actor.js` | Walking, handing over, looking and blinking, with Three.js and GSAP |
| `team/quality.js` | The three quality levels, and the rule by which Auto moves between them |
| `team/Stage.jsx`, `team/places.js`, `team/labels.js` | Loads the 3D part, and places names, scores and speech. The 3D team and the still pictures share one layout |
| `landing/Landing.jsx`, `landing/sample.js` | The first page. It explains one decision with the engine's own rules and starts nothing. A test compares its numbers with the real jobs |
| `main.jsx` | The address decides what opens: the landing page, or the workspace with its tabs |
| `useDesk.js` | Talks to the server and keeps the page up to date |
| `network.js`, `draft.js` | Who was chosen or passed over and why, and whether the typed case still matches the checked one |

## 3D quality

| | Low | Balanced | High |
| --- | --- | --- | --- |
| Pictures a second | 24 | 30 | 60 |
| Pixels per CSS pixel, at most | 1 | 1.25 | 2 |
| Shadows | Under the feet only | 1024 × 512 | 2048 × 1024 |
| Materials | Plain | Woven cloth | Woven cloth with soft light |
| People in the background | Still pictures | Every second picture | Every picture |

- **Auto** starts at Balanced, or at Low on a computer that looks weak. It moves up only while nobody is talking, once most of the last 40 pictures were quick, and gives a level up after about a second of slow ones.
- **Idle.** While nobody moves or speaks, 20 pictures a second are enough.
- **Loading.** Disha, Daksh and Sakshi load first. Everybody else is a still picture until needed, and so is the whole team without WebGL 2.
- **Last resort.** The team stops moving, as it does for anyone whose system asks for less motion.

Settings shows the level and the measured rate. The rates in the table are limits, not promises: they have not been measured on a computer with a graphics card.

## Main decisions

| Decision | Why | What it costs |
| --- | --- | --- |
| Rules instead of a language model | A wrong amount must be explainable, and the demo must run without internet | Requests must be simple, and in English |
| One process holds all keys and state | One person can run and explain it | If it is compromised, so is the network |
| The run waits for the reader | Stop and approvals act on the real job | A longer run, so there is a speed setting and Skip ahead |
| Stopping is easy, approving is exact | A mistaken Stop costs a rerun. A mistaken approval could let unseen work through | An old tab may stop a newer job |
| Every test has its own network | A test must not change your agents | Trust does not carry over from a test, except with Run the next job |
| Buttons in English, dialogue in both | Judges can follow every step without Hindi | Two texts for each line |

The [development log](DEVLOG.md#design-choices) has more of them, in the order they came up.

## Making the characters again

The characters were modelled and rigged in Blender by the Python scripts in `art/`, and saved as GLB files in `web/team/models`. Running Triveni needs neither Python nor Blender. To make them again, with Python 3.13, Node and internet access:

```sh
pip install -r art/requirements.txt
python art/build.py           # the characters, their movements and props
python art/fabric.py          # the knit and weave textures
node art/portraits.mjs        # the still pictures, needs Chrome
```
