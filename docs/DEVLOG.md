# Development log

Times are IST. This records what actually happened. Claude wrote this build from Aayush's brief; that brief and its plan were also developed with AI help. Entries are Claude's unless marked otherwise.

## 27 December 2026

- **19:59** Empty workspace. Node 22.24 found, not the preferred 24. Chrome and ffmpeg available.
- **20:00 to 20:02** Wrote the engine. The first headless run chose Dock over Pier and gave ₹5,600 and ₹2,400.
- **Mistake: memorised example.** The sample request was identical to a training phrase, so the classifier reported 100%. Changed the training phrase; the sample now scores 62%.
- **Classifier misses.** Two trial paraphrases ("Does the bill match the goods we got in the warehouse?" and "Compare supplier invoice INV-104 with units delivered") were below the threshold. Added similar training phrases, and left those two out of the held-out tests because they had influenced training.
- **By 20:06** First full test run: 59 tests, 57 passed, 2 failed.
  - **Mistake: verdict routing.** A worker could address a verdict to Scout on its own receiving assignment. It crashed the job and did not approve anything, but the rule was wrong. Each message type is now limited to a kind of assignment.
  - **Mistake: wrong test.** The permission test expected Pier at A3. Dock had declined before any review, so A2 was right. Fixed the test.
  - **Related fix.** An error while carrying out an action was not caught. A malformed message now ends in "Needs review", with a test.
- **After the fixes** 65 tests, 65 passed, including new server tests.
- **Interface.** First browser pass had no console errors or overflow, but the capture script did not wait properly and photographed the bad-work run half finished. Fixed the script and repeated every check.
- **Layout changes after looking at screenshots.** More space between map lanes, a heading that wrapped, and one Stop button instead of two.
- **Mistake: restarting animation.** The message arrow was defined inside the map component, so React rebuilt it on every refresh. Moved it out.

## Design choices

- **The real job continues after the impersonation attempt.** Dock therefore reaches 75 by the end. The report measures scores immediately around the attack and says so.
- **Different arithmetic for each checker.** Worker: delivered minus damaged. Reviewer: billed minus everything held. Server: its own calculation. They share the same validation rules, so a mistake in those rules would affect all three.
- **Scout has no score.** Nobody independent assigns or checks its part.
- **Penalty of 20.** At 5, the worker that failed would still win the next job.

## Human changes

To be completed by Aayush: what you reviewed, changed or rejected yourself.

## Final checks, 27 December 2026

- Clean copy: `npm ci`, 65 of 65 tests on Node 22.24 and again on Node 24.24, lint and build passed, all four scenario commands exited 0.
- Chrome at 1440 and 390 px: clean job, live edit, missing record, no reviewer, all three attacks, Trust Replay, step mode and Stop. No console errors, no sideways overflow.
- Rehearsed both live changes in a scratch copy. Damage 2 gave ₹4,800 and ₹3,200. A penalty of 5 failed 7 tests; restoring 20 passed all 65.
- **Mistake: video ending.** The first encode dropped the last still, which was the Stop scene. Encoded again from the same recording.
- Not tested: Windows, Safari and Firefox, and a screen reader.
