import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowRightLeft,
  Bot,
  ChartNoAxesColumn,
  Check,
  CircleAlert,
  Expand,
  Shrink,
  GitPullRequest,
  LoaderCircle,
  FileCode2,
  GitCompare,
  GitBranch,
  GitMerge,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import codex from '@lobehub/icons-static-svg/icons/openai.svg'
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import github from '@lobehub/icons-static-svg/icons/github.svg'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './demo.css'

const chapters = [
  ['Agent map', GitMerge],
  ['Reservations', LockKeyhole],
  ['Combined changes', GitCompare],
  ['Benchmarks', ChartNoAxesColumn],
]

function Worker({ name, task, state, tone, children }) {
  return (
    <div className="worker">
      <div className="worker-title">
        <span className={'avatar ' + name}>
          <Bot size={21} />
        </span>
        <strong>{name}</strong>
        <span className={'state ' + tone}>{state}</span>
      </div>
      <p>{task}</p>
      <code>{children}</code>
    </div>
  )
}

function Decision({ title, note, warning, checking, children }) {
  const Icon = checking ? LoaderCircle : warning ? CircleAlert : ShieldCheck
  return (
    <div className="decision">
      <div className="message" role="status">
        <Icon className={checking ? 'Verifying' : warning ? 'warn' : 'ok'} size={23} />
        <div>
          <h2>{title}</h2>
          <p>{note}</p>
        </div>
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}

function Next({ onClick, children }) {
  return (
    <button className="primary" onClick={onClick}>
      {children}
      <ArrowRight size={17} />
    </button>
  )
}

const changes = [
  {
    name: 'Claude Code',
    logo: claude,
    color: '#8963ee',
    number: 248,
    branch: 'fix/checkout-timeout',
    note: 'Refresh the checkout session before it expires and preserve the cart.',
  },
  {
    name: 'Codex',
    logo: codex,
    color: '#4987fa',
    number: 247,
    branch: 'feat/token-rotation',
    note: 'Both #247 and #244 rotate the same sign-in token. Keep rotation in #247 and have #244 reuse it.',
  },
  {
    name: 'Cursor',
    logo: cursor,
    color: '#f4a144',
    number: 246,
    branch: 'perf/image-loading',
    note: 'Compare the new image loader with the other proposed changes before clearing it for review.',
  },
  {
    name: 'Gemini',
    logo: gemini,
    color: '#23b795',
    number: 245,
    branch: 'feat/order-email',
    note: 'Add the order summary and delivery estimate to the confirmation email. Only email templates changed.',
  },
]
const checks = { Verified: Check, Verifying: LoaderCircle, Blocked: TriangleAlert }

function MapLane({ change, index, status, inspect }) {
  const { name, logo, color, number, branch } = change
  const y = 30 + index * 60,
    bend = index % 2 ? 10 : -10
  const path = `M 0 ${y} H 50 C 110 ${y} 104 ${y + bend} 158 ${y + bend} S 195 ${y} 255 ${y} H 683`
  const tail = `M 683 ${y} C 825 ${y} 765 120 945 120 H 1000`
  const Icon = checks[status]
  return (
    <div className="map-lane" style={{ '--line-color': color, '--y': y + 'px', '--bend': bend + 'px' }}>
      <div className="map-track">
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 1000 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={path} />
          <path key={status} d={tail} className={status === 'Verified' ? 'connected' : 'pending'} />
          <circle r="5">
            <animateMotion dur={1.8 + index * 0.2 + 's'} path={path} repeatCount="2" fill="freeze" />
          </circle>
        </svg>
        <i style={{ left: '15.8%', top: 'calc(var(--y) + var(--bend))' }} />
        {index % 2 === 0 && <i style={{ left: '6%' }} />}
        <i style={{ left: '57%' }} />
        <button
          className={'map-check ' + status}
          aria-label={name + ' · ' + status}
          title={status}
          onClick={inspect}
        >
          <Icon key={status} size={17} />
        </button>
      </div>
      <button className="map-agent" onClick={inspect}>
        <img src={logo} alt="" width="20" height="20" />
        {name}
      </button>
      <button className="map-pr" aria-label={'#' + number + ' ' + branch} onClick={inspect}>
        <GitPullRequest size={15} />
        <b>#{number}</b>
        <span>{branch}</span>
      </button>
    </div>
  )
}

function AgentMap({ phase, set, next }) {
  const [selected, select] = useState(null)
  const [expanded, expand] = useState(false)
  const running = phase === 'checking',
    done = phase === 'verified'
  const states = [
    'Verified',
    done ? 'Verified' : running ? 'Verifying' : 'Blocked',
    done ? 'Verified' : 'Verifying',
    'Verified',
  ]
  const change = changes[selected]
  const title = done
    ? 'All four changes verified'
    : running
      ? 'Verifying Codex and Cursor'
      : 'Codex is blocked by an overlap'
  const note = done
    ? 'Only #247 rotates the token. Cursor’s image loader also passed. The team can now review all four changes.'
    : running
      ? 'Checking the shared sign-in fix and finishing the image loader review.'
      : changes[1].note
  function update(value) {
    select(null)
    set(value)
  }
  return (
    <>
      <div className="headline">
        <h1>Four agents, one repository</h1>
        <p>Select an agent, branch or check to inspect its proposed change.</p>
      </div>
      <div className="stage map-stage">
        <div className="map-heading">
          <h2>Agent map</h2>
          <span className="map-demo">Demo</span>
          <div className="map-key">
            {Object.keys(checks).map((label) => (
              <span className={label} key={label}>
                {label}
              </span>
            ))}
          </div>
          <button
            aria-expanded={expanded}
            aria-label={expanded ? 'Shrink map' : 'Expand map'}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <Shrink size={16} /> : <Expand size={16} />}
          </button>
        </div>
        <div className="map-canvas">
          {changes.map((item, i) => (
            <MapLane
              key={item.name}
              index={i}
              change={item}
              status={states[i]}
              inspect={() => select(i)}
            />
          ))}
          <button className="map-main" onClick={() => select('main')}>
            <img src={github} alt="" width="20" height="20" />
            main
          </button>
        </div>
        {expanded && (
          <div className="map-list">
            {changes.map(({ name, number, branch }, i) => (
              <button key={name} onClick={() => select(i)}>
                {name} #{number} <code>{branch}</code>
                <strong>{states[i]}</strong>
              </button>
            ))}
          </div>
        )}
        <Decision
          title={
            change
              ? change.name + ' · #' + change.number + ' · ' + states[selected]
              : selected === 'main'
                ? states.filter((s) => s === 'Verified').length + ' of 4 checks passed'
                : title
          }
          note={
            change
              ? change.branch +
                ' — ' +
                ((selected === 1 || selected === 2) && (done || running) ? note : change.note)
              : note
          }
          warning={change ? states[selected] === 'Blocked' : !done}
          checking={change ? states[selected] === 'Verifying' : running}
        >
          {done ? (
            <>
              <Next onClick={next}>Try reservations</Next>
              <button onClick={() => update('blocked')}>
                <RotateCcw size={16} />
                Replay map
              </button>
            </>
          ) : running ? (
            <button disabled>
              <LoaderCircle className="Verifying" size={16} />
              Checking changes…
            </button>
          ) : change && selected !== 1 ? (
            <Next onClick={() => select(1)}>Review Codex overlap</Next>
          ) : (
            <Next onClick={() => update('checking')}>Use one rotation path</Next>
          )}
        </Decision>
      </div>
      <p className="caption">
        Simulated checks only. Relay reports results to GitHub. Your team decides what to merge.
      </p>
    </>
  )
}

