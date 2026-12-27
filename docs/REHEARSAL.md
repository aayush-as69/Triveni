# 15-minute finalist rehearsal

With `npm run dev` running, changes in `web/` appear at once. After changing `engine/` or `server/`, stop it with Ctrl+C and start it again. If an edit breaks an agent, the page names the agent and the terminal shows the error.

## Where things are (3 minutes)

| Question | Open |
| --- | --- |
| How does discovery work? | `engine/discovery.js`, `rankCandidates` and `exclusionReasons` |
| How is identity proved? | `engine/messages.js`, `verifyMessage`; keys in `engine/registry.js`, `signAs` |
| How does reputation move? | `engine/reputation.js`, `record` and `standing` |
| Who checks the reviewer? | `engine/case.js`, `judge`, called by `commit` in `engine/job.js` |
| How does Stop work? | `engine/job.js`: `stop`, `end`, and the checks inside `run` and `ask` |
| Where is the money worked out? | `engine/case.js`, `assessCase` |
| Where is Trust Replay? | `engine/replay.js`, `buildReplay` |
| Where are the attacks? | `engine/scenarios.js`; inputs only |
| What decides the network picture? | `web/network.js`, `describeNetwork`; drawing in `web/NetworkMap.jsx` |

## Change 1: the damage count (2 minutes)

1. In the app set Damaged to 2 and start. Expect ₹4,800 eligible and ₹3,200 on hold.
2. In code, change `damagedUnits` in `SAMPLE_INPUTS` (`engine/case.js`) to 2 and run `npm run demo`. The amounts change and the two amount checks fail, because they expect the original case. Put it back.

## Change 2: the failure penalty (5 minutes)

1. Without editing: `node cli/run.js bad-work --failure-penalty=5`.
2. Swift falls from 80 to 75, not 60. The retry still goes to Dock, because the failed worker is excluded from its own retry (`failedWorkers`, applied in `rankFor`).
3. The last check fails. Straight after the failure, a **fresh** job has no exclusion, and Swift's 75 beats Dock's 70. That is why the penalty is 20.
4. If asked what happens after the retry: Dock is then at 75 too, and Swift still wins the next job on the tie-break, with six verified successes against five.
5. To do it in code, change `failure: 20` to `failure: 5` in `RULES` (`engine/reputation.js`) and run `npm test`. 13 tests fail, all of them about the size of the penalty or what follows from it.
6. Restore 20 and run `npm test` again. Everything should pass.

## Show that agents really choose (2 minutes)

1. Press Reset. Select Proof in the network and switch it off in its profile. Start the job. It stops for review, because the only other reviewer, Echo, has the same owner as Dock.
2. Now switch Dock off as well and start again. Pier gets the job, and Echo may review it because they have different owners. No code changed.

Do it in this order. With only Dock off, or both off, the job finishes.

## Likely questions (3 minutes)

- **Where is the AI?** Scout's request reader is a small trained classifier. The rest is rules, on purpose: money should be explainable. Type "Order lunch for the team" to see it ask instead of guess.
- **Can I raise a score by running the same job again?** No. Start the same job twice and Dock stays at 75. The same work earns credit once. Change a count and it can earn again.
- **Why does the impersonator lose nothing?** We only know the message was not from Dock. Punishing a guess would itself be an attack.
- **What if the reviewer is bad?** The server recomputes the answer. A reviewer who gets it wrong loses 20 and the job goes to review.
- **Why can an old tab press Stop but not "Let it proceed"?** Stopping is the safe direction, so it is never refused. Approving must match the exact handover on screen.
- **What still gets through?** False source records, colluding owners, or a compromised registry.
- **Would this scale?** Not as is. One process holds all keys and state, with no login. Next would be keys held by owners and a stored ledger.
