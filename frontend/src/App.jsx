import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, animate } from 'framer-motion'
import { UploadCloud, Play, CheckCircle2, Loader2 } from 'lucide-react'
import * as pdfjs from 'pdfjs-dist'
import mammoth from 'mammoth'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import './App.css'
import Extras from './Extras'
import Exam from './Exam'
import Tesseract from 'tesseract.js'
import ImprovedResume from './ImprovedResume'
import Waiting from './Waiting'
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const GEMINI_KEY = import.meta.env.VITE_GEMINI_KEY
const API = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? '' : 'http://localhost:5000')
const MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash']

// Basic mode only (used when AI is not available)
const GENOME = {

  'Patient Care': [
    'patient',
    'nurse',
    'clinical',
    'care',
    'hospital',
    'triage',
    'icu'
  ],

  Teaching: [
    'teacher',
    'lecturer',
    'student',
    'curriculum',
    'education'
  ],

  Leadership: [
    'leadership',
    'manager',
    'head',
    'team'
  ],

  Communication: [
    'communication',
    'counselling',
    'presentation',
    'training'
  ],

  Technology: [
    'python',
    'java',
    'react',
    'sql',
    'node'
  ],

  Business: [
    'sales',
    'marketing',
    'customer',
    'finance'
  ]
}
const ROLES = {
  Programming: 'Software Developer', 'AI & ML': 'ML / Data Associate', Web: 'Web Developer',
  Database: 'Database Associate', Leadership: 'Lecturer / Team Lead', Tools: 'Technical Support Associate',
}
const SUGGEST = ['git', 'github', 'react', 'django', 'tensorflow', 'docker', 'aws', 'deep learning']
const QUOTES = [
  ['A resume tells your story. Your DNA proves it.', 'Sowra'],
  ['Skills don’t lie. Claims do.', 'Sowra'],
  ['Every missing skill is a future strength, still loading.', 'Sowmya'],
  ['Beyond marks, beyond words, real talent shows in what you build.', 'Sowmya'],
]
const DEMO = `Sowmya. Skills: Python, Java, C++, SQL, HTML, CSS, Machine Learning, Data Structures, Git, GitHub.
Experience: Lecturer teaching programming, mentored students, head of department. Projects: Resume Analyzer, Stock Price Prediction. Education: M.Tech, B.Tech. ` + 'x'.repeat(1500)
const STEPS = ['Skills mapped', 'Experience traced', 'Projects spotted', 'Building your Talent Genome...']
const STOP = new Set('the and for with you your are will our this that from have has not but all can any who job role work team years year experience ability skills skill strong good great knowledge understanding required preferred responsibilities candidate looking must should well able including such using use also more other than into out per etc key description perform conduct follow ensure provide support maintain manage develop relevant'.split(' '))

const has = (t, k) => new RegExp(`(^|[^a-z])${k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([^a-z]|$)`).test(t)

async function callGemini(prompt) {
  let last = ''
  for (const m of MODELS) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 30000)
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }),
      })
      if (res.ok) {
        const text = (await res.json()).candidates[0].content.parts[0].text
        return JSON.parse(text.replace(/```json|```/g, '').trim())
      }
      last = `${m}: ${res.status} ${(await res.text()).slice(0, 120)}`
      if (![404, 429, 500, 503].includes(res.status)) break
    } catch (e) {
      last = `${m}: ${e.name === 'AbortError' ? 'timed out' : e.message}`
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(last)
}

async function aiProfile(resume) {
  const prompt = `You are an expert recruiter analysing a resume from ANY profession (not only IT).
Return ONLY JSON in exactly this shape:
{"field":"main profession in 3-6 words","resumeScore":0,"categories":[{"name":"","score":0}],"skills":[""],"toLearn":[""],"roles":[""],"summary":"one short sentence"}
Rules:
- categories: 5 or 6 skill areas chosen to fit THIS resume (examples: Teaching, Programming, Patient Care, Design, Sales, Leadership). Names are 1-2 words.
- score is 0-100 and reflects the strength shown by evidence in the resume.
- resumeScore is 0-100 for overall resume quality (structure, clarity, completeness).
- skills: skills actually present in the resume, max 14, short. Do not invent skills.
- toLearn: 5 skills worth learning next for this person's field.
- roles: 2 suitable job titles.
RESUME:
${resume.slice(0, 7000)}`
  const o = await callGemini(prompt)
  if (!Array.isArray(o.categories) || o.categories.length < 3) throw new Error('Unexpected AI response')
  return o
}