function Reservation({ step, set, next }) {
  const shared = step === 'split',
    done = step === 'handoff'
  const messages = {
    ready: [
      'Blue has the file',
      'Ask Gold to reserve the same file for a different issue. Watch what happens before Gold starts editing.',
    ],
    blocked: [
      'Reservation blocked',
      'The requests overlap. Let Gold wait, or narrow both reservations to separate functions on independent branches.',
    ],
    queued: [
      'Gold is waiting',
      'Finish Blue’s task and release the file. Relay can then grant the waiting request automatically.',
    ],
    handoff: [
      'Gold took over automatically',
      'One agent worked at a time. Gold got the file as soon as Blue released it.',
    ],
    split: [
      'Both agents can work',
      'Both chose different sections on separate branches. Relay still checks the actual changes when the pull requests arrive.',
    ],
  }
  return (
    <>
      <div className="headline">
        <h1>Two agents, one file</h1>
        <p>Can Blue and Gold change the same checkout file safely?</p>
      </div>
      <div className="stage">
        <div className="stage-bar">
          <FileCode2 size={17} /> checkout.js <span>Sample project</span>
        </div>
        <div className="pair">
          <Worker
            name="Blue"
            task="#12 · Calculate sales tax"
            state={done ? 'Released' : 'Working'}
            tone={done ? 'idle' : 'good'}
          >
            {shared ? 'checkout.js → tax()' : 'checkout.js'}
          </Worker>
          <ArrowRightLeft className="swap" size={22} />
          <Worker
            name="Gold"
            task="#13 · Update shipping costs"
            state={
              {
                ready: 'Ready',
                blocked: 'Blocked',
                queued: 'Waiting',
                handoff: 'Working',
                split: 'Working',
              }[step]
            }
            tone={shared || done ? 'good' : step === 'ready' ? 'idle' : 'attention'}
          >
            {shared ? 'checkout.js → shipping()' : 'checkout.js'}
          </Worker>
        </div>
        <Decision title={messages[step][0]} note={messages[step][1]} warning={step === 'blocked'}>
          {step === 'ready' && <Next onClick={() => set('blocked')}>Reserve for Gold</Next>}
          {step === 'blocked' && (
            <>
              <button className="primary" onClick={() => set('queued')}>
                Queue Gold
              </button>
              <button onClick={() => set('split')}>Split by function</button>
            </>
          )}
          {step === 'queued' && <Next onClick={() => set('handoff')}>Release Blue’s file</Next>}
          {(shared || done) && (
            <>
              <Next onClick={next}>Test a discount</Next>
              <button onClick={() => set('blocked')}>Try the other choice</button>
            </>
          )}
        </Decision>
      </div>
      <p className="caption">
        A reservation coordinates connected agents. It can’t prevent a local edit outside Relay.
      </p>
    </>
  )
}

