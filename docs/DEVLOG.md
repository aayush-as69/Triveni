# Development log

Times are IST. This records what actually happened. Claude wrote this build from Aayush's brief; that brief and its plan were also developed with AI help. Entries are Claude's unless marked otherwise.

## At a glance

| Started | Part | What came out of it | Commit | Tests | Browser checks |
| --- | --- | --- | --- | ---: | ---: |
| 27 Dec, 19:59 | [First version](#27-december-2026) | Engine, server, page and three attacks | [`b5f9d07`](https://github.com/aayush-as69/Triveni/commit/b5f9d07) | 65 | by hand |
| 27 Dec, 21:18 | [First audit](#the-audit-27-december-2026-from-2118) | 20 findings: trust, Stop, evidence and bad input | [`1f85371`](https://github.com/aayush-as69/Triveni/commit/1f85371) | 93 | 11 |
| 27 Dec, 23:13 | [Interface audit](#the-interface-audit-27-december-2026-from-2313) | The page rebuilt around the network | [`f64ddf1`](https://github.com/aayush-as69/Triveni/commit/f64ddf1) | 98 | 14 |
| 28 Dec, 01:08 | [The team](#the-team-28-december-2026-from-0108) | Nine 3D characters with Hindi names | [`171883b`](https://github.com/aayush-as69/Triveni/commit/171883b) | 116 | 19 |
| 28 Dec, 07:13 | [Third audit](#the-third-audit-28-december-2026-from-0713) | 13 findings: links, separate networks, late answers | [`a932629`](https://github.com/aayush-as69/Triveni/commit/a932629) | 135 | 30 |
| 28 Dec, 13:43 | [The coworkers](#the-coworkers-28-december-2026-from-1343) | Natural conversations, reading time, lighter 3D | [`c0c2594`](https://github.com/aayush-as69/Triveni/commit/c0c2594) | 152 | 37 |
| 28 Dec, 16:56 | [Documents and landing page](#the-documents-and-the-landing-page-28-december-2026-from-1656) | New logo, landing page, README and one-page submission | | 162 | 42 |
| 28 Dec, 17:16 | [Ready for Render](#ready-for-render-28-december-2026-from-1716) | A desk for every visitor, and `render.yaml` | [`d081827`](https://github.com/aayush-as69/Triveni/commit/d081827) | 160 | 37 |

Every mistake is marked **Mistake** where it happened. [Design choices](#design-choices) and [who did what](#people-and-ai) are at the end.

> [!NOTE]
> The agents had English names until 28 December, 01:08. Entries before that use the old ones: Scout is now Disha, Dock is Daksh, Proof is Sakshi, Swift is Tej, Echo is Dhwani, Mirage is Maya, Gantry is Samarth, Pier is Dhruv and Puff is Gappu.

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

## Checks on the first version, 27 December 2026, about 20:20

- Clean copy: `npm ci`, 65 of 65 tests on Node 22.24 and again on Node 24.24, lint and build passed, all four scenario commands exited 0.
- Chrome at 1440 and 390 px: clean job, live edit, missing record, no reviewer, all three attacks, Trust Replay, step mode and Stop. No console errors, no sideways overflow.
- Rehearsed both live changes in a scratch copy. Damage 2 gave ₹4,800 and ₹3,200. A penalty of 5 failed 7 tests; restoring 20 passed all 65.
- **Mistake: video ending.** The first encode dropped the last still, which was the Stop scene. Encoded again from the same recording.
- Not tested: Windows, Safari and Firefox, and a screen reader.

## The audit, 27 December 2026, from 21:18

Aayush supplied a separate audit of the pushed version (commit `b5f9d07`). It lists 20 findings and does not name its author. Claude reproduced the engine and server findings by running them before changing anything. All of those were real, and one was worse than described: the request `GET //` ended the server process.

| Finding | What was wrong | Outcome |
| --- | --- | --- |
| H1 | After a refresh or in a second tab, a result could sit beside other counts | Fixed. Every result lists its own records, and the page starts from the job on screen |
| H2 | A stopped rerun still showed and exported the earlier pass | Fixed. Each attempt has an ID and a status, and replaces the last one |
| H3 | Stop did not reach the fake-review run | Fixed. Stop ends any run |
| H4 | The AI log had an unfinished personal section | Rewritten from what happened in this session. Aayush can add to it |
| H5 | Malformed input could fall back to the sample and get an amount | Fixed. All fields or none, each of the right type |
| H6 | Repeating one job raised trust, and a failure at the top cost nothing | Fixed. The same work is credited once, and scores are applied in order |
| H7 | No user accounts for shared hosting | Not done. The build prompt rules out logins and hosting. The server now also refuses any host except this computer |
| H8 | Every idle check re-sent the whole history | Fixed. It sends the current job only, and the page ignores repeats |
| M1 | An old tab could approve or stop a newer job | Changed. Approval must match the exact handover. Stop stays unconditional on purpose |
| M2 | A review with wrong units or sources still earned credit | Fixed. Every detail is judged, and incomplete messages are refused |
| M3 | Some bad requests gave a 500 or crashed the server | Fixed |
| M4 | Internal errors reached the page, and a silent agent could block a job | Fixed. 10-second limit, one ending for every job, details only in the terminal |
| M5 | "Do not check" and two invoice numbers still started a job | Fixed with two plain rules |
| M6 | 800.001 was rounded to 800 | Fixed. Refused, never rounded |
| M7 | The promised Node version could not do a strict install | Fixed. 22.18 or later, or 24 |
| M8 | No permanent browser tests or automatic checks | Added both |
| M9 | One file owned too many rules | Trust Replay and the server's judgement are now small pure functions |
| M10 | Long text widened the phone page, and map labels did not match | Fixed |
| L1 | The rehearsal guide gave the wrong order for switching agents off | Fixed, and a test now runs both steps |
| L2 | Some labels were out of date after a run or a reset | Fixed |

What else came up while fixing these:

- **Mistake: slow start.** After pressing a button, the page could wait 1.2 seconds before showing progress, so Stop appeared late in short runs. A new browser test exposed it. Requests also go one at a time now, so an older answer cannot replace a newer one.
- **Mistake: the brief was not opened.** The first version was built from Aayush's prompt alone. The official brief and the plan, both attached as PDFs, were only read at about 21:35, when he asked why the project is not in Python. Nothing required was missing. The brief allows any language, and the plan specifies JavaScript.
- **Mistake: errors in `npm run dev`.** It worked, but the browser console showed failed connections, because live reload was switched off on the server and not in the page. The earlier console checks covered only the production build. Live reload now works on the same port, and a browser check covers it.
- **A gap the audit missed.** A website could point its own name at this computer and use the desk. The server now checks the host.
- **Testing the tests.** 19 safety rules were broken one at a time. 18 were caught. The miss, an answer landing at the same instant as Stop, now has its own test, and all 19 are caught.

Checks after the fixes, about 22:00:

- From a fresh copy on Node 22.18.0 and again on 24.24.0: strict install, lint, 93 of 93 tests, all four scenario commands, build, and 11 of 11 browser checks in Chrome.
- With the internet cut off: the tests, the bad-work attack and the browser checks still pass.
- An accessibility scan (axe) found no violations in six states at 1440 and 390 px. Its contrast questions were checked by calculation.
- Both live changes in the rehearsal guide were run in a scratch copy. A penalty of 5 now fails 12 tests, and restoring 20 passes all 93.
- The demo video was recorded again, because the page had changed.
- Not tested: Windows, Safari, Firefox, a real phone, a screen reader.
- **22:13** After the push, the automatic checks ran on GitHub for the first time and passed on both Node versions.

## The interface audit, 27 December 2026, from 23:13

Aayush supplied a second audit, of the page this time, then a scorecard with priorities: make the network the centrepiece, show the attacks at once, put Trust Replay side by side, fold secondary information, and bring editing, running and results within reach on a phone. The visual identity stays. Neither says who wrote it. Claude measured each claim on the pushed version first. All of them held.

| Finding | Measured before | After |
| --- | --- | --- |
| The unit chart exaggerated small exceptions | 98% usable filled 52.6% of the chart on a phone | Exact proportions: one cell per unit up to 40, then a single strip |
| Agent names shrank on tablets | 6.1 px at 768 px wide | Rows of buttons until the drawing fits, never below 12 px |
| Very large amounts were cut off | A 320 px page grew to 390 px | Fits at nine widths, never rounded |
| Keyboard focus was lost or hidden | 10 Tabs to reach Proceed, 11 to Stop | 1 and 2. Focus moves to the waiting prompt and is never behind the bar |
| Errors appeared far off screen | 1,906 px above the top of a phone screen | In the bar at the bottom, always in sight |
| The phone page was very long | 8,048 px after bad work | 3,375 px, with details folded |
| Attacks and replay were easy to miss | Below the first screen | Attacks beside Start job, a link from the result to the replay |
| Trust Replay kept its old view after Reset | New run opened on "Before failure" | No view to keep: both moments are shown together |
| Starting an attack dropped your own case from the export | Confirmed | Your last own case is always included |
| Events from all jobs ran together | 58 rows after two jobs | Grouped by job, newest first, older ones folded |

What else came up:

- **Different from the audit's suggestion.** It proposed a question before an attack replaces a custom case. Keeping that case in the export instead means nothing is lost and nobody has to answer.
- **Mistake: smooth scrolling.** Added for the new links, removed when a focus trace showed the page still gliding after each Tab.
- **Mistake: Stop came first in the agent profile.** Opening a profile during a run put focus on Stop, so pressing Enter twice would have ended the job. Close comes first now.
- **Mistake: a warning only in development.** The `npm run dev` check added earlier the same evening caught it.
- **Mistake: arrows drawn over agents.** While recording the video, the verdict arrow from Proof to Scout ran across Dock, and a score change sat under another arrow. Arrows now go around the middle agent or through the gap between rows.
- **Mistake: fragile browser checks.** The auditor saw some fail. Slowing the page and the computer reproduced two failures: one check waited for a "Running…" label that had already gone, and one measured Stop just after it disappeared. They now wait for the actual state.

Checks after the redesign, 28 December 2026, about 00:15:

- From a fresh copy on Node 22.18.0 and again on 24.24.0: strict install, lint, 98 of 98 tests, all four scenario commands, build, and 14 of 14 browser checks in Chrome.
- With the internet cut off: the tests, the bad-work attack and the browser checks still pass.
- The browser checks also pass with the page slowed 8 and 16 times, and with one processor core shared with three busy programs.
- An accessibility scan (axe) found no violations in 48 states: 12 moments, each at 1440, 1024, 768 and 390 px.
- Testing the tests again: all 19 broken safety rules are caught. Of 14 broken page behaviours, 12 were caught at first. Both gaps were closed, and all 14 are caught.
- Every step in the rehearsal guide was carried out. A penalty of 5 now fails 13 tests.
- The demo video was recorded again, because the page had changed.
- Not tested: Windows, Safari, Firefox, a real phone, a screen reader.

## The team, 28 December 2026, from 01:08

Aayush sent a new direction for the page: a small team of expressive people instead of numbered circles. He set the nine Hindi names, their looks and personalities, a table of which animation belongs to which event, sample lines of dialogue, the Hindi tagline, what to keep (colours, payment breakdown, exact unit chart), and the tools: Blender, Three.js, GSAP and GLB, all in JavaScript. He added two concept pictures he had generated, as a direction and not as something to copy. The work was done on a branch, so the version on `main` stayed ready to submit.

How it was built:

- **Characters.** Python scripts in `art/` model nine people from simple shapes, give them one shared 32-joint skeleton and 16 movements, and export GLB files through Blender. No ready-made models were used, and no picture from the concepts is in the app.
- **Scene.** `web/team/scene.js` turns engine state into who stands where, in what mood, who holds the invoice and who speaks. It is a plain function, so it has its own tests, and nothing can appear on stage that did not happen.
- **Words.** Every number in a speech bubble comes from the records or the claim. Tej may boast, but he can only boast the count he really claimed.
- **Engine.** The rules did not change. Runs now have longer pauses between steps so people can follow, and Skip ahead drops them.

What was decided differently from the request, and why:

- Buttons, labels and evidence stay in English, as the build brief asked. Names and dialogue are Hindi, with a short English line below for judges who do not read it.
- The worker that fails steps back but stays in sight, because the change of score is the point.

What went wrong on the way:

- **Mistake: characters restarted their walk at every event,** and could vanish halfway out of the scene. They now keep walking if the goal has not changed.
- **Mistake: heads turned too far.** When a movement came to rest, the next frame added the turn of the head again.
- **Mistake: a handover was cut short** whenever anything else on the page was redrawn.
- **Mistake: the headline gave the wrong reason** for a mismatch, because a score change came after the verdict in the event list.
- **Mistake: people and names overlapped.** Feeding every step of every run to the page at eleven screen sizes found 87 kinds of collision. In the second search, Tej and Samarth even stood in the same spot. The 3D stage and the still pictures now share one layout, and tests check that nobody stands inside anybody else and that no names touch.
- **Mistake: a phone did not follow the action.** A test scenario started from further down stayed below the fold, and during a handover the camera looked at an empty spot. Found by watching a whole run on a phone-sized screen, frame by frame.
- **Mistake: errors without WebGL.** Three.js wrote errors to the console on a browser that cannot draw 3D. The page now checks first and shows pictures.
- **Mistake: skipped pauses left timers running.** The tests passed but took 97 seconds to finish. Skipping and Stop now cancel the pause.
- **Mistake: files too large.** The first export was 13 MB. Simpler curves and packing brought it to 4.3 MB.
- **Mistake: a new speech bubble could appear in a corner for a moment** before it was moved to its speaker. Found while filming the page frame by frame. Words are now placed before anything is painted.
- **Mistake: somebody could stand in the wrong place after a tab was hidden.** An agent sent off and called back before taking a step still made the first walk. Also found while filming. A test shows it, and nobody walks any more while the stage is out of sight.
- **Mistake: a browser check that failed 4 times in 45.** It pressed Tab in the instant between a window resize and the team moving to its new place. It now waits for that, and passed 60 times in a row.

Checks on the finished page, 05:30 to 06:00:

- From a fresh copy on Node 22.18.0 and again on 24.24.0: strict install, lint, 116 of 116 tests, all four scenario commands, build, and 19 of 19 browser checks in Chrome.
- With the internet cut off: the tests, the bad-work attack and the browser checks still pass.
- The browser checks also pass with the page slowed 6 times.
- An accessibility scan (axe) found no violations in 96 states: 16 moments at 1440, 1024, 768 and 390 px, with the 3D team and with still pictures.
- Every step of every run was measured at eleven screen sizes, 858 states in all. No names collide at the usual laptop, tablet and phone sizes. At 700 px wide, three pairs touch at the edges.
- Testing the tests: of 31 broken rules, 30 were caught at first. Nothing proved that Skip ahead cannot approve a waiting handover. It could not, and now a test says so. Of 23 broken page behaviours, 18 were caught at first: five checks did not look closely enough at the new page. All gaps were closed, and all 54 are caught.
- Every step in the rehearsal guide was carried out. A penalty of 5 now fails 15 tests.
- Without any graphics card, the page drew only 2 pictures a second. It now gives up shadows, and then movement, within about five seconds and stays quick to use.
- The demo video was made again. This computer has no graphics card, so the real app was filmed frame by frame.
- Not tested: a computer with a graphics card, Windows, Safari, Firefox, a real phone, a screen reader.

## The third audit, 28 December 2026, from 07:13

Aayush supplied a third audit, of the team version that had gone to `main` at 06:01 (commit `171883b`). It lists 13 findings, and one more that applies only to hosting. It does not say who wrote it. Claude first reproduced the faults it describes on that version, all but a browser check that timed out for the auditor. They were real.

| Finding | What was wrong | Outcome |
| --- | --- | --- |
| H1 | A link straight to Evidence or Trust replay left the whole page blank on a browser with 3D graphics | Fixed. The 3D part starts only once the stage has a size, and if it ever breaks, still pictures take over |
| H2 | After a test scenario, the next ordinary check ran in the test's network. Tej got the job, and the page still said "Everyone was honest" | Fixed. Your own checks and each test have separate networks. **Run the next job** continues inside a test, only when asked |
| H3 | "Please do not yet check…" ran the whole job and moved two scores | Fixed. The rule reads clause by clause, and also understands "not yet", "later" and "without checking" |
| H4 | One slow answer held up Stop for 3.8 seconds | Fixed. Stop goes out at once. The server numbers its answers, and the page ignores any that arrive late |
| M1 | A result listed all four records even when two were opened, and a missing reviewer was blamed on the records | Fixed. A job remembers what it opened, and work that is given back carries its reason |
| M2 | A penalty above 80 failed a correct run on the command line | Fixed. The expected score stops at zero, as the real one does |
| M3 | Every button press returned the whole history, 3 MB after 500 jobs | Fixed. 13 KB, however long the history |
| M4 | On a phone, four profiles were out of reach, the records drawer had no Stop, and the result was hidden from a screen reader | Fixed, all three. The request box now says that it takes English |
| M5 | All eleven 3D files loaded at once, on every tab, and the browser check of the picture was fragile | Fixed. The six regulars first, then the three from the tests, and nothing on a tab without the stage. Built files are cached |
| M6 | A reset in another tab could leave profile buttons dead, and a link to a report did not open it | Fixed. A link to a report that is gone says so |
| L1 | The tools for making the characters were not pinned | Fixed. `art/requirements.txt`. On this computer, a rebuild gives all eleven files byte for byte |
| L2 | Any reading fault looked like a missing page | Fixed |
| L3 | Unused names in the art scripts | Removed |
| D1 | No accounts or separation for shared hosting | Not done. The build brief rules out logins and hosting. No other site can put the page in a frame any more |

What else came up:

- **Mistake: H1 was made the same night.** The change that gave the 3D stage and the still pictures one layout also took away the stage's first size. Every browser check opened the workspace first, or ran without 3D, so none of them noticed, and the version on GitHub had the fault from 06:01 until this fix. A check now opens and reloads every page directly, with 3D, with still poses and without either.
- **Different from the audit's suggestion.** It would cancel a slow request when Stop is pressed. Numbering the answers covers that and every other late answer, with less code.
- **Mistake: the team could freeze for good on a slow computer.** The page simplifies the picture when drawing is slow, and stops all movement as a last resort. One long gap, such as a hidden tab, counted as slowness. Found while filming, when everybody suddenly stood still. The usual time now decides, not the latest.
- **A closed profile that came back.** Testing the fix for M6 showed that a profile closed by a reset would have opened again by itself as soon as the same test was run.
- **Testing the tests.** Each fix was undone in a copy, 26 times in the engine and server and 18 times on the page. 24 and 14 were noticed at first. The checks that missed one were sharpened, and now all 44 are, as are the 54 from before.

Checks after the fixes, 08:20 to 08:55:

- From a fresh copy on Node 22.18.0 and again on 24.24.0: strict install, lint, 135 of 135 tests, all four scenario commands, build, and 30 of 30 browser checks in Chrome.
- With the internet cut off: the tests, the bad-work attack and the browser checks still pass.
- The browser checks also pass with the page slowed 6 times.
- An accessibility scan (axe) found no violations in 126 states: 21 moments, at four widths, with the 3D team and with still pictures.
- Every step in the rehearsal guide was carried out. A penalty of 5 now fails 17 tests.
- The demo video was made again, because the page had changed.
- Not tested: a computer with a graphics card, Windows, Safari, Firefox, a real phone, a screen reader.

## The coworkers, 28 December 2026, from 13:43

Aayush sent a plan in two parts: make the 3D stage lighter, and make the Hindi conversations sound like people. It has a quality table, an order for loading the characters, targets, a personality for each of the nine, better wording for old lines, four written scenes, a table of reactions, reading times, and a list of controls. The work was done on a branch, so `main` stayed ready to submit.

**Conversations.** The old lines came one for each event, at fixed gaps. By the plan's count, 8 of the 16 in a normal check stayed for less than a second.

- One event can now start a short exchange, and each of the nine has a voice in `web/team/lines.js`. A voice changes the words, never the facts. 38 checks with every kind of record, and both sets of voices, are read back by a test that compares each number with the records.
- The engine lost its timing. Before each step it asks how long people need, and the desk answers with the reading time of the lines on stage. Nothing stays for less than 1.5 seconds. A normal check went from about 21 to 31 seconds, Bad work from 39 to 51. On Fast they take 19 and 30. Slow, Normal and Fast change that, and Skip ahead still drops it.
- Replay and Conversation are worked out from the event list. For seven kinds of run, a test compares every replayed moment with what was on stage live.
- New reactions: Sakshi raises her hand and steps in, Tej is startled, then scratches his head and looks away, eyes go up while somebody thinks, fingers move while they count, a right answer gets a nod, and after Stop everybody looks at the person.
- Behind the team there is now a quiet drawing of a small office.

**The 3D stage.** Measured on this computer, before and after:

| | Before | After |
| --- | --- | --- |
| Characters and movements loaded when the team appears | 3.06 MB | 1.76 MB |
| Loaded in an ordinary visit | 4.44 MB | 3.09 MB, or 1.76 MB at Low |
| Work for the page while nobody moves | 447 ms in every second | 134 ms, 103 at Low |
| Work for the page during a check | 475 ms in every second | 190 ms at Balanced, 382 at High |
| Drawing calls a second while nobody moves | 15,240 | 5,080, 660 at Low |
| The 3D code | 756 KB | 740 KB |

The work was measured with the graphics card left out of the sum, because this computer has none. The page can be used after 0.1 seconds, and the 3D team appears after 1.5, both over the local network. Whether it holds 30 or 60 pictures a second on a real phone or laptop is not known. **Settings** shows the rate, so that can be checked in a moment.

What was decided differently from the plan, and why:

- **Maya's line.** In the plan she says "send me the bill". What she really sends is a forged claim, so she says "all fine, pass the bill", and Disha answers that the bill passes only for a proven identity.
- **Names.** Disha calls a colleague by name first and hands over the invoice next, so the name is not said twice.
- **The 3D code is still one file.** Almost all of it is Three.js itself. Only an unused part of GSAP could be left out. It loads after the page is ready to use.
- **Voice acting** is left for later, as the plan says.

What went wrong on the way:

- **Mistake: whoever loaded late never came.** The new loading queue stopped after its first round, so Tej stayed a still picture. Seen on the first screenshots of Bad work.
- **Mistake: half of the still poses were wrong.** To save work, people in the background move in every second picture only. With movement switched off there is just one picture, so some never took their pose.
- **Mistake: "let us look at the bill", and then she refused to open it.** Disha said it as soon as she understood the request, also when the request was not to check yet. Found by reading the conversations of 18 unusual cases. She now says it when she really opens the order. The same reading found "one of these is damaged" with no receipt to say how many arrived.
- **Mistake: a speech bubble changed its shape while its speaker walked,** and at some sizes it covered a face. Found by watching runs picture by picture. The side and the width are now chosen once for each line, by where people will end up. A check replays two scenarios on two tablet and two laptop sizes and looks for covered faces.
- **Mistake: the speed button looked dead** until the server had answered. A new browser check found it. **Start** says "Starting…" at once now, too.
- **Mistake: the conversation ran ahead of the stage.** When somebody said two lines in a row, the list showed the second before it was spoken. Its first check only looked at a moment with one line. Before trying it with deliberate faults the check was made harder, and then it failed.
- **Mistake: a small change of code could stop the server.** The impersonation test took for granted that Daksh is hired. While preparing a new exercise for the live call, giving Samarth his missing permission, it crashed. Maya now copies whoever is hired, and a test that breaks only ends its job. The version on `main` has this fault as well.

Checks on the finished version, 15:54 to 16:39:

- From a fresh copy on Node 22.18.0 and again on 24.24.0: strict install, lint, 152 of 152 tests, all four scenario commands, build, and 37 of 37 browser checks in Chrome, at the first attempt.
- With the internet cut off: the tests, the bad-work attack and the browser checks still pass.
- With the page slowed 6 times, 36 of 37 browser checks passed at first. One looked for the person at work a moment after reading the title, and by then the scene had moved on. It now looks at both at once, and all 37 pass.
- An accessibility scan (axe) found no violations in 158 states.
- Testing the tests: 86 rules were broken one at a time, and 84 were caught at first. Of 22 new behaviours of the page, 20 were caught at first. One was missed: after a replay the team said its last two lines again. One left the checks waiting for ever instead of failing. All are caught now, and a failed check ends the run it left behind.
- Every step in the rehearsal guide was carried out. A penalty of 5 still fails 17 tests.
- The demo video was made again, because the page had changed.
- Not tested: a computer with a graphics card, Windows, Safari, Firefox, a real phone, a screen reader.

## The documents and the landing page, 28 December 2026, from 16:56

Aayush asked for the README and the documents to be brought up to a modern standard. At 17:03 he sent five pictures, a logo and four screens of a landing page, and asked for them to be built.

**Documents.** The README now has a moving preview, a diagram of one job, pictures and shorter sections. The details moved to [ARCHITECTURE.md](ARCHITECTURE.md). The guide for the live call shows each change as a diff. The video was packed again at the same size, because GitHub does not show files over 10 MB: 9.2 MB instead of 11. GitHub still offers it as a download only.

**Landing page.** It opens first, and **Open workspace** leads into the app. Links to the app's own pages work as before.

- The logo was traced from the picture into vector shapes. The people were cut out of the four screens. Lettering and speech bubbles in the pictures were replaced by real text, and buttons, steps and slider are real, too.
- In the design, the three steps show only Sakshi. Disha and Daksh were put into the same scene for the first two.
- No amount shows until Sakshi has checked, as in the app.
- Every number comes from the sample records by the engine's own rules, in the browser. A test compares the decision with a real check, and the rankings with a real Bad work, at every penalty from 0 to 40.
- It starts nothing. The page of the app loads only when somebody opens it.

What went wrong on the way:

- **Mistake: the guide was wrong about one test.** It said that a typed number fails one test. Since the afternoon it fails two. Found by trying every diff in the guide exactly as printed.
- **Mistake: the menu could name the wrong screen.** When two screens met in the middle of the window, and the later one left again, it stayed marked. Found by the new check in a full run.

Checks, together with the version for Render, 17:32 to 17:41:

- From a fresh copy on Node 24.24.0 and again on 22.18.0: strict install, lint, 162 of 162 tests, all four scenario commands, build, and 42 of 42 browser checks in Chrome.
- An accessibility scan (axe) found no problems on the landing page in 12 states: three moments at 1536, 1366, 768 and 390 px.
- Testing the tests: ten things on the landing page were broken one at a time, and nine were caught at first. The check of the menu was made steadier, and now all ten are.
- The demo video was made again from 17:46 to 18:12. It now starts on the landing page and shows the new logo.
- Not tested: a computer with a graphics card, Windows, Safari, Firefox, a real phone, a screen reader.

## Ready for Render, 28 December 2026, from 17:16

Aayush asked for a version that can be put online with Render. Until then the server answered only the computer it runs on, so online every request for data would have been refused. And with one shared desk, one visitor's Reset would have cleared another one's run. This is what two audits had listed as "not done". It still has no user accounts.

- **A desk for every visitor.** Online, a random cookie that only the browser holds leads to the visitor's own desk (`server/visitors.js`). On one's own computer nothing changes: one desk for all tabs, no cookie, nobody else gets in.
- **What switches it on** is `RENDER_EXTERNAL_HOSTNAME`, which Render sets by itself. The server then answers only that name, over https, and only its own page.
- **Memory.** At most 200 desks, and one that nobody has used for 30 minutes goes, together with its run. 200 desks with four runs each took 145 MB here. The free plan has 512.
- **`render.yaml`** describes the service: free, Node 24.24.0, no keys, no database.
- **Mistake: the server would not have stopped when asked.** Started with `npm start`, the signal to stop ended npm and left the server running. Found by trying it. Render now starts the server directly.

Checks:

- A clean copy was built and started with the commands from `render.yaml` on Node 24.24.0, and opened in Chrome over https as two visitors at once. One stopped and reset, and the other's run went on. A second tab and a link from another site led to the same desk.
- 160 of 160 tests, 8 of them new, and 37 of 37 browser checks pass.
- Testing the tests: 23 of the new rules were broken one at a time, and all 23 were caught.
- Not tested before the push: Render itself.
- **17:44** Aayush put it online at <https://triveni-iuhu.onrender.com>. Opened from here in Chrome as two visitors: the landing page came first, the 3D team loaded, and a check ended at ₹5,600 and ₹2,400 while the other visitor pressed Reset. No errors.

## Design choices

- **The real job continues after the impersonation attempt.** Daksh therefore reaches 75 by the end. The report measures scores immediately around the attack and says so.
- **Different arithmetic for each checker.** Worker: delivered minus damaged. Reviewer: billed minus everything held. Server: its own calculation. They share the same validation rules, so a mistake in those rules would affect all three.
- **Disha has no score.** Nobody independent assigns or checks her part.
- **Penalty of 20.** At 5, the worker that failed would still win the next job.
- **Scores are applied in order.** The prompt gave one formula over the totals, limited to 0 and 100 at the end. With that, an agent with 14 successes could fail and still show 100. Applying each outcome in turn gives the same numbers everywhere else in the demo.
- **What counts as the same work.** For a worker, the same records. For a reviewer, the same records and the same claim, so catching Tej and then confirming Daksh are two pieces of work.
- **A test has its own network.** Trust carries over between jobs in one network. That is the point of it, so a test that shares yours would change it.
- **The run waits for the reader.** Pacing the engine, not a film of it, keeps Stop and approvals real. The price is a longer run, so there is a speed setting and Skip ahead.
- **Stopping is easy, approving is exact.** A mistaken Stop costs a rerun. A mistaken approval could let unseen work through.

## People and AI

- **Aayush** supplied the brief and plan (made with AI help), asked for the repository, created it on GitHub, brought in all three audits, sent the priorities for the page redesign, set the direction for the team: names, looks, personalities, sample lines and tagline, sent the plan for the new dialogue, reactions, reading times and 3D quality, and supplied the logo and the design of the landing page. Anything he reviewed or changed outside this session is not recorded here.
- **Claude** wrote the code, tests, characters, documents and recordings, and chose which audit suggestions to change or decline.
