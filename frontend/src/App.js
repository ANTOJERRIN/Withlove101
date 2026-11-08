import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, Check, ChevronLeft, ChevronRight, CircleHelp, Heart, HeartPulse, History, LoaderCircle, LogOut, MessageCircle, Monitor, Moon, Send, ShieldCheck, Stethoscope, Sun, Trash2, TriangleAlert, UserRound, X } from "lucide-react";
import useTheme from "./useTheme";
import "./App.css";
import "./emergent.css";
import "./glossy.css";

const Heart3D = lazy(() => import("./components/Heart3DVisualization"));
const API = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/$/, "") + "/api";
const EMPTY = Object.fromEntries("age sex cp trestbps chol fbs restecg thalach exang oldpeak slope ca thal gender bmi daily_steps sleep_hours water_intake_l calories_consumed smoker alcohol resting_hr systolic_bp diastolic_bp cholesterol_level family_history".split(" ").map(k => [k, ""]));
const EXAMPLE = { age: 45, sex: 0, cp: 0, trestbps: 120, chol: 200, fbs: 0, restecg: 0, thalach: 160, exang: 0, oldpeak: 0, slope: 0, ca: 0, thal: 0, gender: 0, bmi: 24, daily_steps: 8000, sleep_hours: 7.5, water_intake_l: 2, calories_consumed: 2000, smoker: 0, alcohol: 0, resting_hr: 72, systolic_bp: 120, diastolic_bp: 80, cholesterol_level: 200, family_history: 0 };
const LABELS = { low: "Lower score", moderate: "Middle score", high: "Higher score" };
const date = value => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const Spinner = () => <LoaderCircle size={17} className="spin" />;
const Alert = ({ children }) => <div className="alert" role="alert"><TriangleAlert size={18} /><span>{children}</span></div>;

async function api(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 40000);
  let response;
  try {
    response = await fetch(API + path, { credentials: "include", ...options, signal: controller.signal, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers } });
  let data;
  try { data = await response.json(); } catch { throw new Error("Unexpected service response. Please retry."); }
  if (!response.ok) {
    const detail = Array.isArray(data.detail) ? data.detail.map(e => e.loc.slice(1).join(".") + ": " + e.msg).join(" · ") : data.detail;
    const error = new Error(detail || "Service unavailable. Please retry."); error.status = response.status; throw error;
  }
  return data;
  } catch (error) {
    if (error.name === "AbortError") throw new Error("The service took too long to respond. Please retry.");
    if (error instanceof TypeError) throw new Error("Cannot reach WithLove. Check your connection and retry.");
    throw error;
  } finally { clearTimeout(timeout); }
}
const post = (path, body) => api(path, { method: "POST", body: JSON.stringify(body) });

function AuthDialog({ onClose, onSuccess }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try { onSuccess((await post("/auth/" + mode, { email, password })).user); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <dialog ref={ref} className="auth-dialog" onCancel={onClose} aria-labelledby="auth-title">
    <button className="icon-button close-dialog" aria-label="Close sign in" onClick={onClose}><X size={20} /></button>
    <div className="brand-symbol"><HeartPulse size={26} /></div>
    <h2 id="auth-title">{mode === "login" ? "Welcome back" : "Create your journal"}</h2>
    <p className="muted">Save future assessments in your private account. Guest assessments stay unsaved.</p>
    <form onSubmit={submit}><label htmlFor="auth-email">Email address</label><input id="auth-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={e => setEmail(e.target.value)} required autoFocus />
      <label htmlFor="auth-password">Password (10+ characters)</label><input id="auth-password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} minLength={10} maxLength={128} required />
      {error && <Alert>{error}</Alert>}<button className="button primary full" disabled={busy}>{busy && <Spinner />}{mode === "login" ? "Sign in" : "Create account"}</button></form>
    <button className="text-button full" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "New here? Create an account" : "Already registered? Sign in"}</button>
    <p className="small muted">Use a unique password. Password recovery and email verification are not available in this prototype.</p>
  </dialog>;
}

