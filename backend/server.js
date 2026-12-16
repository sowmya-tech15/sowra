require('dotenv').config()
const express = require('express')
const cors = require('cors')
const crypto = require('crypto')
const mysql = require('mysql2/promise')

const app = express()
app.use(cors({ origin: process.env.FRONTEND_URL || true }))
app.use(express.json({ limit: '2mb' }))

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'sowra',
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
})
const KEY = process.env.GEMINI_KEY
const MODELS = (process.env.GEMINI_MODELS || 'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash').split(',')
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

// DB errors never break the analysis
const db = async (sql, args) => {
  try { return (await pool.query(sql, args))[0] } catch (e) { console.error('DB:', e.message); return null }
}

const redact = (t) => t
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
  .replace(/\+?\d[\d\s-]{8,}\d/g, '[phone]')
async function askModel(m, prompt, signal, think) {
  const cfg = { responseMimeType: 'application/json', temperature: 0 }
  if (think) cfg.thinkingConfig = { thinkingLevel: 'low' }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: cfg }),
  })
  if (!r.ok) {
    const e = new Error(`${m}: ${r.status}`)
    e.status = r.status
    e.body = (await r.text()).slice(0, 200)
    throw e
  }
  const t = (await r.json()).candidates[0].content.parts[0].text
  return JSON.parse(t.replace(/```json|```/g, '').trim())
}

// Starts model 1 now, model 2 after 6s, model 3 after 12s. First answer wins.
async function callGemini(prompt) {
  if (!KEY) throw new Error('GEMINI_KEY missing in backend/.env')
  const ctrl = new AbortController()
  const t0 = Date.now()
  const total = setTimeout(() => ctrl.abort(), 90000)
  const attempt = (m, i) => new Promise((resolve, reject) => {
    setTimeout(async () => {
      if (ctrl.signal.aborted) return reject(new Error(`${m}: cancelled`))
      try {
        let out
        try { out = await askModel(m, prompt, ctrl.signal, false) }
        catch (e) { if (e.status === 400) out = await askModel(m, prompt, ctrl.signal, false); else throw e }
        console.log(`AI ok: ${m} in ${Date.now() - t0} ms`)
        resolve(out)
      } catch (e) {
        console.log(`AI fail: ${m} ${e.status || ''} ${e.body || e.message}`)
        reject(e)
      }
    }, i * 6000)
  })
  try {
    return await Promise.any(MODELS.map(attempt))
  } catch (e) {
    throw new Error((e.errors || []).map((x) => x.message).join(' | ') || e.message)
  } finally {
    clearTimeout(total)
    ctrl.abort()
  }
}

const makePrompt = (text, jobText, role, industry) => {
  let target
  if (jobText.trim()) target = `TARGET: the job description below. Return ONE role in "roles", using the job's own title. Its "required" list = the skills and qualifications the job asks for.\nJOB DESCRIPTION:\n${jobText.slice(0, 4000)}`
  else if (role.trim()) target = `TARGET: the role "${role}". Return ONE role in "roles". Its "required" list = the skills typically needed for this role.`
  else if (industry.trim()) target = `TARGET: the industry "${industry}". Return the 3 roles in this industry that best fit this resume.`
  else target = 'TARGET: none given. Return the 3 roles in the present job market that best fit this resume.'
  return `You are an expert recruiter. The resume can be from ANY profession.
Return ONLY JSON of this shape:
{"field":"profession in 3-6 words","summary":"one short sentence","skills":[{"name":"","category":"","level":0}],"roles":[{"title":"","required":[{"name":"","importance":1,"level":0}]}],"toLearn":[""],"tips":[""],"roadmap":[{"step":"","why":"","weeks":1}],"interview":[{"q":"","a":""}]}
Rules:
- level: 0 = not shown in the resume, 1 = only mentioned, 2 = used in work, projects or teaching, 3 = strong proof (years, achievements).
- Judge ONLY from the resume text. Never invent anything.
- skills: up to 20 skills actually shown in the resume. category is a 1-2 word skill area that fits THIS resume. Use 4 to 6 categories in total.
- required: 8 to 12 items per role, importance 1 to 3, level uses the same 0-3 scale for THIS resume.
- toLearn: 5 skills worth learning next.
- tips: 5 short, specific ways to improve THIS resume (wording, missing sections, proof of results).
- roadmap: 5 steps, in learning order, to become job-ready for the target (or the best role). "step" is short, "why" is one sentence, "weeks" is 1 to 4.
- interview: 8 questions an interviewer would ask for the target role, based on this resume. "a" is the ideal answer in 1-2 sentences.
${target}
RESUME:
${text.slice(0, 7000)}`
}

