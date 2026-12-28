// The first page: what Triveni is, in four screens. It explains one decision with the
// engine's own numbers and starts nothing. The real thing is one press away.
import { useEffect, useRef, useState } from 'react';
import { rupees } from '../../engine/case.js';
import { whatIf } from '../../engine/replay.js';
import { records, replay, result } from './sample.js';
import brand from './art/brand.svg';
import hero from './art/hero.webp';
import dishaReads from './art/disha-reads.webp';
import dakshCounts from './art/daksh-counts.webp';
import sakshiChecks from './art/sakshi-checks.webp';
import cardDisha from './art/card-disha.webp';
import cardDaksh from './art/card-daksh.webp';
import cardSakshi from './art/card-sakshi.webp';
import tej from './art/tej.webp';
import daksh from './art/daksh.webp';
import invoice from './art/invoice.webp';
import magnifier from './art/magnifier.webp';
import './landing.css';

const PEOPLE = import.meta.glob('../team/portraits/{samarth,dhruv,dhwani,tej,maya,gappu}.webp', { query: '?url', import: 'default', eager: true });

export const SCREENS = ['home', 'how-it-works', 'team', 'trust-replay'];
const REPO = 'https://github.com/aayush-as69/Triveni';
const NUMBER = records.invoice.id.replace('INV-', '#');
const { order, receipt, inspection } = records;
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

const Arrow = () => <span className="arrow" aria-hidden="true">→</span>;
const Out = () => <span className="arrow" aria-hidden="true">↗</span>;
const Sparks = () => <svg className="sparks" viewBox="0 0 64 58" aria-hidden="true"><path d="M8 50l22 4M18 25l18 16M46 6l5 24" /></svg>;

export default function Landing({ screen }) {
  const seen = useScreen(screen);
  const [step, setStep] = useState(3);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => (step < 3 ? setStep(step + 1) : setPlaying(false)), 2800);
    return () => clearTimeout(timer);
  }, [playing, step]);
  const play = () => {
    setStep(1);
    setPlaying(true);
  };
  const go = (next) => {
    setPlaying(false);
    setStep(next);
  };

  return (
    <div className="landing">
      <header>
        <a className="mark" href="#home"><img src={brand} width="270" height="76" alt="Triveni" /></a>
        <nav aria-label="On this page">
          {[['how-it-works', 'How it works'], ['team', 'Meet the team'], ['trust-replay', 'Trust replay']].map(([id, label]) => <a key={id} href={`#${id}`} aria-current={seen === id ? 'true' : undefined}>{label}</a>)}
        </nav>
        <a className="repo" href={REPO} target="_blank" rel="noreferrer">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.34c-2.23.48-2.7-1.07-2.7-1.07-.36-.93-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.81.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.88.51-1.08-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.01.08-2.11 0 0 .67-.22 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.91.08 2.11.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.19c0 .21.15.46.55.38A8 8 0 0 0 8 0" /></svg>
          GitHub <Out />
        </a>
        <a className="act" href="#workspace">Open workspace <Out /></a>
      </header>

      <main>
        <section id="home" tabIndex={-1} aria-labelledby="home-title">
          <div className="words">
            <p className="eyebrow"><Sparks />AI agent network</p>
            <h1 id="home-title"><span>Three agents. </span><span className="green">One verified </span><span className="green"><span className="marked">decision.</span></span></h1>
            <p className="lead">Watch three AI agents check an invoice, catch a mismatch, and show their work.</p>
            <p className="actions">
              <a className="act large" href="#workspace">Try the demo <Arrow /></a>
              <a className="watch" href="#how-it-works" onClick={play}><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" /><path d="M17 14l14 8-14 8z" /></svg>Watch how it works</a>
            </p>
          </div>
          <Scene picture={hero} size={[1048, 729]} alt="Disha holds the invoice, Daksh unpacks the box, and Sakshi raises a finger." hi={`रुको, आए तो ${receipt.deliveredUnits} ही हैं!`} en={`Wait, only ${receipt.deliveredUnits} arrived!`} first />
          <Decision status="Sample decision" />
        </section>

        <HowItWorks {...{ step, go, play }} />
        <Team />
        <Replay />
      </main>
      <footer>All companies, people and records here are fictional. Triveni recommends an amount. It never pays anyone. <a className="repo" href={REPO} target="_blank" rel="noreferrer">See the code on GitHub <Out /></a></footer>
    </div>
  );
}

