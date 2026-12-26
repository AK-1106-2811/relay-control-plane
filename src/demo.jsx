import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowRightLeft,
  Bot,
  ChartNoAxesColumn,
  Check,
  CircleAlert,
  FileCode2,
  GitCompare,
  GitBranch,
  GitMerge,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import './demo.css'

const chapters = [
  ['Branch flow', GitMerge],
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

function Decision({ title, note, warning, children }) {
  const Icon = warning ? CircleAlert : ShieldCheck
  return (
    <div className="decision">
      <div className="message" role="status">
        <Icon className={warning ? 'warn' : 'ok'} size={23} />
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

const branches = [
  ['Search', '#3cdbcd'],
  ['Cart', '#9c92ff'],
  ['Blue', '#5bb8ff'],
  ['Gold', '#ffbf57'],
  ['Receipts', '#f58fc4'],
  ['Tests', '#b6e573'],
]

function BranchFlow({ keep, set, next }) {
  const status = keep ? 'Checks passed' : 'Needs attention'
  return (
    <>
      <div className="headline">
        <h1>Six branches, one review</h1>
        <p>Follow six proposed changes to main. Two agents picked the same issue.</p>
      </div>
      <div className="stage">
        <div className={'flow' + (keep ? ' cleared' : '')}>
          <div className="flow-bar">
            <GitBranch size={16} /> storefront
            <strong role="status">
              {keep ? <Check size={16} /> : <TriangleAlert size={16} />}
              {status}
            </strong>
          </div>
          <div className="flow-map" key={keep}>
            <div className="lanes">
              {branches.map(([name, color], i) => {
                const duplicate = name === 'Blue' || name === 'Gold'
                const removed = duplicate && keep && name !== keep
                const y = 20 + i * 40
                const start = 13 + (i % 3) * 8
                const path = `M 0 ${y} H ${start} C ${start + 31} ${y}, 52 120, 88 120 H 100`
                return (
                  <div
                    key={name}
                    className={'lane' + (removed ? ' withdrawn' : '')}
                    style={{ '--lane': color, '--delay': i * 90 + 'ms' }}
                  >
                    <span className="lane-label">
                      {duplicate ? <Bot size={17} /> : <GitBranch size={16} />}
                      {name}
                      {duplicate && <small>{removed ? 'Closed' : '#18'}</small>}
                    </span>
                    <div className="rail">
                      <svg viewBox="0 0 100 240" preserveAspectRatio="none" aria-hidden="true">
                        <path d={path} />
                        {!removed && <path d={path} className="signal" />}
                      </svg>
                      <i style={{ marginLeft: start + '%' }} />
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="gate" aria-hidden="true">
              {keep ? <Check /> : <TriangleAlert />}
            </div>
            <div className="trunk" aria-hidden="true" />
            <code className="target">
              <GitMerge size={16} />
              main
            </code>
          </div>
        </div>
        <Decision
          warning={!keep}
          title={keep ? 'Five branches ready for review' : 'Blue and Gold both claimed #18'}
          note={
            keep
              ? keep + ' keeps the shipping fix. The duplicate branch is closed in this simulation.'
              : 'Both changes add the same shipping fee. Choose one to keep and rerun the checks.'
          }
        >
          {keep ? (
            <>
              <Next onClick={next}>Try reservations</Next>
              <button onClick={() => set(null)}>
                <RotateCcw size={16} />
                Replay branches
              </button>
            </>
          ) : (
            ['Blue', 'Gold'].map((name) => (
              <button className={name === 'Blue' ? 'primary' : ''} key={name} onClick={() => set(name)}>
                Keep {name}
              </button>
            ))
          )}
        </Decision>
      </div>
      <p className="caption">
        Simulated review only. Relay reports checks to GitHub. Your team decides what to merge.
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
  const [keep, choose] = useState(null)
  const [replay, restart] = useState(0)
  const [reservation, reserve] = useState('ready')
  const [discount, calculate] = useState('ready')
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [chapter])
  function reset() {
    window.scrollTo(0, 0)
    choose(null)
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
      <main>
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
        {chapter === 0 && <BranchFlow key={replay} keep={keep} set={choose} next={() => go(1)} />}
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
