import { useState } from 'react'
import { motion } from 'framer-motion'

const ICONS = ['🎯', '📈', '✍️', '🏆', '🔍', '💡']

export default function Extras({ data, mode, onExam, onImprove }) {
  const [tab, setTab] = useState(null)
  const [done, setDone] = useState([])
  if (!data.id || data.basic) return (
    <div className="card" style={{ marginTop: 18, textAlign: 'center' }}>
      <h2>🗺 Roadmap, tips, questions and exam</h2>
      <p className="mut" style={{ margin: 0 }}>These need the AI analysis, which was not available this time. Please try again in a minute.</p>
    </div>
  )
  const emp = mode === 'employer'
  const road = data.roadmap || [], tips = data.tips || [], qa = data.interview || []
  const ranges = []
  road.reduce((acc, s) => { const w = +s.weeks || 1; ranges.push([acc + 1, acc + w]); return acc + w }, 0)
  const cur = road.findIndex((_, k) => !done.includes(k))
  const toggle = (k) => setDone((d) => (d.includes(k) ? d.filter((x) => x !== k) : [...d, k]))
  const pct = road.length ? Math.round((done.length / road.length) * 100) : 0

  const CTAS = [
    ['tips', '✍️', 'Make your resume stronger', '“A great resume is edited, not written.”', 'See the tips →'],
    ['road', '🗺', 'See your complete roadmap', '“Every skill is built one small step at a time.”', 'Open the roadmap →'],
    ['qa', '🎤', emp ? 'Viva questions to ask' : 'Practise interview questions', '“Prepared answers turn nerves into confidence.”', 'Open the questions →'],
    ['exam', '📝', 'Prove your skills', '“A resume claims. An exam proves.”', 'Start the exam →'],
  ]
  const go = (k) => (k === 'exam' ? onExam() : setTab(tab === k ? null : k))

  return (
    <>
      <div className="ctas">
        {CTAS.map(([k, ic, t, q, b], i) => (
          <motion.button key={k} className={tab === k ? 'cta on' : 'cta'} onClick={() => go(k)}
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1 + i * .12 }} whileHover={{ y: -4 }}>
            <span className="cic">{ic}</span>
            <b>{t}</b>
            <em>{q}</em>
            <span className="cgo">{b}</span>
          </motion.button>
        ))}
      </div>

      {tab && (
        <motion.div className="card" style={{ marginTop: 18 }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <div style={{ textAlign: 'right' }}><button className="ghost" style={{ padding: '6px 14px' }} onClick={() => setTab(null)}>✕ Close</button></div>

          {tab === 'tips' && (
            <>
              <h2>✍️ Make your resume stronger</h2>
              <div className="tipgrid">
                {tips.map((t, k) => (
                  <motion.div className="tip" key={k} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * .1 }}>
                    <span className="tic">{ICONS[k % ICONS.length]}</span>
                    <div><small className="mut">Tip {k + 1}</small><p>{t}</p></div>
                  </motion.div>
                ))}
              </div>
              <div className="next">
                <button onClick={onImprove}>✨ Generate my improved resume</button>{' '}
                <button className="ghost" onClick={() => setTab('road')}>Next: see the complete roadmap →</button>
              </div>
            </>
          )}

          {tab === 'road' && (
            <>
              <h2>🗺 Your journey to job-ready</h2>
              <p className="mut" style={{ marginTop: 0 }}>{road.length} steps · about {ranges.length ? ranges[ranges.length - 1][1] : 0} weeks. Tap a circle when you finish a step.</p>
              <div className="scan"><i style={{ width: `${pct}%`, transition: 'width .6s' }} /></div>
              <p className="mut" style={{ margin: '6px 0 0', fontSize: 13 }}>{done.length} of {road.length} steps done</p>
              <div className="journey">
                <div className="jline" />
                <div className="jstart">📍 You are here</div>
                {road.map((s, k) => (
                  <motion.div key={k} className={`jstep ${k % 2 ? 'r' : 'l'}${done.includes(k) ? ' done' : ''}${k === cur ? ' cur' : ''}`} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .2 + k * .18 }}>
                    <button className="jnode" onClick={() => toggle(k)} aria-label={`Mark step ${k + 1} done`}>{done.includes(k) ? '✓' : k + 1}</button>
                    <div className="jcard">
                      <div className="ptitle"><span>{s.step}</span><span className="wk">Weeks {ranges[k][0]}–{ranges[k][1]}</span></div>
                      <p className="mut" style={{ margin: '4px 0 0', fontSize: 14 }}>{s.why}</p>
                    </div>
                  </motion.div>
                ))}
                <div className={done.length === road.length && road.length ? 'jgoal win' : 'jgoal'}>🏆 Job-ready</div>
              </div>
              <div className="next"><button onClick={() => setTab('qa')}>Next: practise the interview questions →</button></div>
            </>
          )}

          {tab === 'qa' && (
            <>
              <h2>🎤 {emp ? 'Viva questions with ideal answers' : 'Interview questions to prepare'}</h2>
              <p className="mut" style={{ marginTop: 0 }}>{emp ? 'Ask these in the interview. Tap a question to see a good answer.' : 'Tap a question to see a good answer.'}</p>
              {qa.map((x, k) => (
                <details key={k}><summary>{k + 1}. {x.q}</summary><p className="mut" style={{ margin: '6px 0 0' }}>{x.a}</p></details>
              ))}
              <div className="next"><button onClick={onExam}>Next: take the exam →</button></div>
            </>
          )}
        </motion.div>
      )}
    </>
  )
}