async function aiMatch(resume, jd) {
  const prompt = `You are an expert recruiter. Compare the resume with the job description. The job can be in ANY field, not only software.
Return ONLY JSON: {"jobTitle":"","matched":["skills or qualifications the job needs that the resume shows"],"missing":["skills or qualifications the job needs that the resume does NOT show"],"score":0,"summary":"one short sentence"}
score is 0-100. Keep each item short (1-3 words).
RESUME:
${resume.slice(0, 6000)}
JOB DESCRIPTION:
${jd.slice(0, 4000)}`
  const o = await callGemini(prompt)
  return { have: o.matched || [], miss: o.missing || [], score: Math.round(o.score) || 0, title: o.jobTitle, summary: o.summary, ai: true }
}

function keywordMatch(resume, jd) {
  const r = resume.toLowerCase(), count = {}
  jd.toLowerCase().match(/[a-z][a-z+#]{2,}/g)?.forEach((w) => { if (!STOP.has(w)) count[w] = (count[w] || 0) + 1 })
  const need = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 15)
  if (!need.length) return null
  const have = need.filter((k) => has(r, k))
  return { have, miss: need.filter((k) => !have.includes(k)), score: Math.round((have.length / need.length) * 100), ai: false }
}

async function smartMatch(resume, jd) {
  if (GEMINI_KEY) { try { return await aiMatch(resume, jd) } catch (e) { console.error('Job match AI failed:', e) } }
  return keywordMatch(resume, jd)
}

function analyze(raw, profile) {
  const t = raw.toLowerCase()
  const sections = ['experience', 'project', 'education', 'skill', 'intern', 'certif'].filter((s) => t.includes(s)).length
  const localResume = (n) => Math.min(98, 20 + n * 3 + sections * 6 + (t.length > 1500 ? 8 : 0))
  let genome, found, missing, roles, field = '', summary = '', resume

  if (profile) {
    genome = profile.categories.slice(0, 6).map((c) => ({ name: c.name, value: Math.max(5, Math.min(98, Math.round(c.score) || 5)) }))
    found = (profile.skills || []).slice(0, 16)
    missing = (profile.toLearn || []).slice(0, 6)
    roles = (profile.roles || []).slice(0, 2)
    field = profile.field || ''
    summary = profile.summary || ''
    resume = Number.isFinite(profile.resumeScore) ? Math.round(profile.resumeScore) : localResume(found.length)
  } else {
    const f = new Set()
    genome = Object.entries(GENOME).map(([name, ks]) => {
      const hit = ks.filter((k) => has(t, k))
      hit.forEach((h) => f.add(h))
      return { name, value: hit.length ? Math.min(98, 18 + hit.length * 14) : 6 }
    })
    found = [...f]
    missing = SUGGEST.filter((k) => !has(t, k)).slice(0, 6)
    const s = [...genome].sort((a, b) => b.value - a.value)
    roles = found.length ? s.slice(0, 2).map((g) => ROLES[g.name]) : []
    resume = localResume(found.length)
  }

  const sorted = [...genome].sort((a, b) => b.value - a.value)
  const depth = Math.round(genome.reduce((a, g) => a + g.value, 0) / genome.length)
  const top3 = sorted.slice(0, 3)
  const match = Math.round(top3.reduce((a, g) => a + g.value, 0) / top3.length * 0.9)
  const final = Math.round(resume * 0.35 + match * 0.35 + depth * 0.3)
  return { genome, found, missing, roles, field, summary, final, basic: !profile, scores: [['Resume', resume, '--a'], ['Role Fit', match, '--b'], ['Skill Depth', depth, '--c'], ['SOWRA Score', final, '--g']] }
}

const verdictOf = (d) => {
  if (d.jm) return d.jm.score >= 75 ? 'Strong Fit ✅' : d.jm.score >= 60 ? 'Good Fit 👍' : d.jm.score >= 40 ? 'Partial Fit 🌗' : 'Not a Fit Yet 🌱'
  return d.final >= 60 ? 'Strong Profile ✅' : 'Growing Talent 🌱'
}

const looksLikeResume = (t) => {
  const x = t.toLowerCase()
  return ['experience', 'education', 'skills', 'projects', 'summary', 'objective', 'internship', 'certification', 'degree'].filter((w) => x.includes(w)).length >= 2
}

function Particles() {
  const ref = useRef()
  useEffect(() => {
    const c = ref.current, x = c.getContext('2d'); let raf, mx = -999, my = -999
    const fit = () => { c.width = innerWidth; c.height = innerHeight }; fit()
    const P = Array.from({ length: 80 }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, vx: Math.random() - .5, vy: Math.random() - .5 }))
    const mv = (e) => { mx = e.clientX; my = e.clientY }
    addEventListener('pointermove', mv); addEventListener('resize', fit)
    const loop = () => {
      x.clearRect(0, 0, c.width, c.height)
      P.forEach((p, i) => {
        p.x += p.vx * .5; p.y += p.vy * .5
        if (p.x < 0 || p.x > c.width) p.vx *= -1
        if (p.y < 0 || p.y > c.height) p.vy *= -1
        const d = Math.hypot(p.x - mx, p.y - my); if (d < 140) { p.x += (p.x - mx) / d * 1.5; p.y += (p.y - my) / d * 1.5 }
        x.fillStyle = '#38bdf8'; x.globalAlpha = .7; x.beginPath(); x.arc(p.x, p.y, 1.6, 0, 7); x.fill()
        for (let j = i + 1; j < P.length; j++) {
          const q = P[j], e = Math.hypot(p.x - q.x, p.y - q.y)
          if (e < 120) { x.globalAlpha = (1 - e / 120) * .25; x.strokeStyle = '#f472b6'; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y); x.stroke() }
        }
      })
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', mv); removeEventListener('resize', fit) }
  }, [])
  return <canvas ref={ref} className="bgc" />
}