// Resume quality, computed by code (max 100)
function quality(t) {
  const x = t.toLowerCase()
  let s = 0
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(t)) s += 10
  if (/\+?\d[\d\s-]{8,}\d/.test(t)) s += 5
  if (/summary|objective|profile/.test(x)) s += 10
  if (/education|degree|b\.?tech|m\.?tech|bachelor|master|diploma/.test(x)) s += 15
  if (/experience|employment|internship|worked/.test(x)) s += 20
  if (/project/.test(x)) s += 10
  if (/skills|technologies|competenc/.test(x)) s += 15
  if (t.length > 1000 && t.length < 9000) s += 10
  if (/\d+\s?(%|\+|years|yrs|students|users|projects)/.test(x)) s += 5
      return Math.min(92, Math.round(s * 0.92))
}

// All numbers are computed here, from the evidence the AI gave
function build(ai, text, hasTarget) {
  const skills = (ai.skills || []).filter((s) => s && s.name).slice(0, 30)
    .map((s) => ({ name: String(s.name), category: String(s.category || 'General'), level: clamp(Math.round(+s.level || 0), 0, 3) }))
    .filter((s) => s.level > 0)
  if (skills.length < 2) throw new Error('Not enough skills found in the AI answer')

  const groups = {}
skills.forEach((s) => {
  (groups[s.category] = groups[s.category] || []).push(s.level)
})

const rename = {
  'Backend Development': 'Backend Expertise',
  'Frontend Development': 'Frontend Expertise',
  'Programming Languages': 'Programming Skills'
}

const genome = Object.entries(groups)
  .map(([name, lv]) => ({
    name: rename[name] || name,
    value: clamp(
      Math.round((lv.reduce((a, b) => a + b, 0) / 9) * 100),
      8,
      98
    )
  }))
  .sort((a, b) => b.value - a.value)
  .slice(0, 6)

  const roles = (ai.roles || []).slice(0, 3).map((r) => {
    const req = (r.required || []).slice(0, 14).filter((q) => q && q.name)
      .map((q) => ({ name: String(q.name), imp: clamp(Math.round(+q.importance || 1), 1, 3), lv: clamp(Math.round(+q.level || 0), 0, 3) }))
const weight = [0, 0.4, 0.85, 1]
const total = req.reduce((a, q) => a + q.imp, 0) || 1
const got = req.reduce((a, q) => a + q.imp * weight[q.lv], 0)

    return {
      title: String(r.title || 'Role'),
      fit: Math.round((got / total) * 100),
      matched: req.filter((q) => q.lv >= 1).map((q) => q.name),
      missing: req.filter((q) => q.lv === 0).sort((a, b) => b.imp - a.imp).map((q) => q.name),
            strong: req.filter((q) => q.lv === 3).map((q) => q.name),
      used: req.filter((q) => q.lv === 2).map((q) => q.name),
      weak: req.filter((q) => q.lv === 1).map((q) => q.name),
    }
  }).sort((a, b) => b.fit - a.fit)
  if (!roles.length) throw new Error('No roles in the AI answer')

  const best = roles[0]
  const resume = quality(text)
  const depth = Math.round((skills.reduce((a, s) => a + s.level, 0) / skills.length / 3) * 100)
  const final = Math.round(resume * 0.3 + best.fit * 0.4 + depth * 0.3)
  const missing = best.missing.slice(0, 6).length ? best.missing.slice(0, 6) : (ai.toLearn || []).slice(0, 6)

  return {
    basic: false,
    field: ai.field || '',
    summary: ai.summary || '',
    genome,
    found: [...skills].sort((a, b) => b.level - a.level).slice(0, 16).map((s) => s.name),
    missing,
    roles: roles.map((r) => r.title).slice(0, 2),
    marketRoles: hasTarget ? [] : roles,
    tips: (ai.tips || []).slice(0, 6),
    roadmap: (ai.roadmap || []).slice(0, 6),
    interview: (ai.interview || []).slice(0, 10),
    skillList: skills,
    jm: hasTarget ? { score: best.fit, have: best.matched, miss: best.missing, strong: best.strong, used: best.used, weak: best.weak, title: best.title, summary: ai.summary || '', ai: true } : null,    final,
    scores: [['Resume', resume, '--a'], [hasTarget ? 'Job Match' : ' Career Fit', best.fit, '--b'], ['Skill Depth', depth, '--c'], ['SOWRA Score', final, '--g']],
  }
}

app.get('/api/health', (req, res) => res.json({ ok: true }))
app.get('/api/test-ai', async (req, res) => {
  const t0 = Date.now()
  try { const o = await callGemini('Return only JSON: {"ok":true}'); res.json({ ok: true, ms: Date.now() - t0, o }) }
  catch (e) { res.status(502).json({ error: e.message, ms: Date.now() - t0 }) }
})

