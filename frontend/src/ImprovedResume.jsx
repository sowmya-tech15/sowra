import { useEffect, useRef, useState } from 'react'
import Waiting from './Waiting'

const hl = (t) => String(t).split(/(\[add number\])/).map((p, i) => (p === '[add number]' ? <mark key={i}>{p}</mark> : p))

export default function ImprovedResume({ API, analysisId, onBack }) {
  const [stage, setStage] = useState('loading')
  const [err, setErr] = useState('')
  const [r, setR] = useState(null)
  const sheet = useRef(null)

  const load = async () => {
    setStage('loading'); setErr('')
    try {
      const res = await fetch(`${API}/api/resume/improve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ analysisId }), signal: AbortSignal.timeout(100000) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error || res.status)
      setR(j); setStage('ready')
    } catch (e) { setErr(String(e.message)); setStage('error') }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [])

  const toDoc = () => {
    const html = `<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;font-size:11pt}h1{font-size:20pt;margin:0}h2{font-size:11pt;border-bottom:1px solid #999;text-transform:uppercase;margin:12pt 0 4pt}ul{margin:2pt 0}</style></head><body>${sheet.current.innerHTML}</body></html>`
    const url = URL.createObjectURL(new Blob(['\ufeff', html], { type: 'application/msword' }))
    const a = document.createElement('a')
    a.href = url; a.download = 'Improved_Resume.doc'; a.click()
    URL.revokeObjectURL(url)
  }

  if (stage === 'loading') return <Waiting title="Rewriting your resume..." stages={['Reading your resume...', 'Applying the tips...', 'Choosing strong action words...', 'Making it ATS-friendly...', 'Almost ready...']} note="This can take up to a minute when Google is busy." />
  if (stage === 'error') return <div className="card narrow"><h2>Could not continue</h2><p className="err">{err}</p><div className="btns"><button onClick={load}>↻ Try again</button><button className="ghost" onClick={onBack}>Back to results</button></div></div>

  return (
    <div className="res">
      <div className="card" style={{ textAlign: 'center' }}>
        <h2>✨ Your improved resume</h2>
        <p className="mut" style={{ margin: 0 }}>Click any text to edit it. Yellow <mark style={{ background: '#fde68a', borderRadius: 3, padding: '0 3px' }}>[add number]</mark> marks show where a real number would make it stronger. Replace it with your true number or delete it. Add your email and phone on the second line.</p>
        <div className="rbar">
          <button onClick={() => window.print()}>⬇ Download PDF</button>
          <button className="ghost" onClick={toDoc}>⬇ Download Word</button>
          <button className="ghost" onClick={onBack}>← Back to results</button>
        </div>
        <p className="mut" style={{ margin: 0, fontSize: 12 }}>For PDF, choose “Save as PDF” in the print window.</p>
      </div>

      <div className="rsheet" ref={sheet} contentEditable suppressContentEditableWarning>
        <h1>{r.name}</h1>
        <p className="rt">{r.title}</p>
        <p>Your email | Your phone{r.location ? ` | ${r.location}` : ''}</p>
        {r.summary && (<><h2>Professional Summary</h2><p>{hl(r.summary)}</p></>)}
        {(r.skills || []).length > 0 && (<><h2>Technical Skills</h2>{r.skills.map((g, i) => <p key={i}><b>{g.group}:</b> {(g.items || []).join(', ')}</p>)}</>)}
        {(r.experience || []).length > 0 && (<><h2>Professional Experience</h2>{r.experience.map((e, i) => (
          <div key={i}>
            <p className="rrow"><b>{e.role}{e.company ? `, ${e.company}` : ''}</b><span>{e.dates}</span></p>
            <ul>{(e.bullets || []).map((b, k) => <li key={k}>{hl(b)}</li>)}</ul>
          </div>
        ))}</>)}
        {(r.projects || []).length > 0 && (<><h2>Projects</h2>{r.projects.map((p, i) => (
          <div key={i}>
            <p className="rrow"><b>{p.name}</b><span>{p.dates}</span></p>
            <ul>{(p.bullets || []).map((b, k) => <li key={k}>{hl(b)}</li>)}</ul>
          </div>
        ))}</>)}
        {(r.education || []).length > 0 && (<><h2>Education</h2>{r.education.map((e, i) => <p key={i} className="rrow"><span><b>{e.degree}</b>{e.school ? `, ${e.school}` : ''}</span><span>{e.year}</span></p>)}</>)}
        {(r.extras || []).length > 0 && (<><h2>Certifications and Achievements</h2><ul>{r.extras.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
      </div>
    </div>
  )
}
