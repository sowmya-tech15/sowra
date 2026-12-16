import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const TIPS = [
  'Recruiters skim first. Put your strongest proof near the top of the resume.',
  'Numbers beat adjectives. “Cut load time by 30%” says more than “fast”.',
  'Start every bullet with an action verb: built, led, reduced, taught.',
  'Copy the exact skill words from the job description into your skills section.',
  'Keep one master resume, then tailor a copy for each job.',
  'In interviews, tell a story: situation, action, result.',
  'Side projects count. Add a link so people can see them.',
  'Every missing skill is a future strength, still loading.',
]

export default function Waiting({ title, stages = [], note }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length))
  const [s, setS] = useState(0)
  useEffect(() => {
    const a = setInterval(() => setI((v) => (v + 1) % TIPS.length), 4000)
    const b = setInterval(() => setS((v) => Math.min(v + 1, Math.max(stages.length - 1, 0))), 3500)
    return () => { clearInterval(a); clearInterval(b) }
  }, [stages.length])

  return (
    <div className="card narrow wait">
      <div className="dna" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <h2 style={{ textAlign: 'center' }}>{title}</h2>
      <p className="mut" style={{ textAlign: 'center', minHeight: 22, margin: '0 0 12px' }}>{stages[s]}</p>
      <div className="scan"><i className="indet" /></div>
      <div className="tipbox">
        <small>While you wait</small>
        <button type="button" className="ghost" style={{ float: 'right', padding: '2px 10px', fontSize: 12 }} onClick={() => setI((v) => (v + 1) % TIPS.length)}>Next tip →</button>
        <AnimatePresence mode="wait">
          <motion.p key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: .35 }}>{TIPS[i]}</motion.p>
        </AnimatePresence>
      </div>
      {note && <p className="mut" style={{ fontSize: 12, margin: '12px 0 0', textAlign: 'center' }}>{note}</p>}
    </div>
  )
}