/** Goes to the screen named in the address, and tells the menu which one is in sight. */
function useScreen(screen) {
  const [seen, setSeen] = useState(screen || 'home');
  const first = useRef(true);
  useEffect(() => {
    const opening = first.current;
    first.current = false;
    if (opening && !screen) return;
    const target = document.getElementById(screen || 'home');
    target.scrollIntoView();
    if (!opening) target.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => {
    // Runs whenever a screen crosses the middle of the window, in either direction.
    const watcher = new IntersectionObserver(() => {
      setSeen(SCREENS.find((id) => document.getElementById(id).getBoundingClientRect().bottom > innerHeight / 2) ?? SCREENS.at(-1));
    }, { rootMargin: '-50% 0px -50% 0px' });
    for (const id of SCREENS) watcher.observe(document.getElementById(id));
    return () => watcher.disconnect();
  }, []);
  return seen;
}

function Scene({ picture, size: [width, height], alt, hi, en, first = false }) {
  return (
    <div className="scene">
      <img src={picture} width={width} height={height} alt={alt} fetchPriority={first ? 'high' : undefined} />
      <p className="says">
        <svg viewBox="0 0 388 176" preserveAspectRatio="none" aria-hidden="true"><path d="M194 2C300 2 386 14 386 68s-70 66-168 66c-14 0-26 0-38-1 2 14 8 26 6 34-14-6-26-20-32-36C64 126 2 116 2 68 2 14 88 2 194 2z" /></svg>
        <span lang="hi">{hi}</span><span>{en}</span>
      </p>
    </div>
  );
}

/** The ticket below the picture. No amount is shown before somebody independent has checked it. */
function Decision({ status, known = true }) {
  const [open, setOpen] = useState(false);
  const amount = (paise) => (known ? rupees(paise) : '…');
  return (
    <div className="ticket">
      <img src={invoice} width="156" height="144" alt="" />
      <p className="which"><strong>Invoice {NUMBER}</strong>{status}</p>
      <dl>
        <div><dt>Billed</dt><dd>{rupees(result.billedPaise)}</dd></div>
        <div className="green"><dt>Eligible</dt><dd>{amount(result.eligiblePaise)}</dd></div>
        <div className="brown"><dt>On hold</dt><dd>{amount(result.heldPaise)}</dd></div>
      </dl>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'See'} the evidence <Arrow /></button>
      {open && (
        <ul>
          <li><strong>{order.id}</strong>{plural(order.units, 'unit')} ordered at {rupees(order.unitPricePaise)}</li>
          <li><strong>{records.invoice.id}</strong>{plural(records.invoice.units, 'unit')} billed at {rupees(records.invoice.unitPricePaise)}</li>
          <li><strong>{receipt.id}</strong>{plural(receipt.deliveredUnits, 'unit')} arrived</li>
          <li><strong>{inspection.id}</strong>{plural(inspection.damagedUnits, 'unit')} damaged</li>
        </ul>
      )}
    </div>
  );
}

const STEPS = [
  { title: 'Disha reads the bill', text: `${plural(records.invoice.units, 'unit')} at ${rupees(records.invoice.unitPricePaise)} each.`, picture: dishaReads, alt: 'Disha waves, with the invoice in her arm.', hi: `मँगाए तो ${order.units} थे। आए कितने?`, en: `${order.units} were ordered. How many came?` },
  { title: 'Daksh counts the delivery', text: `${receipt.deliveredUnits} arrived. ${inspection.damagedUnits === 1 ? 'One was' : `${inspection.damagedUnits} were`} damaged.`, picture: dakshCounts, alt: 'Daksh holds one of the boxes.', hi: `अरे, आए तो सिर्फ़ ${receipt.deliveredUnits} हैं!`, en: `Hey, only ${receipt.deliveredUnits} came!` },
  { title: 'Sakshi checks the records', text: `${plural(result.eligibleUnits, 'usable unit')} × ${rupees(result.unitPricePaise)} = ${rupees(result.eligiblePaise)}.`, picture: sakshiChecks, alt: 'Sakshi holds up the checked invoice and a stamp.', hi: `हाँ, ${result.eligibleUnits} सही हैं।`, en: `Yes, ${result.eligibleUnits} are usable.` },
];