function Helix() {
  const ref = useRef()
  useEffect(() => {
    const c = ref.current, x = c.getContext('2d'); let t = 0, raf
    const loop = () => {
      const W = c.width, H = c.height; x.clearRect(0, 0, W, H); t += .025
      for (let i = 0; i < 26; i++) {
        const y = 30 + i * (H - 60) / 25, ph = t + i * .45, s = Math.sin(ph) * 95, z = Math.cos(ph)
        x.globalAlpha = .35; x.strokeStyle = '#f472b6'; x.beginPath(); x.moveTo(W / 2 + s, y); x.lineTo(W / 2 - s, y); x.stroke()
        x.globalAlpha = 1; x.shadowBlur = 16
        x.fillStyle = x.shadowColor = '#38bdf8'; x.beginPath(); x.arc(W / 2 + s, y, 6 + z * 3, 0, 7); x.fill()
        x.fillStyle = x.shadowColor = '#f472b6'; x.beginPath(); x.arc(W / 2 - s, y, 6 - z * 3, 0, 7); x.fill()
      }
      x.shadowBlur = 25; x.font = '900 96px system-ui'; x.textAlign = 'center'
      const gr = x.createLinearGradient(W / 2 - 30, 0, W / 2 + 30, 0)
      gr.addColorStop(0, '#0ea5e9'); gr.addColorStop(1, '#ec4899')
      x.fillStyle = gr; x.fillText('S', W / 2, H / 2 + 32); x.shadowBlur = 0
      raf = requestAnimationFrame(loop)
    }
    loop(); return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} width={360} height={460} className="helix" />
}

function Quotes() {
  const [i, setI] = useState(0)
  useEffect(() => { const id = setInterval(() => setI((v) => (v + 1) % QUOTES.length), 5200); return () => clearInterval(id) }, [])
  return (
    <div className="q">
      <AnimatePresence mode="wait">
        <motion.div key={i} initial={{ opacity: 0, filter: 'blur(8px)', y: 14 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} exit={{ opacity: 0, filter: 'blur(8px)' }} transition={{ duration: .6 }}>
          <p className="qt">{QUOTES[i][0]}</p><p className="qa">— {QUOTES[i][1]}</p>
        </motion.div>
      </AnimatePresence>
      <div className="dots">{QUOTES.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
    </div>
  )
}

function Ring({ label, value, color, delay }) {
  const [n, setN] = useState(0)
  useEffect(() => { const a = animate(0, value, { duration: 1.8, delay, onUpdate: (v) => setN(Math.round(v)) }); return () => a.stop() }, [value, delay])
  return (
    <div className="ring">
      <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" className="tr" />
        <motion.circle cx="60" cy="60" r="50" className="vl" style={{ stroke: `var(${color})` }} strokeDasharray="314" initial={{ strokeDashoffset: 314 }} animate={{ strokeDashoffset: 314 * (1 - value / 100) }} transition={{ duration: 1.8, delay }} />
      </svg>
      <b>{n}</b><small>{label}</small>
    </div>
  )
}

export default function App() {
  const [phase, setPhase] = useState('home')
  const [step, setStep] = useState(0)
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [mode, setMode] = useState('candidate')
  const [job, setJob] = useState('')
  const [role, setRole] = useState('')
  const [industry, setIndustry] = useState('')
   const [lastText, setLastText] = useState('')
  
  const fileRef = useRef()
    useEffect(() => { fetch(`${API}/api/health`).catch(() => {}) }, [])
    const [examOn, setExamOn] = useState(false)
    const [improveOn, setImproveOn] = useState(false)
    const [practiceMode, setPracticeMode] = useState('')
const [practiceRole, setPracticeRole] = useState('')
const [practiceTopic, setPracticeTopic] = useState('')
const [practiceDifficulty, setPracticeDifficulty] = useState('medium')

  const analyzeAll = async (text) => {
    try {
      const res = await fetch(`${API}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeText: text, jobText: job, role, industry }),
        signal: AbortSignal.timeout(95000),
      })
      if (!res.ok) throw new Error((await res.json()).error || res.status)
      return { ...(await res.json()), note: '' }
    } catch (e) {
      console.error(e)
      const d = analyze(text, null)
      const jm = job.trim() ? keywordMatch(text, job) : null
      if (jm) d.scores[1] = ['Job Match', jm.score, '--b']
      return { ...d, jm, marketRoles: [], note: `Server or AI unavailable (${String(e.message).slice(0, 120)}). Showing basic mode.` }
    }
  }

   const basicResult = (text) => {
    const d = analyze(text, null)
    const jm = job.trim() ? keywordMatch(text, job) : null
    if (jm) d.scores[1] = ['Job Match', jm.score, '--b']
    return { ...d, jm, marketRoles: [], note: '' }
  }

  const run = async (text) => {
    setErr(''); setPhase('scan'); setExamOn(false); setLastText(text)
    try {
      const [res] = await Promise.all([analyzeAll(text), new Promise((r) => setTimeout(r, 2500))])
      setData(res); setPhase('result')
    } catch (e) {
      console.error(e)
      setErr('Something went wrong while analysing. Please try again.')
      setPhase('home')
    }
  }

  const readFile = async (f) => {
  const name = f.name.toLowerCase()

  if (name.endsWith('.pdf')) {
    const pdf = await pdfjs.getDocument({
      data: await f.arrayBuffer()
    }).promise

    let text = ''

    for (let p = 1; p <= pdf.numPages; p++) {
      text += (
        await (
          await pdf.getPage(p)
        ).getTextContent()
      ).items.map(i => i.str).join(' ') + ' '
    }

    return text
  }

  if (name.endsWith('.docx')) {
    return (
      await mammoth.extractRawText({
        arrayBuffer: await f.arrayBuffer()
      })
    ).value
  }

  if (name.endsWith('.txt')) {
    return await f.text()
  }

  if (
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg')
  ) {
    const {
      data: { text }
    } = await Tesseract.recognize(
      f,
      'eng'
    )

    return text
  }

  throw new Error('type')
}

  const onFile = async (e) => {
    const f = e.target.files[0]; if (!f) return
    try {
      const text = await readFile(f)
      if (text.trim().length < 50) return setErr('Could not find enough text. Scanned or image files are not supported yet.')
      if (!looksLikeResume(text)) return setErr('This doesn’t look like a resume. Please upload a resume with sections like Skills, Experience and Education.')
      run(text.slice(0, 5000))
    } catch (er) {
      setErr(er.message === 'type' ? 'Please upload a PDF, DOCX or TXT,PNG, JPG or JPEG file.' : 'Could not read this file. Try another one.')
    }
    e.target.value = ''
  }

  return (
    <>
      <Particles />
      <div className="aur" />
      <nav><span className="logo">SOWRA</span><span className="pill">✦ Resume Analyzer</span></nav>
      <main>
        {phase === 'home' && (
          <motion.div className="hero" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
            <div>
              <span className="pill">Skill DNA Analyzer</span>
              <h1><span className="dark">Resumes Claim.</span><br /><span className="grad">SOWRA Proves.</span></h1>
              <p className="sub">Upload a resume and watch its skill DNA unfold: strengths, gaps and proof. Free, right in your browser.</p>
              <div className="modes">
                <button className={mode === 'candidate' ? 'on' : ''} onClick={() => setMode('candidate')}>👩‍💻 I’m a Candidate</button>
                <button className={mode === 'employer' ? 'on' : ''} onClick={() => setMode('employer')}>🏢 I’m an Employer</button>
              </div>
              <p className="opt">Job description <span style={{ fontWeight: 400 }}>(optional)</span></p>
              <textarea className="jd" value={job} onChange={(e) => setJob(e.target.value)} placeholder={mode === 'employer' ? 'Paste your job description here...' : 'Paste a job description to see how well you match...'} />
                              <div className="row2">
                <input className="jd one" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Target job role (optional)" />
                <select className="jd one" value={industry} onChange={(e) => setIndustry(e.target.value)}>
                  <option value="">Industry (optional)</option>
                  {['IT & Software', 'Education', 'Healthcare', 'Finance & Banking', 'Manufacturing & Electronics', 'Marketing & Sales', 'Design & Media', 'Government & Public'].map((i) => <option key={i}>{i}</option>)}
                </select>
              </div>
              <p className="mut" style={{ margin: '8px 0 0', fontSize: 12 }}>No role or industry? SOWRA tells your best roles and market fit.</p>
              <div className="btns">
                <button onClick={() => fileRef.current.click()}><UploadCloud size={18} /> Upload Resume</button>
                <button className="ghost" onClick={() => run(DEMO)}><Play size={18} /> Try Sample Resume</button>
                <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" hidden onChange={onFile} />
              </div>
              <p className="sub" style={{ fontSize: 13, marginTop: 10 }}>
                Supports PDF, DOCX, JPG and PNG resumes
              </p>
              {err && <p className="err">{err}</p>}
            </div>
            <Helix />
          </motion.div>
        )}

                {phase === 'scan' && (
          <Waiting title="Decoding your DNA..." stages={['Reading your resume...', 'Understanding your field...', 'Mapping skills and proof...', 'Matching with the role...', 'Writing your roadmap, tips and questions...', 'Almost there...']} note="The first request after a while can take up to a minute on free hosting." />
        )}

      {phase === 'result' && data && examOn && (
  <Exam
    API={API}
    analysisId={data.id}
    practiceMode={practiceMode}
    practiceRole={practiceRole}
    practiceTopic={practiceTopic}
    practiceDifficulty={practiceDifficulty}
    onBack={() => setExamOn(false)}
    onDone={(final) =>
      setData((d) => ({
        ...d,
        final
      }))
    }
  />
)}

               {phase === 'result' && data && improveOn && !examOn && (
          <ImprovedResume API={API} analysisId={data.id} onBack={() => setImproveOn(false)} />
        )}
        {phase === 'result' && data && !examOn && !improveOn && (
          <div className="res">
                        {data.refining && <p className="insight" style={{ marginBottom: 18 }}>    🤖 Instant analysis ready.
    Generating AI insights, interview questions,
    roadmap and career recommendations...</p>}
            {data.note && <p className="insight" style={{ marginBottom: 18 }}>⚠️ {data.note}</p>}
            <motion.div className="card rings" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
              {data.scores.map(([l, v, c], i) => <Ring key={l} label={l} value={v} color={c} delay={.2 + i * .15} />)}
            </motion.div>
            <div className="grid">
              <motion.div className="card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .3 }}>
                <h2>🧬 Talent Genome</h2>
                <p className="mut" style={{ marginTop: 0 }}>{data.basic ? 'Basic mode' : `Built from your resume · ${data.field}`}</p>
                {data.genome.map((g, i) => (
                  <div className="bar" key={g.name}>
                    <div><span>{g.name}</span><b>{g.value}%</b></div>
                    <div className="track"><motion.div className={g.value < 40 ? 'fill low' : 'fill'} initial={{ width: 0 }} animate={{ width: `${g.value}%` }} transition={{ duration: 1.4, delay: .5 + i * .1 }} /></div>
                  </div>
                ))}
                {data.summary && <p className="insight">{data.summary}</p>}
              </motion.div>
                                         <motion.div className="card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .5 }}>
                <h2>🏅 Your Skills by Proof</h2>
                <p className="mut" style={{ marginTop: 0 }}>How strongly the resume proves each skill</p>
                {!data.skillList && <div className="chips">{data.found.map((s) => <span className="chip" key={s}>{s}</span>)}</div>}
                {[[3, 'Strong proof', 'years, results shown'], [2, 'Used in work', 'jobs or projects'], [1, 'Only mentioned', 'no proof yet']].map(([lv, t, d]) => {
                  const list = (data.skillList || []).filter((s) => s.level === lv)
                  return list.length > 0 && (
                    <div className="lad" key={lv}>
                      <div className="lh"><span className="dots3">{[1, 2, 3].map((k) => <i key={k} className={k <= lv ? 'on' : ''} />)}</span><b>{t}</b><span className="mut"> · {d}</span></div>
                      <div className="chips">{list.map((s, i) => <motion.span key={s.name} className={`chip lv${lv}`} initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: .6 + i * .04 }}>{s.name}</motion.span>)}</div>
                    </div>
                  )
                })}
                {data.missing.length > 0 && (
                  <div className="lad"><div className="lh"><span className="dots3"><i /><i /><i /></span><b>To learn</b></div>
                    <div className="chips">{data.missing.slice(0, 5).map((s) => <span className="chip m" key={s}>{s}</span>)}</div></div>
                )}
              </motion.div>
              <motion.div className="card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .7 }}>
                <h2>🔍 Skill Scan</h2>
                <p className="mut">Skills you have</p>
                <div className="chips">{data.found.length ? data.found.map((s) => <span className="chip" key={s}>{s}</span>) : <span className="mut">None found</span>}</div>
                                <p className="mut">{data.jm ? 'Skills to strengthen for this job' : 'Skills to unlock'}</p>
                <div className="chips">{(data.jm ? [...(data.jm.miss || []), ...(data.jm.weak || []), ...(data.jm.used || [])].slice(0, 8) : data.missing).map((s) => <span className="chip m" key={s}>{s}</span>)}</div>
              </motion.div>
            </div>

                     {data.jm && (
              <motion.div className="card" style={{ marginTop: 18 }} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .9 }}>
                <h2>🎯 {mode === 'employer' ? 'Candidate vs Job' : 'Your Job Match'}{data.jm.title ? `: ${data.jm.title}` : ''}</h2>
                  <p className="mut" style={{ marginTop: 0 }}>{data.jm.score}% match · {data.jm.ai ? 'AI analysis' : 'Keyword analysis (basic)'}</p>
                {data.jm.summary && <p className="insight">{data.jm.summary}</p>}
                {(data.jm.strong ? [['Strong proof', data.jm.strong, 'chip lv3'], ['Used in work, can be stronger', data.jm.used, 'chip u'], ['Only mentioned', data.jm.weak, 'chip w'], ['Missing', data.jm.miss, 'chip m']] : [['Matched', data.jm.have, 'chip'], ['Missing', data.jm.miss, 'chip m']]).map(([t, list, cls]) => (list || []).length > 0 && (
                  <div key={t}><p className="mut">{t}</p><div className="chips">{list.map((s) => <span className={cls} key={s}>{s}</span>)}</div></div>
                ))}
             <p className="mut" style={{ fontSize: 12 }}>Strong proof counts 100%, used 85%, only mentioned 40%, missing 0%, weighted by how important the skill is for the job.</p>
              </motion.div>
            )}
              {data.marketRoles?.length > 0 && (
              <motion.div className="card" style={{ marginTop: 18 }} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .9 }}>
                <h2>🌍 Your Market Fit</h2>
                <p className="mut" style={{ marginTop: 0 }}>Best roles for this resume in the present market</p>
                {data.marketRoles.map((r) => (
                  <div className="bar" key={r.title}>
                    <div><span>{r.title}</span><b>{r.fit}%</b></div>
                    <div className="track"><div className="fill" style={{ width: `${r.fit}%` }} /></div>
                    <p className="mut" style={{ margin: '6px 0 0' }}>Learn next: {r.missing.slice(0, 4).join(', ') || 'nothing major'}</p>
                  </div>
                ))}
              </motion.div>
            )}
            {practiceMode && (
  <motion.div
    className="card"
    style={{ marginTop: 18 }}
  >
    <h2>🚀 Practice Arena</h2>

    <p className="mut">
      Select your preparation mode
    </p>

    {practiceMode === 'role' ? (
      <input
        className="jd one"
        value={practiceRole}
        onChange={(e) =>
          setPracticeRole(e.target.value)
        }
        placeholder="Nurse, Teacher, Backend Developer..."
      />
    ) : (
      <input
        className="jd one"
        value={practiceTopic}
        onChange={(e) =>
          setPracticeTopic(e.target.value)
        }
        placeholder="Node.js, SQL, Python..."
      />
    )}

    <select
      className="jd one"
      value={practiceDifficulty}
      onChange={(e) =>
        setPracticeDifficulty(e.target.value)
      }
    >
      <option value="easy">Easy</option>
      <option value="medium">Medium</option>
      <option value="hard">Hard</option>
    </select>

    <button
      style={{ marginTop: 12 }}
      onClick={() => setExamOn(true)}
    >
      Start Practice
    </button>
  </motion.div>
)}
  <Extras
  data={data}
  mode={mode}
  onExam={() => setExamOn(true)}
  onPracticeMode={setPracticeMode}
  onImprove={() => setImproveOn(true)}
/>
            <motion.div className="verdict" initial={{ opacity: 0, scale: .9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1 }}>
              <h3>{verdictOf(data)}</h3>
              <p>{data.roles.length ? <>Best-fit roles: <b>{data.roles.join(' · ')}</b></> : 'Not enough skills detected to suggest a role.'}</p>
              {data.jm && <p className="mut" style={{ margin: '4px 0 12px' }}>Match for the job you pasted: {data.jm.score}%</p>}
              <button className="ghost" onClick={() => setPhase('home')}>↺ Decode another resume</button>
                            <p className="mut" style={{ margin: '14px 0 0', fontSize: 12 }}>AI suggestions are indicative. Please verify before taking decisions.</p>
            </motion.div>
          </div>
        )}
        <Quotes />
      </main>
      <footer>Developed by <b>Bala Sowmya</b> · SOWRA — Decode Skills. Discover Potential.</footer>
    </>
  )
}