function Discount({ step, set, next }) {
  const tested = step !== 'ready',
    fixed = step === 'cart' || step === 'payment'
  const discount = (amount) => amount * 0.9
  const subtotal = step === 'payment' ? 100 : discount(100)
  const total = step === 'cart' ? subtotal : discount(subtotal)
  return (
    <>
      <div className="headline">
        <h1>One discount, applied twice?</h1>
        <p>A $100 order should cost $90 after a 10% discount. Each change passes on its own.</p>
      </div>
      <div className="stage">
        <div className="stage-bar">
          <GitBranch size={17} /> Checkout test <span>Sample project</span>
        </div>
        <div className="pair">
          {['cart', 'payment'].map((file, i) => {
            const removed = fixed && step !== file
            return (
              <Worker
                key={file}
                name={i ? 'Gold' : 'Blue'}
                task={file + '.js'}
                state={removed ? 'Removed' : fixed ? 'Kept' : 'Passes alone'}
                tone={removed ? 'idle' : 'good'}
              >
                {removed ? 'No discount' : 'price × 0.90'}
              </Worker>
            )
          })}
        </div>
        <div className="receipt">
          <div>
            Cart total<strong>{tested ? '$' + subtotal : '—'}</strong>
          </div>
          <ArrowRight size={19} />
          <div>
            Final charge
            <strong className={!tested ? '' : fixed ? 'ok' : 'warn'}>
              {tested ? '$' + total : '—'}
            </strong>
          </div>
          <div>
            Expected<strong>$90</strong>
          </div>
        </div>
        <Decision
          title={
            !tested
              ? 'Relay flagged a repeated calculation'
              : fixed
                ? 'Retest passed · $90 charged'
                : 'Combined test failed · $9 short'
          }
          warning={!fixed}
          note={
            !tested
              ? 'Git can merge both files. Run the sample test to see whether the warning matters.'
              : fixed
                ? 'Only ' +
                  step +
                  '.js applies the discount. Review the corrected change before merging.'
                : 'The second discount takes another 10% off $90. Choose where to keep the discount and rerun the test.'
          }
        >
          {!tested ? (
            <Next onClick={() => set('test')}>Run combined test</Next>
          ) : fixed ? (
            <>
              <Next onClick={next}>View benchmarks</Next>
              <button onClick={() => set('test')}>Try another fix</button>
            </>
          ) : (
            <>
              <button className="primary" onClick={() => set('cart')}>
                Keep cart discount
              </button>
              <button onClick={() => set('payment')}>Keep payment discount</button>
            </>
          )}
        </Decision>
      </div>
      <p className="caption">
        This replays a test with sample values. For your own branches, run Relay’s comparison tool
        locally with your tests.
      </p>
    </>
  )
}

// Recorded totals, including cached input. See docs/testing/README.md for scope and timing.
const runs = [
  { name: 'First run', tokens: [373854, 324476], coding: [16.654, 34.119], total: [89.733, 137.271] },
  { name: 'Rerun', tokens: [335528, 311256], coding: [16.989, 16.149], total: [92.059, 111.418] },
]
function BarChart({ label, values, seconds = false }) {
  return (
    <div className="metric">
      <h2>{label}</h2>
      {values.map((v, i) => (
        <div className="row" key={i}>
          <span>{i ? 'With Relay' : 'Without Relay'}</span>
          <div className="track" aria-hidden="true">
            <div style={{ width: (100 * v) / Math.max(...values) + '%' }} />
          </div>
          <strong>{seconds ? v.toFixed(2) + ' s' : v.toLocaleString('en-US')}</strong>
        </div>
      ))}
    </div>
  )
}