app.post('/api/analyze', async (req, res) => {
  try {
    const { resumeText = '', jobText = '', role = '', industry = '' } = req.body
    if (resumeText.trim().length < 50) return res.status(400).json({ error: 'Resume text is too short' })
    const hasTarget = !!(jobText.trim() || role.trim())
const hash = crypto.createHash('sha256').update(['v6', resumeText, jobText, role, industry].join('|')).digest('hex')
    const rows = await db('SELECT id, result_json FROM analyses WHERE text_hash = ?', [hash])
    if (rows && rows.length) return res.json({ ...JSON.parse(rows[0].result_json), id: rows[0].id, cached: true })

    const safe = redact(resumeText)
    const ai = await callGemini(makePrompt(safe, jobText, role, industry))
    const result = build(ai, resumeText, hasTarget)

    const mode = jobText.trim() ? 'job' : role.trim() ? 'role' : industry.trim() ? 'industry' : 'market'
    const ins = await db(
      'INSERT INTO analyses (text_hash, job_text, mode, result_json, resume_text) VALUES (?,?,?,?,?)',
      [hash, (jobText || role || industry).slice(0, 5000), mode, JSON.stringify(result), safe],
    )
    res.json({ ...result, id: ins ? ins.insertId : null, cached: false })
  } catch (e) {
     console.error('ANALYZE ERROR:', e)
    res.status(502).json({ error: String(e.message).slice(0, 200) })
  }
})
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

app.post('/api/interview/generate', async (req, res) => {
  try {

    console.log('INTERVIEW API HIT')
    console.log(req.body)

    const { mode, role, topic, level } = req.body

    const prompt = mode === 'topic'
      ? `Generate 10 interview questions about ${topic}`
      : `Generate 10 interview questions for ${role}`

    const ai = await callGemini(prompt)

    res.json({
      questions: ai.questions || []
    })

  } catch (e) {

    console.error('INTERVIEW ERROR:', e)

    res.status(500).json({
      error: e.message
    })
  }
})
app.post('/api/exam/generate', async (req, res) => {
  try {
    const { analysisId, level = 'medium', topic = '' } = req.body
    if (!analysisId) return res.status(400).json({ error: 'Analysis ID missing. Please analyze a resume first.' })
    const rows = await db('SELECT resume_text, job_text, result_json FROM analyses WHERE id = ?', [analysisId])
    if (!rows || !rows.length) return res.status(404).json({ error: 'Analysis not found. Please re-analyze your resume.' })

    const { resume_text, job_text, result_json } = rows[0]
    const r = JSON.parse(result_json)
    const target = topic.trim()
      ? `TOPIC: "${topic.trim()}". Test practical knowledge of this topic.`
      : `ROLE: "${job_text || (r.roles && r.roles[0]) || r.field || 'General'}". Skills from resume: ${(r.found || []).join(', ')}.`

    const prompt = `You are a technical interviewer. Generate 10 multiple-choice questions at "${level}" difficulty.
${target}
RESUME CONTEXT:
${(resume_text || '').slice(0, 3500)}
Return ONLY JSON in this exact format:
{"questions":[{"q":"","options":["","","",""],"answer":0,"skill":"","why":""}]}
Rules:
- Exactly 10 questions, each with 4 options.
- "answer" is the 0-based index (0, 1, 2, or 3) of the correct option.
- "skill" is the specific skill name tested by this question (1-3 words).
- "why" is a concise 1-sentence explanation of the correct answer.`

    const ai = await callGemini(prompt)
    const rawQs = Array.isArray(ai.questions) ? ai.questions.slice(0, 10) : []
    if (rawQs.length < 5) throw new Error('AI returned too few questions, please try again')

    const fullQs = rawQs.map((item) => {
      const opts = (item.options || []).slice(0, 4)
      const correctText = opts[item.answer] ?? opts[0]
      const mixed = shuffle(opts)
      return {
        q: String(item.q || ''),
        options: mixed,
        answer: Math.max(0, mixed.indexOf(correctText)),
        skill: String(item.skill || 'General'),
        why: String(item.why || ''),
      }
    })

    const publicQs = fullQs.map(({ q, options }) => ({ q, options }))
    const ins = await db(
      'INSERT INTO exams (analysis_id, questions_json, answers_json) VALUES (?,?,?)',
      [analysisId, JSON.stringify(publicQs), JSON.stringify(fullQs)]
    )
    if (!ins || !ins.insertId) throw new Error('Could not save exam to database')

    res.json({ examId: ins.insertId, questions: publicQs })
  } catch (e) {
    console.error('EXAM GENERATE ERROR:', e)
    res.status(502).json({ error: String(e.message).slice(0, 200) })
  }
})

