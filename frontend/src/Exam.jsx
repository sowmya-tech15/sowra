import { useState } from 'react'
import Waiting from './Waiting'

const LEVELS = [
  ['easy', 'Easy', 'Basic facts and definitions'],
  ['medium', 'Medium', 'Practical, everyday use'],
  ['hard', 'Hard', 'Tricky scenarios and edge cases'],
]

export default function Exam({ API, analysisId, onBack, onDone }) {
  const [stage, setStage] = useState('pick')
  const [lv, setLv] = useState('medium')
  const [topic, setTopic] = useState('')
  const [err, setErr] = useState('')
  const [exam, setExam] = useState(null)
  const [i, setI] = useState(0)
  const [ans, setAns] = useState([])
  const [res, setRes] = useState(null)

  const load = async (level) => {
    setLv(level); setStage('loading'); setErr('')
    try {
      const r = await fetch(`${API}/api/exam/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ analysisId, level, topic }), signal: AbortSignal.timeout(100000) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || r.status)
      setExam(j); setAns([]); setI(0); setStage('q')
    } catch (e) { setErr(String(e.message)); setStage('error') }
  }

  const pick = (k) => setAns((a) => { const b = [...a]; b[i] = k; return b })
  const submit = async () => {
    setStage('loading')
    try {
      const r = await fetch(`${API}/api/exam/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId: exam.examId, answers: ans }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || r.status)
      setRes(j); if (j.final !== null) onDone(j.final); setStage('result')
    } catch (e) { setErr(String(e.message)); setStage('error') }
  }

  if (stage === 'pick') return (
    <div className="card narrow">
      <h2>Choose the difficulty</h2>
      <p className="qline">“A resume claims. An exam proves.”</p>
      <ul className="exinfo">
        <li>10 multiple-choice questions, built from this resume and the job</li>
        <li>Technical resumes also get short code questions</li>
        <li>Correct answers stay on the server, so no peeking</li>
        <li>Your result updates the SOWRA Score and shows Claim vs Reality</li>
      </ul>
      <p className="mut" style={{ margin: '0 0 6px', fontSize: 13 }}>Optional: type any topic to practise, for example Patient care, Java OOP or Classroom management. Leave it empty to test the job role.</p>
      <input className="jd one" style={{ marginTop: 0, marginBottom: 12, width: '100%' }} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic (optional)" />
      {LEVELS.map(([k, t, d]) => <button key={k} className="optb" onClick={() => load(k)}><b>{t}</b><br /><span className="mut">{d}</span></button>)}
      <div className="btns"><button className="ghost" onClick={onBack}>← Back to results</button></div>
    </div>
  )
  if (stage === 'loading') return <Waiting title="Preparing your exam..." stages={['Reading the role and topic...', 'Choosing what to test...', 'Writing the questions...', 'Checking every answer key...', 'Almost ready...']} note="This can take up to a minute when Google is busy." />
  if (stage === 'error') return <div className="card narrow"><h2>Could not continue</h2><p className="err">{err}</p><div className="btns"><button onClick={() => load(lv)}>↻ Try again</button><button className="ghost" onClick={onBack}>Back to results</button></div></div>

  if (stage === 'q') {
    const q = exam.questions[i], last = i === exam.questions.length - 1
    return (
      <div className="card narrow">
        <p className="mut" style={{ marginTop: 0 }}>{lv.toUpperCase()} · Question {i + 1} of {exam.questions.length}</p>
        <div className="scan"><i style={{ width: `${((i + 1) / exam.questions.length) * 100}%` }} /></div>
        <h2 className="qtxt" style={{ marginTop: 18 }}>{q.q}</h2>
        {q.options.map((o, k) => <button key={k} className={ans[i] === k ? 'optb on' : 'optb'} onClick={() => pick(k)}>{String.fromCharCode(65 + k)}. {o}</button>)}
        <div className="btns">
          <button className="ghost" onClick={onBack}>Quit</button>
          <button disabled={ans[i] === undefined} style={{ opacity: ans[i] === undefined ? .5 : 1 }} onClick={() => (last ? submit() : setI(i + 1))}>{last ? 'Finish' : 'Next →'}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="res">
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>🎯 Exam result</h2>
        <div className="big">{res.correct}/{res.total}</div>
        <p>{res.pct}% on {lv} difficulty · Knowledge level: <b>{res.level}</b></p>
        {res.final !== null ? <p className="mut">New SOWRA Score (resume 30%, job fit 30%, exam 40%): <b>{res.final}</b></p> : <p className="mut">Topic practice: this does not change your SOWRA Score.</p>}
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <h2>{res.claim.length ? '⚖️ Claim vs Reality' : '📚 Topic practice'}</h2>
        <p className="mut" style={{ marginTop: 0 }}>{res.claim.length ? 'Blue = what the resume claims for this role. Pink = what the exam proved.' : 'Your score above shows how well you know this topic. Review the answers below.'}</p>
        {res.claim.map((c) => (
          <div className="cmp" key={c.skill}>
            <div className="t"><span>{c.skill}</span><b>{c.claimed}% → {c.proven}%</b></div>
            <div className="bar2"><i style={{ width: `${c.claimed}%`, background: '#38bdf8' }} /></div>
            <div className="bar2"><i style={{ width: `${c.proven}%`, background: '#ec4899' }} /></div>
          </div>
        ))}
        <p className="insight">{res.weak.length ? <>📚 Practise these first: <b>{res.weak.join(', ')}</b></> : '✅ The resume claims hold up well in the exam.'}</p>
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <h2>🔎 Review</h2>
        {res.review.map((x, k) => (
          <details key={k} className={x.ok ? 'rev ok' : 'rev bad'}>
            <summary>{k + 1}. {x.q}</summary>
            <p style={{ margin: '6px 0 0' }}>Your answer: <b>{x.picked >= 0 ? x.options[x.picked] : 'none'}</b></p>
            {!x.ok && <p style={{ margin: '4px 0 0' }}>Correct answer: <b>{x.options[x.correct]}</b></p>}
            <p className="mut" style={{ margin: '4px 0 0' }}>{x.why}</p>
          </details>
        ))}
      </div>
      <div style={{ textAlign: 'center', margin: '18px 0' }}><button onClick={onBack}>← Back to results</button></div>
    </div>
  )
}