function HowItWorks({ step, go, play }) {
  const now = STEPS[step - 1];
  return (
    <section id="how-it-works" tabIndex={-1} aria-labelledby="how-title">
      <div className="words">
        <Sparks />
        <h2 id="how-title">How it <span className="marked">works</span></h2>
        <p>Follow invoice {NUMBER} from the first claim to the final check.</p>
        <ol className="steps">
          {STEPS.map(({ title, text }, k) => (
            <li key={title} className={k + 1 < step ? 'done' : undefined}>
              <button type="button" aria-current={k + 1 === step ? 'step' : undefined} onClick={() => go(k + 1)}>
                <span className="dot" aria-hidden="true">{k + 1 < step ? <svg viewBox="0 0 24 24"><path d="M5 13l5 5L19 7" /></svg> : k + 1}</span>
                <span><strong>{title}</strong>{text}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="actions">
          <button type="button" className="round" aria-label="Step back" disabled={step === 1} onClick={() => go(step - 1)}>←</button>
          <button type="button" className="act large" onClick={play}><Again />Replay steps</button>
        </p>
      </div>
      <Scene key={step} picture={now.picture} size={[982, 729]} alt={now.alt} hi={now.hi} en={now.en} />
      <Decision status={step === 3 ? 'Verified' : 'Being checked'} known={step === 3} />
    </section>
  );
}
const Again = () => <svg className="again" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 0 1 14-4l2 2M20 13a8 8 0 0 1-14 4l-2-2M20 4v5h-5M4 20v-5h5" /></svg>;

const CORE = [
  ['disha', 'Disha', 'दिशा', 'Coordinator', 'I read the bill and pick the right teammate.', cardDisha],
  ['daksh', 'Daksh', 'दक्ष', 'Receiving specialist', 'I count what arrived and flag damaged goods.', cardDaksh],
  ['sakshi', 'Sakshi', 'साक्षी', 'Independent reviewer', 'I check the claim against the original records.', cardSakshi],
];
const OTHERS = [
  ['samarth', 'Samarth', 'समर्थ', 'Receiving specialist', 'I have a strong record, but I am not allowed to open inspections.'],
  ['dhruv', 'Dhruv', 'ध्रुव', 'Receiving specialist', 'I am ready whenever Daksh is not the best choice.'],
  ['dhwani', 'Dhwani', 'ध्वनि', 'Reviewer', 'I review well, but never for Daksh. We share an owner.'],
];
const GUESTS = [
  ['tej', 'Tej', 'तेज', 'Test scenario: bad work', 'I have the best score, and I claim more than arrived.'],
  ['maya', 'Maya', 'माया', 'Test scenario: impersonation', 'I sign as Daksh. My signature gives me away.'],
  ['gappu', 'Gappu', 'गप्पू', 'Test scenario: fake reviews', 'Five friends gave me five stars. None of them counts.'],
];

function Team() {
  const [all, setAll] = useState(false);
  const people = all ? [...CORE, ...OTHERS, ...GUESTS] : CORE;
  return (
    <section id="team" tabIndex={-1} aria-labelledby="team-title">
      <div className="top">
        <div>
          <Sparks />
          <h2 id="team-title">Meet the <span className="marked">team</span></h2>
          <p>{all ? 'Nine agents. Three of them only come to cheat.' : 'Three agents, each with a different job.'}</p>
        </div>
        <fieldset className="who">
          <legend className="sr-only">Who to show</legend>
          <label><input type="radio" name="people" checked={!all} onChange={() => setAll(false)} />Core team</label>
          <label><input type="radio" name="people" checked={all} onChange={() => setAll(true)} />All agents</label>
        </fieldset>
      </div>
      <ul className="cards">
        {people.map(([id, name, hindi, role, words, picture]) => {
          const guest = GUESTS.some(([g]) => g === id);
          return (
            <li key={id} data-who={id}>
              {picture ? <img src={picture} width="481" height="406" alt="" loading="lazy" /> : <span className="cutout"><Sparks /><img src={PEOPLE[`../team/portraits/${id}.webp`]} width="420" height="640" alt="" loading="lazy" /></span>}
              <div>
                <h3>{name} <span lang="hi">{hindi}</span></h3>
                <p className="job">{role}</p>
                <p>{words}</p>
                <a className="round" href={guest ? '#scenarios' : `#agent-${id}`} aria-label={guest ? `Try the test with ${name}` : `Open ${name} in the workspace`}>↗</a>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="actions centre"><a className="act large" href="#workspace">See them in action <Arrow /></a></p>
    </section>
  );
}

const MOST = 40;
const CUTOUTS = { tej: [tej, 'Tej holds up his bill.'], daksh: [daksh, 'Daksh holds a checked box.'] };
const enough = Array.from({ length: MOST + 1 }, (_, n) => n).find((n) => whatIf(replay, n).winnerId !== replay.before.winnerId);

function Replay() {
  const used = replay.before.rules.failure;
  const [penalty, setPenalty] = useState(used);
  const [phase, setPhase] = useState(2); // 0 before the check, 1 the claim is compared, 2 after it
  useEffect(() => {
    if (phase === 2) return undefined;
    const timer = setTimeout(() => setPhase(phase + 1), 1500);
    return () => clearTimeout(timer);
  }, [phase]);
  const after = phase === 2 ? whatIf(replay, penalty) : replay.before;
  const nameOf = (ranking, id) => ranking.candidates.find((c) => c.id === id).name;
  const winner = nameOf(whatIf(replay, penalty), whatIf(replay, penalty).winnerId);
  const { claimedUnits, agentId } = replay.cause;
  return (
    <section id="trust-replay" tabIndex={-1} aria-labelledby="replay-title">
      <div className="top">
        <div>
          <Sparks />
          <h2 id="replay-title">Trust <span className="marked">replay</span></h2>
          <p>Who gets the same job after a failed check?</p>
        </div>
        <button type="button" className="act large" onClick={() => setPhase(0)}><Again />Replay decision</button>
      </div>
      <div className="sides">
        <Moment title="Before the check" ranking={replay.before} />
        <span className="round" aria-hidden="true">→</span>
        <Moment title={phase < 2 ? 'Checking…' : 'After the check'} ranking={after} failed={phase === 2 ? agentId : null} />
      </div>
      <p className={`cause${phase === 0 ? ' waiting' : ''}`}>
        <img src={magnifier} width="186" height="108" alt="" />
        <span>Tej claimed {claimedUnits} usable units. The records showed {result.eligibleUnits}.</span>
        <strong>Tej −{plural(penalty, 'point')}</strong>
      </p>
      <div className="whatif">
        <div>
          <label htmlFor="what-if">What if the penalty changed?</label>
          <output htmlFor="what-if">{plural(penalty, 'point')}</output>
          <p><span aria-hidden="true">0</span><input id="what-if" type="range" min="0" max={MOST} value={penalty} onChange={(e) => setPenalty(Number(e.target.value))} style={{ '--at': `${(penalty / MOST) * 100}%` }} /><span aria-hidden="true">{MOST}</span></p>
        </div>
        <p aria-live="polite"><strong>{winner} {winner === 'Tej' ? 'still wins' : 'wins'}</strong>The lead changes at {plural(enough, 'point')}.</p>
      </div>
      <p className="actions centre"><a className="act large" href="#scenarios">Try it with Bad work <Arrow /></a></p>
    </section>
  );
}

function Moment({ title, ranking, failed = null }) {
  const [picture, alt] = CUTOUTS[ranking.winnerId];
  const people = ranking.eligibleIds.map((id) => ranking.candidates.find((c) => c.id === id));
  return (
    <div className="side" data-winner={ranking.winnerId}>
      <Sparks />
      <img key={ranking.winnerId} src={picture} width="363" height="443" alt={alt} loading="lazy" />
      <div>
        <p>{title}</p>
        <h3>{people[0].name} leads</h3>
        <ol>{people.map(({ id, name, score }) => <li key={id} className={id === failed ? 'red' : undefined}>{name} <span>{score}</span></li>)}</ol>
      </div>
    </div>
  );
}
