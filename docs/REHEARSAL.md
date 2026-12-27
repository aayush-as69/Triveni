# 15-minute finalist rehearsal

## Where things are (3 minutes)

| Question | Open |
| --- | --- |
| How does discovery work? | `engine/discovery.js`, `rankCandidates` and `exclusionReasons` |
| How is identity proved? | `engine/messages.js`, `verifyMessage`; keys in `engine/registry.js`, `signAs` |
| How does reputation move? | `engine/reputation.js`, `Ledger.record` and `standing` |
| Who checks the reviewer? | `engine/job.js`, `commit` |
| How does Stop work? | `engine/job.js`, `stop` and the checks inside `run` |
| Where is the money worked out? | `engine/case.js`, `assessCase` |
| Where are the attacks? | `engine/scenarios.js`; inputs only |

## Change 1: the damage count (2 minutes)

1. In the app set Damaged to 2 and start. Expect ₹4,800 eligible and ₹3,200 on hold.
2. In code, change `damagedUnits` in `SAMPLE_INPUTS` (`engine/case.js`) to 2 and run `npm run demo`. The amounts change and the two amount checks fail, because they expect the original case. Put it back.

## Change 2: the failure penalty (5 minutes)

1. Without editing: `node cli/run.js bad-work --failure-penalty=5`.
2. Swift falls from 80 to 75, not 60. The retry still goes to Dock, because the failed worker is excluded from its own retry (`failedWorkers`, applied in `rankFor`).
3. The last check fails: a **fresh** job has no exclusion, and 75 beats Dock's 70 at the moment of failure. That is why the penalty is 20.
4. To do it in code, change `failure: 20` to `failure: 5` in `RULES` (`engine/reputation.js`) and run `npm test`. Tests that fix the penalty at 20 fail, which is what they are for.
5. Restore 20 and run `npm test` again. Everything should pass.

## Likely questions (5 minutes)

- **Is it really agents, or a script?** Turn Dock off in its profile and start. Pier gets the job with no code change. Turn Proof off as well: the job stops for review, because Echo shares Dock's owner.
- **Where is the AI?** Scout's request reader is a small trained classifier. The rest is rules, on purpose: money should be explainable. Type "Order lunch for the team" to see it abstain.
- **Why does the impersonator lose nothing?** We only know the message was not from Dock. Punishing a guess would itself be an attack.
- **What if the reviewer is bad?** The server recomputes the answer. A reviewer who approves bad work loses 20 and the job goes to review.
- **What still gets through?** False source records, colluding owners, or a compromised registry.
- **Would this scale?** Not as is. One process holds all keys and state. Next would be keys held by owners and a stored ledger.