app.post('/api/exam/submit', async (req, res) => {
  try {
    const { examId, answers = [] } = req.body
    const rows = await db('SELECT e.answers_json, a.result_json FROM exams e JOIN analyses a ON a.id = e.analysis_id WHERE e.id = ?', [examId])
    if (!rows || !rows.length) return res.status(404).json({ error: 'Exam not found' })
    const qs = JSON.parse(rows[0].answers_json), r = JSON.parse(rows[0].result_json)
    const per = {}
    const review = qs.map((q, i) => {
      const ok = answers[i] === q.answer
      per[q.skill] = per[q.skill] || { ok: 0, n: 0 }
      per[q.skill].n++
      if (ok) per[q.skill].ok++
      return { q: q.q, options: q.options, correct: q.answer, picked: answers[i] ?? -1, why: q.why, ok }
    })
    const correct = review.filter((x) => x.ok).length
    const pct = Math.round((correct / qs.length) * 100)
    const sl = r.skillList || []
    const avg = sl.length ? Math.round((sl.reduce((a, s) => a + s.level, 0) / sl.length / 3) * 100) : 60
    const claim = Object.entries(per).map(([skill, v]) => {
      const m = sl.find((s) => s.name.toLowerCase() === skill.toLowerCase())
      return { skill, claimed: m ? Math.round((m.level / 3) * 100) : avg, proven: Math.round((v.ok / v.n) * 100) }
    })
    const final = Math.round(r.scores[0][1] * 0.3 + r.scores[1][1] * 0.3 + pct * 0.4)
    const level = pct >= 80 ? 'Advanced' : pct >= 60 ? 'Intermediate' : pct >= 40 ? 'Basic' : 'Beginner'
    const weak = claim.filter((c) => c.proven < 50).map((c) => c.skill)
    await db('INSERT INTO results (exam_id, score, total, claim_json) VALUES (?,?,?,?)', [examId, correct, qs.length, JSON.stringify(claim)])
    res.json({ correct, total: qs.length, pct, level, claim, weak, final, review })
  } catch (e) {
    console.error(e)
    res.status(500).json({ error: String(e.message).slice(0, 200) })
  }
})
app.post('/api/resume/improve', async (req, res) => {
  try {
    const rows = await db('SELECT resume_text, job_text, result_json FROM analyses WHERE id = ?', [req.body.analysisId])
    if (!rows || !rows.length) return res.status(404).json({ error: 'Analysis not found. Analyse a resume first.' })
    const { resume_text, job_text, result_json } = rows[0]
    const r = JSON.parse(result_json)
    const prompt = `Rewrite this resume so it is stronger and ATS-friendly (single column, standard headings, strong action verbs, relevant keywords).
Use ONLY facts that are in the original resume. Never invent employers, dates, degrees, skills, tools or numbers. If a bullet would be stronger with a measurable result that the resume does not give, end that bullet with the exact marker [add number].
Remove personal details such as date of birth, marital status, parents' names and full address. Do not include email or phone.
Apply these tips: ${(r.tips || []).join(' | ')}
${job_text ? `Target role: ${job_text.slice(0, 600)}. Put the most relevant experience and skills first. Use the job's wording only for skills the resume really shows.` : ''}
Return ONLY JSON: {"name":"","title":"","location":"","summary":"","skills":[{"group":"","items":[""]}],"experience":[{"role":"","company":"","dates":"","bullets":[""]}],"projects":[{"name":"","dates":"","bullets":[""]}],"education":[{"degree":"","school":"","year":""}],"extras":[""]}
ORIGINAL RESUME:
${(resume_text || '').slice(0, 6000)}`
    const out = await callGemini(prompt)
    if (!out || !out.name) throw new Error('AI did not return a resume, please retry')
    res.json(out)
  } catch (e) {
    console.error(e)
    res.status(502).json({ error: String(e.message).slice(0, 200) })
  }
})
async function initDb() {
  await db('CREATE TABLE IF NOT EXISTS analyses (id INT AUTO_INCREMENT PRIMARY KEY, text_hash CHAR(64) NOT NULL UNIQUE, job_text TEXT, mode VARCHAR(20), result_json LONGTEXT, resume_text LONGTEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)')
  await db('CREATE TABLE IF NOT EXISTS exams (id INT AUTO_INCREMENT PRIMARY KEY, analysis_id INT NOT NULL, questions_json LONGTEXT, answers_json LONGTEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)')
  await db('CREATE TABLE IF NOT EXISTS results (id INT AUTO_INCREMENT PRIMARY KEY, exam_id INT NOT NULL, score INT, total INT, claim_json LONGTEXT, submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)')
}
const path = require('path')
const dist = path.join(__dirname, '..', 'frontend', 'dist')
app.use(express.static(dist))
app.use((req, res, next) => (req.path.startsWith('/api') ? next() : res.sendFile(path.join(dist, 'index.html'))))
initDb()
app.listen(process.env.PORT || 5000, () => console.log('SOWRA backend running on port ' + (process.env.PORT || 5000)))