function Visualization({ result }) {
  const ref = useRef(null); const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setVisible(true); observer.disconnect(); } }, { rootMargin: "100px" });
    if (ref.current) observer.observe(ref.current); return () => observer.disconnect();
  }, []);
  return <section className="panel visualization" id="visualization" ref={ref}>
    <div className="panel-heading"><div><span className="eyebrow">A CLOSER LOOK</span><h2>Interactive Heart Visualization</h2></div><span className="pill dark">3D</span></div>
    <div className="heart-stage">{visible && <Suspense fallback={<div className="heart-placeholder"><Spinner /><p>Preparing your heart model…</p></div>}><Heart3D riskLevel={result?.risk_level} /></Suspense>}<div className="heart-caption"><i className={"status-dot " + (result?.risk_level || "neutral")} />{result ? LABELS[result.risk_level] + " band" : "Awaiting an assessment"}</div></div>
    <div className="legend"><span><i className="low" />≤40</span><span><i className="moderate" />&gt;40–70</span><span><i className="high" />&gt;70</span></div>
    <p className="small muted">Illustrative bands. Color and animation do not show your heart's condition or measured heartbeat. Drag to rotate.</p>
  </section>;
}

function AssessmentForm({ schema, form, setForm, onAssess, busy, user, onSignIn, example, setExample, error }) {
  const [step, setStep] = useState("clinical_features");
  const [validation, setValidation] = useState(""); const [bad, setBad] = useState("");
  const ref = useRef(null);
  const completed = Object.keys(EMPTY).filter(k => form[k] !== "" && form[k] !== undefined).length;
  function validate(group) {
    for (const [key, field] of Object.entries(schema[group])) {
      const n = Number(form[key]);
      const valid = form[key] !== "" && form[key] !== undefined && Number.isFinite(n) && (field.type === "select" ? field.options.some(o => o.value === n) : n >= field.min && n <= field.max && (field.step !== 1 || Number.isInteger(n)));
      if (!valid) { setValidation("Please check " + field.label + "."); setBad(key); setStep(group); setTimeout(() => document.getElementById(key)?.focus(), 0); return false; }
    }
    return true;
  }
  function submit(e) { e.preventDefault(); setValidation(""); setBad(""); if (["clinical_features", "lifestyle_features"].every(validate)) onAssess(); }
  return <section className="panel assessment-panel" id="assessment" ref={ref}>
    <div className="panel-heading"><div><span className="eyebrow">01 / YOUR INPUTS</span><h2>Enter Your Health Data</h2></div><span className="pill subtle">{completed}/26 fields</span></div>
    <p className="muted small">Adults only. Use your medical records. If you don't know a test result, ask your healthcare professional.</p>
    <div className="form-tabs" role="tablist" aria-label="Assessment steps">{["clinical_features", "lifestyle_features"].map((group, i) => <button key={group} id={group + "-tab"} role="tab" aria-selected={step === group} aria-controls={group + "-panel"} onClick={() => setStep(group)}><span>{i + 1}</span>{i === 0 ? "Clinical data" : "Lifestyle & vitals"}</button>)}</div>
    <form onSubmit={submit} noValidate>
      <div className="field-grid" id={step + "-panel"} role="tabpanel" aria-labelledby={step + "-tab"}>
        {Object.entries(schema[step]).map(([key, field]) => <div className="field" key={key}><label htmlFor={key}>{field.label}</label>{field.type === "select" ?
          <select id={key} value={form[key]} disabled={busy} required aria-invalid={bad === key} onChange={e => { setForm(p => ({ ...p, [key]: e.target.value })); setExample(false); }} data-testid={"input-" + key.replaceAll("_", "-")}><option value="">Choose an option</option>{field.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> :
          <input id={key} type="number" inputMode="decimal" value={form[key]} min={field.min} max={field.max} step={field.step} disabled={busy} required aria-invalid={bad === key} placeholder={field.min + " – " + field.max} onChange={e => { setForm(p => ({ ...p, [key]: e.target.value })); setExample(false); }} data-testid={"input-" + key.replaceAll("_", "-")} />}</div>)}
      </div>
      {(validation || error) && <Alert>{validation || error}</Alert>}
      {example && <div className="notice small"><CircleHelp size={17} /><span>Example data loaded for a walkthrough. This does not represent your health.</span></div>}
      <div className="form-actions"><button type="button" className="text-button" disabled={busy} onClick={() => { setForm({ ...EXAMPLE }); setExample(true); setValidation(""); }}>Use example data</button>
        {step === "clinical_features" ? <button type="button" className="button primary" onClick={() => { setValidation(""); setBad(""); if (validate(step)) { setStep("lifestyle_features"); ref.current?.scrollIntoView({ behavior: "smooth" }); } }}>Next: lifestyle <ArrowRight size={16} /></button> : <button type="submit" className="button primary" disabled={busy} data-testid="predict-risk-btn">{busy ? <Spinner /> : <Activity size={17} />}{busy ? "Processing…" : "Explore model score"}</button>}</div>
      <div className="form-footnote"><ShieldCheck size={15} /><span>{user ? "New assessments are saved to your account." : <>Guest mode: assessments aren't saved. <button type="button" className="inline-button" onClick={onSignIn}>Sign in to keep a journal</button></>}</span></div>
    </form>
  </section>;
}

function Results({ assessment, onPrint, onExport }) {
  if (!assessment) return <section className="panel results-empty" id="results"><div className="round-icon"><Activity size={25} /></div><h2>A little context goes a long way.</h2><p className="muted">Complete both steps to explore the supplied model. Your score and report will appear here.</p></section>;
  const r = assessment.result;
  return <section className={"panel results-panel " + r.risk_level} id="results" aria-live="polite">
    <div className="panel-heading"><div><span className="eyebrow">02 / YOUR MODEL OUTPUT</span><h2>Assessment overview</h2></div><span className="pill subtle">Experimental</span></div>
    <div className="result-score"><div><span className="big-score" data-testid="risk-probability-value">{r.probability.toFixed(2)}<small>%</small></span><p className="score-label" data-testid="risk-level-value">{LABELS[r.risk_level]} band</p></div><div className="score-explanation"><strong>Model class {r.model_class} probability</strong><p className="muted small">A model output, not your personal likelihood of heart disease.</p></div></div>
    <div className="score-track"><span style={{ left: Math.min(r.probability, 99) + "%" }} /></div><div className="track-labels small muted"><span>0</span><span>40</span><span>70</span><span>100</span></div>
    <div className="notice"><CircleHelp size={19} /><p>{r.health_status}</p></div>
    <h3>Make your next conversation count</h3><ul className="recommendations">{r.recommendations.map(rec => <li key={rec}><Check size={16} /><span>{rec}</span></li>)}</ul>
    <div className="result-footer"><span className="small muted">{date(r.created_at)} · {r.saved ? "Saved to journal" : "Guest assessment"}</span><div className="button-group"><button className="button secondary small-button" onClick={onExport}><ArrowDownToLine size={15} />JSON</button><button className="button primary small-button" onClick={onPrint}><ArrowDownToLine size={15} />Print / PDF</button></div></div>
  </section>;
}

function Assistant({ health, assessment, onGuide }) {
  const [messages, setMessages] = useState([]); const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [share, setShare] = useState(false);
  const [session] = useState(() => window.crypto?.randomUUID?.() || "guest"); const scroll = useRef(null);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; }, [messages, busy]);
  async function send(e) {
    e.preventDefault(); const question = input.trim(); if (!question || busy) return;
    setBusy(true); setError("");
    try {
      const data = await post("/chat", { message: question, session_id: session, share_context: share, health_context: share && assessment ? { ...assessment.result, ...assessment.health_data } : null, history: messages.slice(-12).map(({ role, content }) => ({ role, content })) });
      setMessages(p => [...p, { role: "user", content: question }, { role: "assistant", content: data.response, sources: data.sources, mode: data.mode }]); setInput("");
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <section className="panel assistant-panel" id="assistant"><div className="panel-heading"><div className="heading-with-icon"><div className="round-icon"><MessageCircle size={20} /></div><div><h2>Let's talk heart health</h2><p className="muted small">{health?.chat_mode === "ai" ? "AI assistant · educational use" : "Built-in educational guide · no AI service configured"}</p></div></div></div>
    <div className="chat-messages" ref={scroll} role="log" aria-live="polite" aria-label="Conversation">
      {!messages.length && <div className="chat-intro"><p>Understand your score. Know what to ask next.</p><p className="muted small">I can explain model limitations and data privacy. I cannot diagnose conditions or assess emergencies.</p><div className="quick-questions">{["What does my score mean?", "How is my data saved?"].map(q => <button key={q} className="button secondary small-button" onClick={() => setInput(q)}>{q}<ArrowRight size={13} /></button>)}</div></div>}
      {messages.map((m, i) => <div className={"chat-message " + m.role} key={i}><span className="small chat-role">{m.role === "user" ? "You" : m.mode === "ai" ? "AI assistant" : "Educational guide"}</span><p>{m.content}</p>{m.sources?.length > 0 && <div className="sources">{m.sources.map(s => <a href={s.url} key={s.url} onClick={s.url.startsWith("#") ? e => { e.preventDefault(); onGuide(); } : undefined} target={s.url.startsWith("https:") ? "_blank" : undefined} rel="noreferrer">{s.title} ↗</a>)}</div>}</div>)}
      {busy && <div className="muted small"><Spinner /> Preparing a response…</div>}
    </div>{error && <Alert>{error}</Alert>}
    {health?.chat_mode === "ai" && <label className="checkbox-label"><input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} disabled={!assessment} />Share this assessment with the external AI service</label>}
    <form className="chat-form" onSubmit={send}><input aria-label="Your question" placeholder="Ask about your score or data…" value={input} maxLength={2000} onChange={e => setInput(e.target.value)} disabled={busy} required /><button className="button primary" aria-label="Send message" disabled={busy || !input.trim()}>{busy ? <Spinner /> : <Send size={18} />}</button></form>
    <p className="small muted">When configured, the AI provider receives questions and chat history. Assessment sharing is optional. Chat clears when you leave this page.</p>
  </section>;
}

function Journal({ user, onSignIn, onRestore, refreshKey, onSessionExpired, onDeleteAccount }) {
  const [page, setPage] = useState(0); const [data, setData] = useState(null); const [error, setError] = useState("");
  const [busy, setBusy] = useState(false); const [deleting, setDeleting] = useState(null); const [confirmAccount, setConfirmAccount] = useState(false); const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!user) return; let active = true; setBusy(true); setError("");
    api("/assessments?limit=10&offset=" + page * 10).then(v => { if (active) setData(v); }).catch(e => { if (active) { setError(e.message); if (e.status === 401) onSessionExpired(); } }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [user, page, refreshKey, version, onSessionExpired]);
  async function remove(id) {
    setBusy(true); setError("");
    try { await api("/assessments/" + id, { method: "DELETE" }); setDeleting(null); if (data.items.length === 1 && page > 0) setPage(page - 1); else setVersion(v => v + 1); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  if (!user) return <section className="panel journal-empty"><div className="round-icon"><History size={28} /></div><span className="eyebrow">YOUR PRIVATE JOURNAL</span><h2>Keep the full picture together.</h2><p className="muted">Sign in to save future assessments, revisit your inputs, and print a report for your next appointment.</p><button className="button primary" onClick={onSignIn}>Sign in / create account <ArrowRight size={16} /></button></section>;
  return <section className="panel"><div className="panel-heading"><div><span className="eyebrow">YOUR PRIVATE JOURNAL</span><h2>Assessment history</h2></div><span className="pill subtle">{data?.total || 0} saved</span></div><p className="muted">Scores reflect an experimental model. Changes are not evidence that your health improved or worsened.</p>
    {error && <Alert>{error}</Alert>}{busy && <p className="muted"><Spinner /> Loading your journal…</p>}
    {data && !data.items.length && <div className="journal-empty"><History size={38} /><h3>A fresh start</h3><p className="muted">Your next assessment will be saved here automatically.</p></div>}
    <div className="journal-list">{data?.items.map(item => <article className="journal-row" key={item.result.id}><i className={"journal-dot " + item.result.risk_level} /><div className="journal-info"><h3>{item.result.probability.toFixed(2)}% <span className="muted small">{LABELS[item.result.risk_level]}</span></h3><p className="muted small">{date(item.result.created_at)}</p></div>
      {deleting === item.result.id ? <div className="button-group"><span className="small">Delete this entry?</span><button className="button danger small-button" disabled={busy} onClick={() => remove(item.result.id)}>Delete</button><button className="text-button" onClick={() => setDeleting(null)}>Cancel</button></div> : <div className="button-group"><button className="button secondary small-button" onClick={() => onRestore(item)}>View report <ArrowRight size={14} /></button><button className="icon-button" disabled={busy} aria-label={"Delete assessment from " + date(item.result.created_at)} onClick={() => setDeleting(item.result.id)}><Trash2 size={17} /></button></div>}</article>)}</div>
    {data && data.total > 10 && <div className="pagination"><button className="button secondary small-button" disabled={page === 0 || busy} onClick={() => setPage(page - 1)}><ChevronLeft size={15} />Previous</button><span className="small">Page {page + 1} of {Math.ceil(data.total / 10)}</span><button className="button secondary small-button" disabled={(page + 1) * 10 >= data.total || busy} onClick={() => setPage(page + 1)}>Next<ChevronRight size={15} /></button></div>}
    <div className="account-controls"><h3>Your data, your choice</h3><p className="muted small">Delete individual entries, or permanently remove your account, saved assessments, and sessions.</p>{confirmAccount ? <div className="button-group"><button className="button danger small-button" disabled={busy} onClick={async () => { setBusy(true); try { await onDeleteAccount(); } catch (e) { setError(e.message); setBusy(false); } }}>Permanently delete account</button><button className="text-button" onClick={() => setConfirmAccount(false)}>Cancel</button></div> : <button className="text-button danger-text" onClick={() => setConfirmAccount(true)}><Trash2 size={14} />Delete my account & data</button>}</div>
  </section>;
}

function Guide() {
  return <div className="guide-grid">
    <section className="panel" id="limitations"><span className="eyebrow">READ BEFORE USING</span><h2>Understand the limits</h2><p>WithLove is a software prototype for exploring a supplied machine-learning model. It is not a medical device.</p><ul className="plain-list"><li>Class-label meaning, test-code encodings, training process, calibration, and clinical validity have not been verified.</li><li>The supplied dataset has 100,000 rows, but only 1,025 have clinical target labels. Among these, 1,012 have conflicting ages between clinical and lifestyle columns. These groups may not represent the same people.</li><li>Score bands (≤40, &gt;40–70, &gt;70) are interface conventions, not clinical thresholds. A low score cannot confirm good health.</li><li>Use medical records for inputs. The model is not validated for adults or children; the interface limits exploration to adults.</li><li>The heart is a 3D illustration, not a scan, augmented reality, or your anatomy.</li></ul></section>
    <section className="panel" id="privacy"><span className="eyebrow">DATA & PRIVACY</span><h2>You're in control</h2><ul className="plain-list"><li>Guest assessments are processed by the server but not stored in the journal. Inputs and results remain in page memory until you leave or reset.</li><li>When signed in, new assessments and inputs are saved under your account. Delete entries or your account in Journal.</li><li>Passwords are salted and hashed. Session cookies are inaccessible to JavaScript. No advertising analytics or session replay is included.</li><li>External AI receives questions and conversation history if a provider is configured. Sharing your assessment is a separate, optional setting.</li><li>Reports contain sensitive information. Store and share them carefully.</li><li>No password recovery, verified email, or compliance certification. Do not store real patient records in a public deployment.</li></ul></section>
    <section className="panel emergency-panel" id="emergency"><TriangleAlert size={27} /><h2>Symptoms need people, not scores.</h2><p>For chest discomfort, trouble breathing, fainting, or a suspected heart attack, contact your local emergency services immediately. Do not wait for WithLove.</p><a className="button secondary" href="https://www.heart.org/health-topics/heart-attack/warning-signs-of-a-heart-attack" target="_blank" rel="noreferrer">Read the warning signs <ArrowRight size={15} /></a></section>
    <section className="panel"><span className="eyebrow">BEFORE YOUR APPOINTMENT</span><h2>A more useful conversation</h2><p>Bring actual test results, medications, symptoms, and family history. Ask your healthcare professional which measurements matter, what test codes mean, and which next steps fit your circumstances.</p><p className="small muted">No emergency monitoring, diagnosis, prescriptions, specialist referrals, or automated health alerts.</p></section>
  </div>;
}

function PrintReport({ assessment, schema }) {
  if (!assessment || !schema) return null;
  const r = assessment.result;
  return <article className="print-report"><h1>WithLove · Assessment report</h1><p>{date(r.created_at)} · ID {r.id}</p><h2>Experimental model score: {r.probability.toFixed(2)}%</h2><p>Class {r.model_class} · {LABELS[r.risk_level]} band</p><p><strong>{r.health_status}</strong></p>{["clinical_features", "lifestyle_features"].map(group => <section key={group}><h2>{group === "clinical_features" ? "Clinical inputs" : "Lifestyle & vitals"}</h2><table><tbody>{Object.entries(schema[group]).map(([key, field]) => <tr key={key}><th>{field.label}</th><td>{field.type === "select" ? field.options.find(o => o.value === Number(assessment.health_data[key]))?.label : assessment.health_data[key]}</td></tr>)}</tbody></table></section>)}<h2>Conversation prompts</h2><ul>{r.recommendations.map(rec => <li key={rec}>{rec}</li>)}</ul><p>Clinical validity and class meaning are unverified. This report cannot diagnose or rule out disease.</p></article>;
}

export default function App() {
  const [theme, setTheme] = useTheme();
  const [tab, setTab] = useState("assessment"); const [schema, setSchema] = useState(null);
  const [health, setHealth] = useState(null); const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false); const [form, setForm] = useState({ ...EMPTY });
  const [assessment, setAssessment] = useState(null); const [example, setExample] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [formError, setFormError] = useState(""); const [refresh, setRefresh] = useState(0); const [formVersion, setFormVersion] = useState(0);
  const assessmentRequest = useRef(0);
  const submission = useRef(null);
  const sessionExpired = useRef(() => { assessmentRequest.current += 1; setBusy(false); setUser(null); setAssessment(null); setError("Your session expired. Sign in again to view your journal."); }).current;
  async function load() {
    setError("");
    const results = await Promise.allSettled([api("/feature-info"), api("/health"), api("/auth/me")]);
    if (results[0].status === "fulfilled") setSchema(results[0].value); else setError("Cannot reach WithLove. Check the service and retry.");
    if (results[1].status === "fulfilled") setHealth(results[1].value);
    if (results[2].status === "fulfilled") setUser(results[2].value.user);
  }
  useEffect(() => { load(); }, []);
  function navigate(value) { setTab(value); window.scrollTo({ top: 0, behavior: "smooth" }); }
  function reset() { assessmentRequest.current += 1; submission.current = null; setBusy(false); setForm({ ...EMPTY }); setAssessment(null); setExample(false); setFormError(""); setError(""); setFormVersion(v => v + 1); navigate("assessment"); }
  async function assess() {
    if (busy) return; setBusy(true); setFormError(""); setAssessment(null);
    const requestId = ++assessmentRequest.current;
    const payload = { ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])), disease_risk: 0 };
    const signature = JSON.stringify([user?.id, payload]);
    if (submission.current?.signature !== signature) submission.current = { signature, key: window.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2) };
    try { const result = await api("/predict", { method: "POST", body: JSON.stringify(payload), headers: { "Idempotency-Key": submission.current.key } }); if (requestId !== assessmentRequest.current) return; setAssessment({ result, health_data: payload }); setRefresh(v => v + 1); setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 50); }
    catch (e) { if (requestId === assessmentRequest.current) { if (e.status === 401) sessionExpired(); setFormError(e.message); } } finally { if (requestId === assessmentRequest.current) setBusy(false); }
  }
  function exportJson() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ product: "WithLove", ...assessment }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "withlove-assessment-" + assessment.result.id + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function jumpTo(id) {
    setTab("assessment");
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 50);
  }
  return <><a className="skip-link" href="#main">Skip to content</a><div className="app-shell emergent-ui">
    <div className="main-shell"><header className="topbar" data-testid="header">
      <a className="brand" href="#main" onClick={() => navigate("assessment")}><Heart size={32} /><span>WithLove</span></a>
      <nav className="header-nav" aria-label="Main navigation">
        <button onClick={() => jumpTo("assessment")}>Health Data</button>
        <button onClick={() => jumpTo("visualization")}>Visualization</button>
        <button onClick={() => jumpTo("results")}>Results</button>
        <button onClick={() => jumpTo("assistant")}>AI Assistant</button>
        <button aria-current={tab === "journal" ? "page" : undefined} onClick={() => navigate("journal")}>Journal</button>
        <button aria-current={tab === "guide" ? "page" : undefined} onClick={() => navigate("guide")}>Guide & privacy</button>
      </nav>
      <div className="topbar-actions"><button className="emergency-link" onClick={() => { navigate("guide"); setTimeout(() => document.getElementById("emergency")?.scrollIntoView({ behavior: "smooth" }), 50); }}><TriangleAlert size={15} /><span>Emergency guidance</span></button>{user ? <><span className="user-email" title={user.email}>{user.email}</span><button className="icon-button" aria-label="Sign out" onClick={async () => { try { await post("/auth/logout", {}); setUser(null); reset(); } catch (e) { setError(e.message); } }}><LogOut size={18} /></button></> : <button className="button secondary small-button" onClick={() => setAuthOpen(true)}><UserRound size={15} />Sign in</button>}</div>
      <div className="theme-switch" role="group" aria-label="Color theme">{[{ id: "light", label: "Light theme", icon: Sun }, { id: "dark", label: "Dark theme", icon: Moon }, { id: "system", label: "System theme", icon: Monitor }].map(({ id, label, icon: Icon }) => <button type="button" key={id} title={label} aria-label={label} aria-pressed={theme === id} onClick={() => setTheme(id)}><Icon size={16} /></button>)}</div>
    </header>
    {tab === "assessment" && <section className="emergent-hero" data-testid="hero-section">
      <svg className="hero-ecg" viewBox="0 0 1200 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0,100 L200,100 L220,100 L240,60 L260,140 L280,100 L500,100 L520,100 L540,20 L560,180 L580,100 L800,100 L820,100 L840,60 L860,140 L880,100 L1100,100 L1120,100 L1140,20 L1160,180 L1180,100 L1200,100" /></svg>
      <span className="hero-badge"><Activity size={14} />Experimental heart-model explorer</span>
      <h1>Explore Your Heart Health<span>With Interactive 3D Visualization</span></h1>
      <p>Explore clinical and lifestyle inputs, view the experimental model output, and bring better questions to your next appointment.</p>
      <button className="button primary" data-testid="start-assessment-btn" onClick={() => jumpTo("assessment")}><Heart size={19} />Start Assessment</button>
    </section>}
      <main id="main" className="main-content">
      {tab === "assessment" && <div className="assessment-toolbar"><span className="muted small">Clinical parameters · Lifestyle & vitals</span><button className="button secondary small-button" onClick={reset}>New assessment</button></div>}
      {tab !== "assessment" && <div className="page-heading"><div><h1>{tab === "journal" ? "Your health journal." : "Clarity comes first."}</h1><p className="muted">{tab === "journal" ? "Your inputs and experimental scores, all in one place." : "What WithLove does, where it stops, and how your data is handled."}</p></div><button className="button primary" onClick={reset}>New assessment</button></div>}
      <div className="prototype-banner"><CircleHelp size={19} /><p><strong>Insight starts with honesty.</strong> This model is experimental and clinically unvalidated. Scores do not diagnose or rule out disease.</p><button className="inline-button" onClick={() => navigate("guide")}>Learn more <ArrowRight size={14} /></button></div>
      {error && <><Alert>{error}</Alert><button className="text-button" onClick={load}>Retry connection</button></>}
      {tab === "assessment" && <><div className="summary-grid"><div className="summary-card"><div className="summary-icon teal-bg"><Stethoscope size={21} /></div><div><span className="muted small">Assessment inputs</span><h3>26 parameters</h3><span className="muted small">Clinical + lifestyle</span></div></div><div className="summary-card"><div className="summary-icon blue-bg"><Activity size={21} /></div><div><span className="muted small">Model status</span><h3>{!health ? "Connecting…" : health.model_loaded ? "Ready to explore" : "Unavailable"}</h3><span className="muted small">Experimental · class {health?.model_class ?? "—"}</span></div></div><div className="summary-card"><div className="summary-icon purple-bg"><ShieldCheck size={21} /></div><div><span className="muted small">Your workspace</span><h3>{user ? "Private journal" : "Guest mode"}</h3><span className="muted small">{user ? "New assessments saved" : "No assessments saved"}</span></div></div></div>
        <div className="assessment-layout"><div>{schema ? <AssessmentForm key={formVersion} schema={schema} form={form} setForm={setForm} onAssess={assess} busy={busy} user={user} onSignIn={() => setAuthOpen(true)} example={example} setExample={setExample} error={formError} /> : <section className="panel loading-panel">{error ? <><TriangleAlert size={25} /><h2>Unable to load the assessment</h2><button className="button secondary" onClick={load}>Retry connection</button></> : <><Spinner /><p>Loading your workspace…</p></>}</section>}</div><div className="right-column"><Visualization result={assessment?.result} /><div className="appointment-note"><div className="round-icon"><Heart size={20} /></div><div><h3>Real care is a conversation.</h3><p className="small muted">Your healthcare professional can put measurements in the context of your history and symptoms.</p></div></div></div></div>
        <Results assessment={assessment} onPrint={() => window.print()} onExport={exportJson} /><Assistant key={user?.id || "guest"} health={health} assessment={assessment} onGuide={() => navigate("guide")} /></>}
      {tab === "journal" && <Journal user={user} onSignIn={() => setAuthOpen(true)} refreshKey={refresh} onSessionExpired={sessionExpired} onRestore={item => { setAssessment(item); setForm(Object.fromEntries(Object.keys(EMPTY).map(k => [k, item.health_data[k]]))); setExample(false); navigate("assessment"); setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 100); }} onDeleteAccount={async () => { await api("/auth/account", { method: "DELETE" }); setUser(null); reset(); }} />}
      {tab === "guide" && <Guide />}<footer className="footer"><span><Heart size={13} />WithLove · Made for informed conversations.</span><button className="text-button" onClick={() => navigate("guide")}>Limitations & privacy <ArrowRight size={13} /></button></footer>
      </main></div></div>{authOpen && <AuthDialog onClose={() => setAuthOpen(false)} onSuccess={value => { assessmentRequest.current += 1; setBusy(false); setUser(value); setAuthOpen(false); setAssessment(null); setRefresh(v => v + 1); }} />}<PrintReport assessment={assessment} schema={schema} /></>;
}