function Benchmarks({ replay }) {
  const [index, select] = useState(1)
  const [adjusted, adjust] = useState(false)
  const { tokens, coding, total } = runs[index]
  const estimate = index === 1 && adjusted
  const baseline = estimate ? 297951 : tokens[0]
  const change = (tokens[1] / baseline - 1) * 100
  return (
    <>
      <div className="headline">
        <h1>What did Relay save?</h1>
        <p>
          34 real Codex sessions across two rounds on one test repository. Each round ran four scenarios
          with and without Relay.
        </p>
      </div>
      <div className="stage results">
        <div className="stage-bar">
          <ChartNoAxesColumn size={18} /> Codex benchmark
          <div className="switch">
            {runs.map(({ name }, i) => (
              <button key={name} aria-pressed={i === index} onClick={() => select(i)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="metrics">
          <BarChart
            label={estimate ? 'Estimated token comparison' : 'Total tokens, including cached input'}
            values={[baseline, tokens[1]]}
          />
          <BarChart label="Coding time in one shared file" values={coding} seconds />
          <BarChart label="All four tasks, including checks" values={total} seconds />
        </div>
        <div className="finding">
          <h2 role="status">
            {estimate ? 'Estimate · ' : ''}
            {Math.abs(change).toFixed(1)}% {change > 0 ? 'more' : 'fewer'} tokens with Relay
          </h2>
          <p>
            {estimate
              ? 'Subtracting the repeated job from the original log changes the comparison. This is an estimate, not another run.'
              : 'Relay skipped a duplicate shipping task. The extra checks still increased overall time.'}
          </p>
          {index === 1 && (
            <label>
              <input type="checkbox" checked={adjusted} onChange={(e) => adjust(e.target.checked)} />
              What if the team already avoided the duplicate task?
            </label>
          )}
        </div>
        <details>
          <summary>How we tested</summary>
          <p>
            In each round, nine sessions ran without Relay and eight with the local Relay backend. We
            tested a repeated assignment, a double discount, separate functions in one file and
            independent work. The rerun added shared sections, a repeated-calculation warning and faster
            comparison checks.
          </p>
          <p>
            Coding time covers only the shared-file task. Total time includes setup and integration
            checks. The branches were combined locally. This small experiment didn’t measure human hours,
            billing savings or hosted performance.
          </p>
        </details>
      </div>
      <div className="finish">
        <button onClick={replay}>
          <RotateCcw size={16} />
          Replay demo
        </button>
        <a className="primary" href="/">
          Get started with Relay
          <ArrowRight size={17} />
        </a>
      </div>
    </>
  )
}

function Demo() {
  const [chapter, go] = useState(0)
  const [phase, setPhase] = useState('blocked')
  useEffect(() => {
    if (phase !== 'checking') return
    const timer = setTimeout(() => setPhase('verified'), 1400)
    return () => clearTimeout(timer)
  }, [phase])
  const [replay, restart] = useState(0)
  const [reservation, reserve] = useState('ready')
  const [discount, calculate] = useState('ready')
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [chapter])
  function reset() {
    window.scrollTo(0, 0)
    setPhase('blocked')
    restart((n) => n + 1)
    reserve('ready')
    calculate('ready')
    go(0)
  }
  return (
    <>
      <header>
        <div>
          <a href="/" className="brand">
            <img src="/icon.svg" width="32" height="32" alt="" />
            Relay
          </a>
          <span className="divider" />
          <span>Interactive demo</span>
          <a href="/" className="exit">
            Exit demo
            <ArrowRight size={16} />
          </a>
        </div>
      </header>
      <main className={chapter === 0 ? 'map-page' : ''}>
        <nav aria-label="Demo sections">
          {chapters.map(([name, Icon], i) => (
            <button key={name} aria-pressed={i === chapter} onClick={() => go(i)}>
              <Icon size={17} />
              {name}
            </button>
          ))}
        </nav>
        <div className="context">
          <span>
            <span className="dot" />
            {chapter === 3 ? 'Measured results' : 'Simulated agents · No GitHub access'}
          </span>
          {chapter !== 3 && (
            <button onClick={reset}>
              <RotateCcw size={15} />
              Restart
            </button>
          )}
        </div>
        {chapter === 0 && <AgentMap key={replay} phase={phase} set={setPhase} next={() => go(1)} />}
        {chapter === 1 && <Reservation step={reservation} set={reserve} next={() => go(2)} />}
        {chapter === 2 && <Discount step={discount} set={calculate} next={() => go(3)} />}
        {chapter === 3 && <Benchmarks replay={reset} />}
        {chapter !== 3 && (
          <a className="start" href="/">
            Ready to use your own project?{' '}
            <b>
              Open Relay <ArrowRight size={15} />
            </b>
          </a>
        )}
      </main>
    </>
  )
}

createRoot(document.getElementById('root')).render(<Demo />)
