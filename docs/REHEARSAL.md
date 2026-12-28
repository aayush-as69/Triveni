# Live-call guide

For the 15-minute finalist call: where each rule lives, four changes to make live, and likely questions.

> [!IMPORTANT]
> With `npm run dev` running, changes in `web/` appear at once. After a change in `engine/` or `server/`, stop it with Ctrl+C and start it again. If an edit breaks an agent, the page names the agent and the terminal shows the error.

| Minutes | Part |
| :---: | --- |
| 3 | [Where things are](#where-things-are) |
| 2 | [Change 1: the damage count](#change-1-the-damage-count) |
| 5 | [Change 2: the failure penalty](#change-2-the-failure-penalty) |
| 1 | [Change 3: what somebody says](#change-3-what-somebody-says) |
| 2 | [Change 4: a missing permission](#change-4-a-missing-permission) |
| 2 | [Show that agents really choose](#show-that-agents-really-choose) |
| 3 | [Likely questions](#likely-questions) |

That is 18 minutes, so choose. Changes 2 and 4 show the most.

## Where things are

| Question | Open |
| --- | --- |
| How does discovery work? | `engine/discovery.js`, `rankCandidates` and `exclusionReasons` |
| How is identity proved? | `engine/messages.js`, `verifyMessage`; keys in `engine/registry.js`, `signAs` |
| How does reputation move? | `engine/reputation.js`, `record` and `standing` |
| Who checks the reviewer? | `engine/case.js`, `judge`, called by `commit` in `engine/job.js` |
| How does Stop work? | `engine/job.js`: `stop`, `end`, and the checks inside `run` and `ask`. On the page, `web/useDesk.js` sends it ahead of everything else |
| Where is the money worked out? | `engine/case.js`, `assessCase` |
| Where is Trust Replay? | `engine/replay.js`, `buildReplay`; the slider is `whatIf` |
| Where are the attacks? | `engine/scenarios.js`; inputs only. `server/desk.js` gives each one its own network |
| What decides who does what on stage? | `web/team/scene.js`, `describeScene`: engine state in, places and moods out |
| Who writes the dialogue? | `web/team/lines.js`: `WORKERS` and `REVIEWERS` hold the voices, `exchange` picks the lines for an event, and the numbers come from the records |
| How long does a line stay? | `web/team/timing.js`, `readingTime`. The desk waits for it in `showTime`, `server/desk.js`; the engine only knows that it waits |
| How does Replay work? | `web/team/rewind.js`: the desk as it was after any event, worked out from the event list |
| What do Low, Balanced and High change? | `web/team/quality.js`, `QUALITY`. Auto is the `Governor` below it |
| Where do the numbers on the landing page come from? | `web/landing/sample.js`: the engine's own rules on the sample records. `test/landing.test.js` compares them with the real jobs |
| What moves the characters? | `web/team/theatre.js`, `handOver` and `show`; one person's face and walk in `actor.js` |

## Change 1: the damage count

**On the page.** Open **4 source records**, set Damaged to 2 and press **Check this case**. Daksh says two are damaged. Expect ₹4,800 eligible and ₹3,200 on hold.

**In code.** In `engine/case.js`, `SAMPLE_INPUTS`:

```diff
-  damagedUnits: 1,
+  damagedUnits: 2,
```

Run `npm run demo`. The amounts change, and the two amount checks fail, because they expect the original case. Put it back.

## Change 2: the failure penalty

1. **On the page**, run **Bad work**, open **Trust replay** and drag the slider to 5. Tej still leads. Any penalty below 11 leaves him in front.
2. **In the terminal:**

   ```sh
   node cli/run.js bad-work --failure-penalty=5
   ```

   Tej falls from 80 to 75, not 60. The retry still goes to Daksh, because the failed worker is excluded from its own retry (`failedWorkers`, applied in `rankFor`).
3. The last check fails. Straight after the failure, a **fresh** job has no exclusion, and Tej's 75 beats Daksh's 70. That is why the penalty is 20.
4. If asked what happens after the retry: Daksh is then at 75 too, and Tej still wins the next job on the tie-break, with six verified successes against five. At the real 20, press **Run the next job** after Bad work: it goes to Daksh.
5. **In code**, in `engine/reputation.js`:

   ```diff
   -export const RULES = Object.freeze({ base: 50, success: 5, failure: 20, min: 0, max: 100 });
   +export const RULES = Object.freeze({ base: 50, success: 5, failure: 5, min: 0, max: 100 });
   ```

   Run `npm test`. 17 tests fail, all of them about the size of the penalty or what follows from it.
6. Restore 20 and run `npm test` again. Everything should pass.

## Change 3: what somebody says

With `npm run dev` running, open `web/team/lines.js`. In `WORKERS`, change what `tej` says when he accepts, in Hindi and in English:

```diff
-    accept: ({ lead }) => [`अरे ${lead.hindi}, मुझ पर छोड़ दो!`, `Oh ${lead.name}, leave it to me!`],
+    accept: ({ lead }) => [`अरे ${lead.hindi}, ये तो मेरे बाएँ हाथ का खेल है!`, `Oh ${lead.name}, this is child's play!`],
```

Run **Bad work**. He says the new line, and no test minds.

Now type a number by hand. In `daksh`, `few`:

```diff
-    few: ({ n }) => [`एक मिनट… अरे, ${came(n)} तो सिर्फ़ ${n} ${is(n)}!`, `One minute… hey, only ${n} came!`, 'startle'],
+    few: ({ n }) => [`एक मिनट… अरे, ${came(n)} तो सिर्फ़ 9 ${is(n)}!`, `One minute… hey, only ${n} came!`, 'startle'],
```

Run `npm test`. Two tests fail, because nobody may say a number that is not in the evidence. Put it back.

## Change 4: a missing permission

Samarth has the best record, 75, but may not open inspections. In `PROFILES`, `engine/agents.js`, on his line:

```diff
-tools: ['receipt.read'],
+tools: RECEIVING_TOOLS,
```

Restart `npm run dev` and press **Start check**. Disha asks Samarth, not Daksh, and he says the same facts in his own patient way: "घबराओ मत, पर 10 में से 8 ही आए हैं।"

Put it back. One permission decided who got the job, and no other code changed. While he has it, many tests fail, because they expect Daksh.

## Show that agents really choose

> [!WARNING]
> Do it in this order. With only Daksh off, or both off, the job finishes.

1. Press **Reset demo**. Click Sakshi and switch her off in her profile. Start the check. It stops for review, because the only other reviewer, Dhwani, has the same owner as Daksh.
2. Now switch Daksh off as well and start again. Dhruv gets the job, and Dhwani may review it because they have different owners. No code changed.

## Likely questions

**About the agents**

- **Where is the AI?** Disha's request reader is a small trained classifier. The rest is rules, on purpose: money should be explainable. Type "Order lunch for the team" to see it ask instead of guess, or "Please do not check INV-104 yet" to see it open nothing.
- **Is the animation scripted?** The poses and lines are prepared. Which one plays, when, and with what numbers comes from engine events. Press Stop halfway, switch Daksh off or change a count, and the scene changes with it. A second tab shows the same moment.
- **What does the team add, apart from charm?** You can see who holds the invoice, who hired whom and who was refused, without reading a log. Everything they show is also in Evidence as text.
- **Who made the characters?** The idea, names, looks and personalities came from me. Claude wrote the Blender scripts in `art/` that build them.

**About trust**

- **Can I raise a score by running the same job again?** No. Start the same job twice and Daksh stays at 75. The same work earns credit once. Change a count and it can earn again.
- **Does an attack change my own scores?** No. Each one runs in its own network. Your agents, switches and history are the same afterwards. **Run the next job** continues inside the test, if you want to see what it learned.
- **Why does the impersonator lose nothing?** We only know the message was not from Daksh. Punishing a guess would itself be an attack.
- **What if the reviewer is bad?** The server recomputes the answer. A reviewer who gets it wrong loses 20 and the job goes to review.
- **What still gets through?** False source records, colluding owners, or a compromised registry.

**About control**

- **Is Replay a recording?** No. The page works out every earlier moment from the event list and shows it again. A test compares each of them with what was on stage live. Nothing is sent and no score moves.
- **Does the engine wait for the dialogue?** Yes, between steps, so Stop and approvals act on the real job and not on a film of it. **Skip ahead** and the speed setting change only the waiting.
- **What does Skip ahead skip?** Only the time to read. Every check still runs, and a test proves it.
- **Why can an old tab press Stop but not approve?** Stopping is the safe direction, so it is never refused. Approving must match the exact handover on screen.

**About what comes next**

- **Would this scale?** Not as is. One process holds all keys and state, with no login. Next would be keys held by owners and a stored ledger.
- **How do you know it runs well on a phone?** I do not, yet. Settings shows the frames a second it really draws. Auto starts in the middle, or low on a weak device, and moves by what it measures.
