// "Servidor" que roda dentro do celular: implementa as mesmas rotas /api do FastAPI, com os dados em IndexedDB.
// Assim as telas do app são as mesmas no PC e no celular.
import { choice, gradeExercise, normalize, rng, sample, schedule, shuffleWith, similarity, strHash } from "./logic.js";
import { flush, load, replace, save } from "./store.js";

const DATA = new URL("../../data/", import.meta.url);
const cache = {};
async function data(name) {
  return (cache[name] ||= fetch(new URL(`${name}.json`, DATA)).then(r => { if (!r.ok) throw new Error(`dados ${name}`); return r.json(); }));
}

const MASTERY_THRESHOLD = 0.8;
const LEVELS_ALL = ["Pre-A1", "A1", "A2", "B1", "B2", "C1", "C2"];
const LEVEL_ORDER = Object.fromEntries(LEVELS_ALL.map((l, i) => [l, i]));
const nowIso = () => new Date().toISOString();
const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const round = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

function fail(status, detail) {
  const e = new Error(typeof detail === "string" ? detail : detail?.message || "Erro");
  e.status = status; e.data = detail; throw e;
}

// ------------------------------------------------------------------ índices do conteúdo
let IDX = null;
async function idx() {
  if (IDX) return IDX;
  const [content, vocab] = await Promise.all([data("content"), data("vocab")]);
  const modules = Object.fromEntries(content.modules.map(m => [m.id, m]));
  const lessons = [...content.lessons].sort((a, b) => modules[a.module_id].order - modules[b.module_id].order || a.order - b.order);
  const lessonById = Object.fromEntries(lessons.map(l => [l.id, l]));
  const exById = Object.fromEntries(content.exercises.map(e => [e.id, e]));
  const exByLesson = {};
  for (const e of content.exercises) (exByLesson[e.lesson_id] ||= []).push(e);
  for (const k in exByLesson) exByLesson[k].sort((a, b) => a.order - b.order);
  const vocabById = Object.fromEntries(vocab.map(v => [v.id, v]));
  const vocabByEn = Object.fromEntries(vocab.map(v => [v.en.toLowerCase(), v]));
  return (IDX = { content, modules, lessons, lessonById, exById, exByLesson, vocab, vocabById, vocabByEn, knowledge: content.knowledge });
}

// ------------------------------------------------------------------ XP, sequência e conquistas (services/progress.py)
async function award(S, code) {
  const { achievements } = await data("tutor");
  if (!achievements[code] || S.achievements[code]) return false;
  S.achievements[code] = nowIso(); return true;
}
async function addXp(S, amount) {
  const p = S.profile, key = todayKey(), d = new Date();
  p.xp = (p.xp || 0) + Math.max(0, amount);
  const day = (S.days[key] ||= { xp: 0, activities: 0 });
  day.xp += Math.max(0, amount); day.activities += 1;
  const fresh = [];
  if (p.last_study_date !== key) {
    const y = todayKey(new Date(d.getTime() - 864e5)), y2 = todayKey(new Date(d.getTime() - 2 * 864e5));
    p.streak_days = [y, y2].includes(p.last_study_date) ? (p.streak_days || 0) + 1 : 1; // um dia de folga não zera
    p.last_study_date = key;
    for (const [n, code] of [[3, "streak_3"], [7, "streak_7"]]) if (p.streak_days >= n && await award(S, code)) fresh.push(code);
  }
  return fresh;
}

// ------------------------------------------------------------------ perfil
const me = S => ({ ...S.user, profile: S.profile });

// ------------------------------------------------------------------ trilha e aulas (routers/learning.py)
function unlockedSet(I, S) {
  const placed = LEVEL_ORDER[S.profile.level_estimates?.overall || "Pre-A1"] ?? 0, out = new Set();
  let prevCompleted = true, seenPlaced = false;
  for (const l of I.lessons) {
    const lvl = LEVEL_ORDER[I.modules[l.module_id].level] ?? 0;
    const firstOfPlaced = lvl === placed && !seenPlaced; seenPlaced ||= lvl === placed;
    if (prevCompleted || lvl < placed || firstOfPlaced) out.add(l.id);
    prevCompleted = S.progress[l.id]?.status === "completed";
  }
  return out;
}
function publicPrompt(I, ex) {
  let prompt = structuredClone(ex.prompt);
  if (ex.type === "order_words") {
    const rand = rng(ex.id * 13); let words = prompt.words;
    for (let i = 0; i < 5; i++) { words = shuffleWith(words, rand); if (words.join(" ") !== prompt.words.join(" ")) break; }
    prompt.words = words;
  }
  if (ex.type === "match_pairs") {
    prompt = { title: prompt.title, left: prompt.pairs.map(p => p[0]), right: shuffleWith(prompt.pairs.map(p => p[1]), rng(ex.id)) };
  }
  return { id: ex.id, type: ex.type, skill: ex.skill, phase: ex.phase, knowledge: I.knowledge[ex.type], prompt };
}
const pending = S => Object.entries(S.progress).filter(([, p]) => p.status === "in_progress")
  .sort((a, b) => (b[1].updated_at || "").localeCompare(a[1].updated_at || ""))[0];

function lessonScores(I, S, lesson, since) {
  const rec = [], prod = [];
  for (const ex of I.exByLesson[lesson.id] || []) {
    if (!ex.essential) continue;
    const atts = S.attempts.filter(a => a.ex === ex.id && a.at >= since);
    const score = atts.length ? (atts[0].score + Math.max(...atts.map(a => a.score))) / 2 : 0;
    (I.knowledge[ex.type] === "production" ? prod : rec).push(score);
  }
  const r = rec.length ? rec.reduce((a, b) => a + b, 0) / rec.length : 1;
  const p = prod.length ? prod.reduce((a, b) => a + b, 0) / prod.length : r;
  return { recognition: round(r, 3), production: round(p, 3), mastery: round(0.4 * r + 0.6 * p, 3) };
}

// ------------------------------------------------------------------ dicionário (routers/vocab.py)
const IRREGULAR = { was: "be", were: "be", is: "be", am: "be", are: "be", been: "be", had: "have", has: "have", did: "do", does: "do",
  done: "do", said: "say", went: "go", gone: "go", got: "get", gotten: "get", made: "make", knew: "know", known: "know",
  thought: "think", took: "take", taken: "take", saw: "see", seen: "see", came: "come", children: "child", men: "man",
  women: "woman", people: "person", better: "good", best: "good", worse: "bad", ate: "eat", eaten: "eat", gave: "give",
  given: "give", told: "tell", found: "find", left: "leave", felt: "feel", brought: "bring", bought: "buy", wrote: "write" };
const SUFFIXES = [["ies", "y"], ["ied", "y"], ["ing", ""], ["ing", "e"], ["ed", ""], ["ed", "e"], ["es", ""], ["s", ""], ["er", ""], ["est", ""], ["ly", ""]];

function lookupBase(word, has) {
  const w = word.toLowerCase().trim().replace(/’/g, "'");
  if (has(w)) return [w, null];
  const irr = IRREGULAR[w]; if (irr && has(irr)) return [irr, irr];
  for (const [suf, rep] of SUFFIXES) {
    if (w.endsWith(suf) && w.length - suf.length >= 2) {
      const cand = w.slice(0, -suf.length) + rep;
      if (cand.length > 2 && cand.at(-1) === cand.at(-2) && (suf === "ing" || suf === "ed") && has(cand.slice(0, -1))) return [cand.slice(0, -1), cand.slice(0, -1)];
      if (has(cand)) return [cand, cand];
    }
  }
  return [null, null];
}

function vocabItem(I, S, id) {
  return I.vocabById[id] || Object.values(S.custom).find(c => c.id === id) || null;
}
function itemOut(v, st) {
  const d = { id: v.id, en: v.en, pt: v.pt, pos: v.pos || "", level: v.level || "", theme: v.theme || "", rank: v.rank ?? null,
    ipa: v.ipa || "", respelling: v.respelling || "", example: v.example || "", example_pt: v.example_pt || "", emoji: v.emoji || "", extra: {} };
  if (st) d.state = { state: st.state, interval_days: st.interval_days, due_at: st.due_at, reps: st.reps, lapses: st.lapses, favorite: !!st.favorite, note: st.note || "" };
  return d;
}
const newCard = () => ({ state: "new", interval_days: 0, ease: 2.5, reps: 0, lapses: 0, due_at: nowIso(), favorite: false, note: "" });

// ------------------------------------------------------------------ nivelamento (services/placement.py)
const SKILLS = ["vocabulary", "grammar", "reading", "listening"], PER_SKILL = 4;
function plPick(P, state, skill) {
  const st = state.skills[skill], rand = rng(state.seed + st.asked.length * 31 + strHash(skill) % 97);
  for (const delta of [0, -1, 1, -2, 2]) {
    const i = st.level + delta;
    if (i >= 0 && i < P.levels.length) {
      const pool = P.items.filter(it => it[2] === skill && it[1] === P.levels[i] && !st.asked.includes(it[0]));
      if (pool.length) return choice(pool, rand);
    }
  }
  return null;
}
function plNext(P, state) {
  const pend = SKILLS.filter(s => state.skills[s].asked.length < PER_SKILL);
  if (!pend.length) return null;
  const skill = pend[state.turn % pend.length], item = plPick(P, state, skill);
  if (!item) { state.skills[skill].asked.push(...Array(PER_SKILL).fill("_")); return plNext(P, state); }
  const [id, , sk, prompt, options] = item, audio = prompt.startsWith("AUDIO:") ? prompt.slice(6) : null;
  const done = SKILLS.reduce((n, s) => n + state.skills[s].asked.length, 0);
  return { id, skill: sk, question: audio ? "Ouça e escolha o significado:" : prompt, audio_text: audio,
    options: shuffleWith(options, rng(state.seed + strHash(id) % 1000)), progress: { done, total: SKILLS.length * PER_SKILL } };
}
function plEstimate(P, state) {
  const out = {};
  for (const [skill, st] of Object.entries(state.skills)) {
    const by = {}; for (const r of st.results) { const [c, t] = by[r.level] || [0, 0]; by[r.level] = [c + (r.correct ? 1 : 0), t + 1]; }
    let best = "Pre-A1"; for (const l of P.levels) { const [c, t] = by[l] || [0, 0]; if (t && c / t >= 0.5) best = l; }
    const n = st.results.length;
    out[skill] = { level: best, answered: n, correct: st.results.filter(r => r.correct).length, confidence: n < 6 ? "baixa" : "média" };
  }
  const order = Object.fromEntries(P.levels.map((l, i) => [l, i]));
  const levels = Object.values(out).map(v => v.level).sort((a, b) => order[a] - order[b]);
  const overall = levels.length ? levels[Math.floor(levels.length / 2) - 1] : "A1";
  for (const s of ["writing", "speaking", "pronunciation"]) out[s] = { level: null, answered: 0, confidence: "não avaliado",
    note: "Não avaliado no teste curto; será estimado nas primeiras aulas e tarefas de produção." };
  return { skills: out, overall, disclaimer: "Estimativa provisória baseada em um teste curto de 16 questões. Não é uma certificação nem uma medida precisa; seu nível será ajustado continuamente conforme você estuda." };
}

// ------------------------------------------------------------------ professor por regras (services/tutor.py)
async function findCorrections(text) {
  const T = await data("tutor"), out = [];
  for (const { pattern, repl, rule } of T.errors) {
    const re = new RegExp(pattern, "i"), m = text.match(re);
    if (m) out.push({ original: m[0], suggestion: m[0].replace(new RegExp(pattern, "i"), repl), rule });
  }
  const s = text.trim();
  if (/^i\b/.test(s) && !s.startsWith("I")) out.push({ original: "i", suggestion: "I", rule: "O pronome *I* (eu) é sempre maiúsculo." });
  return out;
}
async function rulesReply(conv, history, userText) {
  const T = await data("tutor"), corrections = conv.mode !== "free" ? await findCorrections(userText) : [];
  const lower = userText.toLowerCase().trim(), parts = [];
  if (corrections.length) { parts.push("📝 **Correções**", ...corrections.map(c => `- “${c.original}” → **${c.suggestion}** — ${c.rule}`), ""); }
  if (["resumo", "summary", "corrections", "correções"].includes(lower)) {
    const found = await findCorrections(history.filter(m => m.role === "user").map(m => m.content).join(" "));
    if (!found.length) return "Não encontrei erros típicos nas suas mensagens. 👏 (O professor offline detecta os padrões mais comuns de brasileiros.)";
    return "📋 **Resumo de correções**\n" + found.map(c => `- “${c.original}” → **${c.suggestion}** — ${c.rule}`).join("\n");
  }
  if (["como se diz", "how do you say", "como falo", "traduz"].some(k => lower.includes(k)))
    parts.push("Toque em qualquer palavra em inglês para ouvir e ver a tradução. Traduções de frases inteiras não estão disponíveis no modo offline.");
  const script = T.scripts[conv.scenario] || T.scripts.daily, turn = history.filter(m => m.role === "assistant").length;
  const next = turn < script.length ? script[turn] : choice(["Tell me more!", "Interesting! Why?", "What happened next?", "How did you feel about it?"]);
  if (!corrections.length && turn > 0) parts.push(choice(["Great answer! 👍", "Nice! ", "Good job! ", "Perfect! "]));
  parts.push(next);
  if (["beginner", "normal"].includes(conv.mode) && turn === 0) parts.push("\n_(Responda em inglês, do seu jeito. Eu aponto os erros mais comuns.)_");
  return parts.join("\n").trim();
}

// ------------------------------------------------------------------ jogos (routers/games.py)
const LEVELS_UP_TO = { "Pre-A1": ["A1"], A1: ["A1"], A2: ["A1", "A2"], B1: ["A1", "A2", "B1"] };
function gameWords(I, level, n, needEmoji = false) {
  let items = needEmoji ? I.vocab.filter(v => v.emoji) : I.vocab.filter(v => v.pt && (LEVELS_UP_TO[level] || ["A1", "A2"]).includes(v.level) && ["noun", "verb", "adjective", "adverb"].includes(v.pos));
  items = items.filter(v => !v.en.includes(" "));
  return shuffleWith(items).slice(0, n);
}
const PRONOUN_ITEMS = [
  ["___ am a student.", ["I", "Me", "My"], "I"], ["Call ___ later. (eu)", ["I", "me", "my"], "me"],
  ["This is ___ book. (ela)", ["she", "her", "hers"], "her"], ["The car is ___. (nós)", ["our", "us", "ours"], "ours"],
  ["___ are my friends.", ["They", "Them", "Their"], "They"], ["I love ___. (eles)", ["they", "them", "their"], "them"],
  ["___ is raining.", ["It", "He", "This"], "It"], ["Is this ___ phone? (você)", ["you", "your", "yours"], "your"],
  ["He did it by ___.", ["him", "his", "himself"], "himself"], ["Give it to ___. (ele)", ["he", "him", "his"], "him"],
  ["___ house is big. (nós)", ["We", "Us", "Our"], "Our"], ["That bag is ___. (eu)", ["my", "mine", "me"], "mine"],
  ["She likes ___. (nós)", ["we", "us", "our"], "us"], ["___ name is Tom. (ele)", ["He", "Him", "His"], "His"],
  ["They hurt ___.", ["them", "themselves", "their"], "themselves"],
];
const STRUCTURE_ITEMS = [
  ["___ you like coffee?", "Do"], ["___ she work here?", "Does"], ["___ they go to the party yesterday?", "Did"],
  ["I ___ like fish. (negativa)", "don't"], ["He ___ speak French. (negativa)", "doesn't"], ["___ a bank near here?", "Is there"],
  ["___ many people at the beach.", "There are"], ["Where ___ you live?", "do"], ["What ___ he do yesterday?", "did"],
  ["___ you ready?", "Are"], ["She ___ a doctor.", "is"], ["We ___ going to travel.", "are"], ["I ___ swim. (sei)", "can"],
  ["You ___ study more. (deveria)", "should"], ["I want ___ learn English.", "to"], ["I'm going ___ visit my mom.", "to"],
  ["___ you ever been to Chile?", "Have"], ["She ___ already left.", "has"], ["I ___ call you later. (promessa)", "will"],
  ["They ___ not at home now.", "are"],
];
const EXTRA_PAIRS = [["ship", "sheep"], ["live", "leave"], ["bad", "bed"], ["cap", "cup"], ["thin", "tin"], ["three", "tree"],
  ["very", "berry"], ["west", "vest"], ["hat", "hot"], ["pen", "pan"], ["walk", "work"], ["seat", "sit"]];

async function buildRound(game, level) {
  const I = await idx(), G = await data("games");
  if (game === "match_columns") return Array.from({ length: 4 }, () => ({ pairs: gameWords(I, level, 5).map(w => [w.en, w.pt.split(",")[0].trim()]) }));
  if (game === "floating_blocks") {
    const filler = ["is", "the", "a", "do", "to", "are", "my", "not", "at", "on"];
    return shuffleWith(G.sentences).slice(0, 8).map(s => {
      const words = s.en.replace(/[.!]/g, "").replace(/\?/g, " ?").split(/\s+/).filter(Boolean);
      return { pt: s.pt, answer: words.join(" "), blocks: shuffleWith([...words, ...sample(filler.filter(f => !words.includes(f)), 2)]) };
    });
  }
  if (game === "image_name") return gameWords(I, level, 12, true).map(w => ({ emoji: w.emoji, answer: w.en, pt: w.pt }));
  if (game === "verb_race") {
    const tenses = ["Pre-A1", "A1"].includes(level) ? ["present_simple", "present_continuous", "past_simple"]
      : ["present_simple", "past_simple", "present_continuous", "future_will", "going_to", "present_perfect"];
    return Array.from({ length: 15 }, () => {
      const v = choice(G.verbs), t = choice(tenses), row = choice(v.conj.tenses[t].rows);
      const person = row.person !== "he/she/it" ? row.person.split("/")[0] : choice(["he", "she"]);
      let answer = row.affirmative;
      if (row.person === "he/she/it") answer = answer.replace(/^He\b/, person[0].toUpperCase() + person.slice(1));
      return { prompt: `${person} + ${v.base}`, tense: G.tense_label[t], verb_pt: v.pt, answer };
    });
  }
  if (game === "pronoun_quiz") return shuffleWith(PRONOUN_ITEMS).map(([s, o, a]) => ({ sentence: s, options: shuffleWith(o), answer: a }));
  if (game === "sound_duel") return shuffleWith([...G.sound_pairs, ...EXTRA_PAIRS]).slice(0, 12).map(([a, b]) => { const t = choice([a, b]); return { audio_text: t, options: [a, b], answer: t }; });
  if (game === "dictation_race") return gameWords(I, level, 12).filter(w => w.en.length >= 3).slice(0, 10).map(w => ({ audio_text: w.en, answer: w.en, pt: w.pt }));
  if (game === "word_scramble") {
    return gameWords(I, level, 20).filter(w => w.en.length >= 4 && w.en.length <= 9).slice(0, 10).map(w => {
      let letters = [...w.en]; for (let i = 0; i < 5; i++) { letters = shuffleWith(letters); if (letters.join("") !== w.en) break; }
      return { letters, hint: w.pt.split(",")[0], answer: w.en };
    });
  }
  if (game === "true_false") {
    const ws = gameWords(I, level, 24), out = [];
    for (let i = 0; i + 1 < ws.length; i += 2) { const truth = Math.random() < 0.5; out.push({ en: ws[i].en, pt: (truth ? ws[i].pt : ws[i + 1].pt).split(",")[0], answer: truth, correct_pt: ws[i].pt }); }
    return out;
  }
  if (game === "structure_builder") return shuffleWith(STRUCTURE_ITEMS).slice(0, 12).map(([s, a]) => ({ sentence: s, answer: a }));
  fail(404, "Jogo não encontrado");
}

// ------------------------------------------------------------------ roteador
const routes = [];
const on = (method, pattern, fn) => routes.push([method, new RegExp(`^${pattern}$`), fn]);

on("GET", "/me", async S => me(S));
on("PATCH", "/me", async (S, b) => {
  const p = S.profile;
  if (b.name != null) S.user.name = String(b.name).trim().slice(0, 120);
  for (const f of ["accent", "goals", "minutes_per_day", "study_days", "reminder_time", "strict_sequence", "onboarded"]) if (b[f] != null) p[f] = b[f];
  for (const f of ["preferences", "accessibility", "consents"]) if (b[f] != null) p[f] = { ...(p[f] || {}), ...b[f] };
  return me(S);
});
on("POST", "/auth/(login|register)", async S => ({ token: "local", user: me(S) }));
on("POST", "/auth/logout", async () => ({ ok: true }));
on("GET", "/me/export", async S => ({ app: "english-path", kind: "backup", exported_at: nowIso(), state: S }));
on("POST", "/me/import", async (S, b) => {
  const st = b?.state;
  if (!st || typeof st !== "object" || !st.profile || !st.progress) fail(422, "Arquivo de backup inválido");
  await replace(st); return { ok: true };
});
on("DELETE", "/me/conversations", async S => { S.convs = []; return { ok: true }; });
on("POST", "/me/delete", async () => { await replace({}); return { ok: true }; });

on("GET", "/tts/status", async () => ({ available: false, local_audio: true, voices: {}, default: {} }));

// --- pronúncia e dicionário
on("POST", "/phonetics", async (S, b) => {
  const P = await data("pron"); P._common ||= new Set(P.common);
  const out = {};
  for (let w of (b.words || []).slice(0, 500)) {
    w = String(w).trim().slice(0, 40);
    if (!/^[A-Za-z]+(?:['’][A-Za-z]+)?$/.test(w)) continue;
    const key = w.toLowerCase().replace(/’/g, "'"), rec = P.words[key] || P.words[key.split("'")[0]];
    const [ipa, respelling] = rec ? rec.split("|") : ["", ""];
    out[w.toLowerCase()] = { ipa, respelling, known: !!rec, common: P._common.has(key) || P._common.has(key.split("'")[0]) };
  }
  return out;
});
on("GET", "/dictionary/([^/]+)", async (S, b, [word]) => {
  word = decodeURIComponent(word);
  if (!/^[A-Za-z' ’-]{1,40}$/.test(word)) fail(422, "Palavra inválida");
  const I = await idx(), D = await data("dict_pt"), P = await data("pron");
  const key = word.toLowerCase().replace(/’/g, "'"), rec = P.words[key];
  const [ipa, respelling] = rec ? rec.split("|") : ["", ""];
  const [vbase, vb] = lookupBase(word, w => !!I.vocabByEn[w]?.pt);
  if (vbase) {
    const v = I.vocabByEn[vbase];
    return { word, base: vb, pt: v.pt, pos: v.pos, ipa: ipa || v.ipa, respelling: respelling || v.respelling, example: v.example,
      example_pt: v.example_pt, id: v.id, source: "dicionário do app" };
  }
  const [dbase, db] = lookupBase(word, w => !!D[w]);
  if (dbase) return { word, base: db, pt: D[dbase], ipa, respelling, id: `w:${dbase}`, source: "tradução automática (pode conter erros)" };
  return { word, base: null, pt: null, ipa, respelling, id: null, note: "Tradução não disponível offline para esta palavra." };
});

// --- vocabulário e revisões
on("GET", "/vocabulary", async (S, b, m, q) => {
  const I = await idx(), term = (q.get("q") || "").toLowerCase(), level = q.get("level"), theme = q.get("theme"), pos = q.get("pos");
  const mine = q.get("mine") === "true", favorites = q.get("favorites") === "true";
  let items = [...I.vocab.filter(v => v.pt), ...Object.values(S.custom)];
  if (term) items = items.filter(v => v.en.toLowerCase().includes(term) || v.pt.toLowerCase().includes(term));
  if (level) items = items.filter(v => v.level === level);
  if (theme) items = items.filter(v => v.theme === theme);
  if (pos) items = items.filter(v => v.pos === pos);
  if (mine || favorites) items = items.filter(v => S.vocab[v.id] && (!favorites || S.vocab[v.id].favorite));
  items.sort((a, b) => (a.rank == null) - (b.rank == null) || (a.rank ?? 0) - (b.rank ?? 0) || a.en.localeCompare(b.en));
  const offset = Number(q.get("offset") || 0), limit = Math.min(Number(q.get("limit") || 50), 200);
  return { total: items.length, items: items.slice(offset, offset + limit).map(v => itemOut(v, S.vocab[v.id])),
    themes: [...new Set(I.vocab.map(v => v.theme).filter(Boolean))].sort() };
});
on("POST", "/vocabulary/learn", async (S, b) => {
  const I = await idx(), D = await data("dict_pt"), P = await data("pron"); let added = 0;
  for (let id of (b.item_ids || []).slice(0, 200)) {
    if (typeof id === "string" && id.startsWith("w:")) {
      const w = id.slice(2);
      if (!D[w]) continue;
      if (!S.custom[w]) { const [ipa, respelling] = (P.words[w] || "|").split("|"); S.custom[w] = { id: ++S.seq.custom, en: w, pt: D[w], pos: "", level: "", theme: "minhas palavras", rank: null, ipa, respelling }; }
      id = S.custom[w].id;
    }
    if (vocabItem(I, S, id) && !S.vocab[id]) { S.vocab[id] = newCard(); added++; }
  }
  const total = Object.keys(S.vocab).length;
  if (total >= 100) await award(S, "words_100");
  return { added, total };
});
on("PATCH", "/vocabulary/(\\d+)", async (S, b, [id]) => {
  id = Number(id); const I = await idx();
  if (!vocabItem(I, S, id)) fail(404, "Palavra não encontrada");
  const st = (S.vocab[id] ||= newCard());
  if (b.favorite != null) st.favorite = !!b.favorite;
  if (b.note != null) st.note = String(b.note).slice(0, 2000);
  return { ok: true };
});
on("GET", "/reviews/due", async (S, b, m, q) => {
  const I = await idx(), now = nowIso(), limit = Math.min(Number(q.get("limit") || 20), 100);
  const due = Object.entries(S.vocab).filter(([, st]) => st.due_at <= now).sort((a, b) => a[1].due_at.localeCompare(b[1].due_at));
  const pool = I.vocab.filter(v => v.pt).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9)).slice(0, 400).map(v => v.pt);
  const cards = [];
  due.slice(0, limit).forEach(([id, st], i) => {
    const v = vocabItem(I, S, Number(id)); if (!v) return;
    const mode = st.reps === 0 ? "recognition" : (i % 2 === 0 || st.reps >= 2 ? "production" : "recall");
    const options = mode === "recognition" ? shuffleWith([...sample(pool.filter(p => p !== v.pt), 3), v.pt]) : null;
    cards.push({ ...itemOut(v, st), mode, options });
  });
  return { cards, total_due: due.length };
});
on("POST", "/reviews/(\\d+)/answer", async (S, b, [id]) => {
  id = Number(id); const st = S.vocab[id]; if (!st) fail(404, "Item não está na sua revisão");
  const I = await idx(), v = vocabItem(I, S, id), grade = Number(b.grade);
  if (![0, 1, 2, 3].includes(grade)) fail(422, "Nota inválida");
  const before = st.interval_days, weight = v?.rank && v.rank <= 200 ? 0.85 : 1;
  const [card, due] = schedule(st, grade, new Date(), weight);
  Object.assign(st, card, { due_at: due.toISOString(), last_grade: grade });
  S.reviews.push({ item: id, grade, before, after: card.interval_days, at: nowIso() });
  if (S.reviews.length > 20000) S.reviews.splice(0, S.reviews.length - 20000);
  const fresh = await addXp(S, grade ? 5 : 1);
  if (S.reviews.length >= 50 && await award(S, "reviews_50")) fresh.push("reviews_50");
  if (Object.values(S.vocab).filter(x => x.state === "mastered").length >= 25 && await award(S, "mastered_25")) fresh.push("mastered_25");
  return { state: card.state, interval_days: card.interval_days, due_at: due.toISOString(), achievements: fresh };
});

// --- trilha e aulas
on("GET", "/curriculum", async S => {
  const I = await idx(), unlocked = unlockedSet(I, S), mods = new Map();
  for (const l of I.lessons) {
    const m = I.modules[l.module_id];
    if (!mods.has(m.id)) mods.set(m.id, { id: m.id, level: m.level, title: m.title, description: m.description, lessons: [] });
    const p = S.progress[l.id];
    mods.get(m.id).lessons.push({ id: l.id, slug: l.slug, title: l.title, minutes: l.minutes, objectives: l.objectives,
      status: p ? p.status : (unlocked.has(l.id) ? "available" : "locked"), mastery: p ? round(p.mastery || 0) : null });
  }
  return { levels: LEVELS_ALL, available_levels: ["Pre-A1", "A1", "A2"], modules: [...mods.values()], mastery_threshold: MASTERY_THRESHOLD };
});
on("GET", "/lessons/(\\d+)", async (S, b, [id]) => {
  const I = await idx(), l = I.lessonById[id]; if (!l) fail(404, "Aula não encontrada");
  if (!unlockedSet(I, S).has(l.id)) fail(403, "Aula bloqueada: conclua a anterior com domínio mínimo.");
  const p = S.progress[l.id], words = new Set(l.content.vocab || []);
  return { id: l.id, slug: l.slug, title: l.title, level: I.modules[l.module_id].level, module: I.modules[l.module_id].title,
    objectives: l.objectives, descriptors: l.descriptors, content: l.content, content_version: l.content_version, minutes: l.minutes,
    vocab: I.vocab.filter(v => words.has(v.en)).map(v => ({ id: v.id, en: v.en, pt: v.pt, ipa: v.ipa, respelling: v.respelling, emoji: v.emoji })),
    exercises: (I.exByLesson[l.id] || []).map(e => publicPrompt(I, e)),
    progress: p ? { status: p.status, step: p.step, mastery: p.mastery } : null };
});
on("POST", "/lessons/(\\d+)/start", async (S, b, [id]) => {
  id = Number(id); const I = await idx(), l = I.lessonById[id]; if (!l) fail(404, "Aula não encontrada");
  if (!unlockedSet(I, S).has(id)) fail(403, "Aula bloqueada: conclua a anterior com domínio mínimo.");
  const pend = pending(S);
  if (pend && Number(pend[0]) !== id && S.profile.strict_sequence && !b?.force)
    fail(409, { message: "Você tem uma aula pendente. Conclua-a antes de começar outra.", pending_lesson_id: Number(pend[0]), pending_title: I.lessonById[pend[0]]?.title || "" });
  let p = S.progress[id];
  if (!p) p = S.progress[id] = { status: "in_progress", step: 0, mastery: 0, recognition_score: 0, production_score: 0, started_at: nowIso() };
  else if (p.status !== "in_progress") Object.assign(p, { status: "in_progress", step: 0, started_at: nowIso() });
  p.updated_at = nowIso();
  return { status: p.status, step: p.step };
});
on("POST", "/lessons/(\\d+)/step", async (S, b, [id]) => {
  const p = S.progress[id]; if (!p) fail(404, "Aula não iniciada");
  p.step = Math.max(0, Number(b.step) || 0); p.updated_at = nowIso(); return { ok: true };
});
on("POST", "/exercises/(\\d+)/attempts", async (S, b, [id]) => {
  const I = await idx(), ex = I.exById[id]; if (!ex) fail(404, "Exercício não encontrado");
  const result = gradeExercise(ex.type, ex.prompt, ex.answer, b.response || {}, I.knowledge);
  S.attempts.push({ ex: ex.id, skill: ex.skill, score: Number(result.score), correct: !!result.correct, knowledge: result.knowledge, at: nowIso() });
  if (result.category) {
    S.errors.push({ id: S.seq.err++, category: result.category, topic: I.lessonById[ex.lesson_id]?.title || ex.type, exercise_id: ex.id,
      detail: { type: ex.type, response: b.response, expected: result.expected }, at: nowIso(), resolved: false });
    if (S.errors.length > 1500) S.errors.splice(0, S.errors.length - 1500);
  }
  return { ...result, achievements: await addXp(S, result.correct ? 10 : 2) };
});
on("POST", "/lessons/(\\d+)/complete", async (S, b, [id]) => {
  const I = await idx(), l = I.lessonById[id], p = S.progress[id]; if (!l || !p) fail(404, "Aula não iniciada");
  const s = lessonScores(I, S, l, p.started_at), passed = s.mastery >= MASTERY_THRESHOLD;
  Object.assign(p, { mastery: s.mastery, recognition_score: s.recognition, production_score: s.production, status: passed ? "completed" : "needs_review", updated_at: nowIso() });
  if (passed) p.completed_at = nowIso();
  let added = 0; const words = new Set(l.content.vocab || []);
  for (const v of I.vocab.filter(v => words.has(v.en))) if (!S.vocab[v.id]) { S.vocab[v.id] = newCard(); added++; }
  const fresh = await addXp(S, passed ? 50 : 10);
  if (passed && await award(S, "first_lesson")) fresh.push("first_lesson");
  const errors = S.errors.filter(e => e.at >= p.started_at).slice(-10).reverse();
  return { passed, threshold: MASTERY_THRESHOLD, ...s, vocab_added: added, achievements: fresh, errors: errors.map(e => ({ category: e.category, detail: e.detail })),
    message: passed ? "Parabéns! Você atingiu o domínio mínimo e a próxima aula foi liberada."
      : "Quase lá! Revise os pontos marcados e refaça a aula para liberar a próxima. XP não substitui o domínio." };
});
on("GET", "/learning/plan", async S => {
  const I = await idx(), now = nowIso(), due = Object.values(S.vocab).filter(v => v.due_at <= now).length;
  const pend = pending(S), unlocked = unlockedSet(I, S);
  const next = I.lessons.find(l => unlocked.has(l.id) && S.progress[l.id]?.status !== "completed");
  const weak = {}; for (const e of S.errors.filter(e => !e.resolved).slice(-30)) weak[e.topic] = (weak[e.topic] || 0) + 1;
  const steps = [];
  if (due) steps.push({ kind: "review", title: `Revisar ${due} palavra(s)`, minutes: Math.min(10, Math.max(2, Math.floor(due / 3))), why: "Itens vencidos na revisão espaçada: revisar agora evita o esquecimento." });
  if (pend) { const lp = I.lessonById[pend[0]]; steps.push({ kind: "continue", lesson_id: lp.id, title: `Continuar: ${lp.title}`, step: pend[1].step, minutes: lp.minutes, why: "Você tem uma aula em andamento; retomá-la mantém a sequência." }); }
  else if (next) { const redo = S.progress[next.id]?.status === "needs_review"; steps.push({ kind: "lesson", lesson_id: next.id, title: (redo ? "Refazer: " : "Nova aula: ") + next.title, minutes: next.minutes, why: redo ? "Você ainda não atingiu o domínio mínimo desta aula." : "É a próxima aula liberada na sua trilha." }); }
  const topics = Object.keys(weak);
  if (topics.length) { const t = topics.reduce((a, c) => weak[c] > weak[a] ? c : a); steps.push({ kind: "tutor", title: `Praticar com o professor: ${t}`, minutes: 5, why: `Você errou ${weak[t]} vez(es) recentemente em “${t}”.` }); }
  steps.push({ kind: "game", title: "Jogo rápido de fixação", minutes: 3, why: "Recuperação ativa com variedade de formato." });
  return { steps, due_reviews: due, minutes_per_day: S.profile.minutes_per_day, pending_lesson_id: pend ? Number(pend[0]) : null, streak: S.profile.streak_days, xp: S.profile.xp };
});

// --- nivelamento
on("POST", "/placement/start", async S => {
  const P = await data("placement");
  S.placement = { state: { seed: 1 + Math.floor(Math.random() * 10000), skills: Object.fromEntries(SKILLS.map(s => [s, { level: 1, asked: [], results: [] }])), turn: 0 }, finished: false };
  return { session_id: 1, item: plNext(P, S.placement.state) };
});
on("GET", "/placement/next", async S => {
  if (!S.placement || S.placement.finished) fail(404, "Nenhum nivelamento em andamento");
  return { item: plNext(await data("placement"), S.placement.state) };
});
on("POST", "/placement/answer", async (S, b) => {
  if (!S.placement || S.placement.finished) fail(404, "Nenhum nivelamento em andamento");
  const P = await data("placement"), state = S.placement.state, item = P.items.find(i => i[0] === b.item_id);
  if (!item) fail(422, "item inválido");
  const [, level, skill, , , correctOpt] = item, st = state.skills[skill];
  if (st.asked.includes(b.item_id)) fail(422, "item já respondido");
  const ok = b.choice === correctOpt; st.asked.push(b.item_id); st.results.push({ id: b.item_id, level, correct: ok });
  const li = P.levels.indexOf(level); st.level = ok ? Math.min(P.levels.length - 1, li + 1) : Math.max(0, li - 1); state.turn++;
  const next = plNext(P, state); let result = null;
  if (!next) {
    result = plEstimate(P, state); S.placement.finished = true;
    S.profile.level_estimates = { overall: result.overall, ...Object.fromEntries(Object.entries(result.skills).map(([k, v]) => [k, v.level])) };
    for (const [skill2, v] of Object.entries(result.skills)) if (v.answered) S.assessments.unshift({ kind: "placement", skill: skill2, score: v.correct / v.answered, reference: v.level, at: nowIso() });
    await award(S, "placement_done");
  }
  return { correct: ok, item: next, result };
});

// --- guia de referência
on("GET", "/reference/(verbs|pronouns|structures|sounds)", async (S, b, [k]) => (await data("reference"))[k]);

// --- professor (offline: por regras)
on("GET", "/ai/status", async () => { const T = await data("tutor"); return { provider: "rules", model: null, offline: true, modes: T.modes, scenarios: T.scenarios }; });
on("POST", "/ai/conversations", async (S, b) => {
  const T = await data("tutor"), mode = b.mode || "normal", scenario = b.scenario || "free";
  if (!T.modes[mode] || !T.scenarios[scenario]) fail(422, "Modo ou cenário inválido");
  const conv = { id: S.seq.conv++, mode, scenario, title: T.scenarios[scenario], created_at: nowIso(), messages: [] };
  S.convs.unshift(conv); return { id: conv.id, mode, scenario };
});
on("GET", "/ai/conversations", async S => S.convs.slice(0, 50).map(c => ({ id: c.id, mode: c.mode, scenario: c.scenario, title: c.title, created_at: c.created_at, messages: c.messages.length })));
on("GET", "/ai/conversations/(\\d+)", async (S, b, [id]) => {
  const c = S.convs.find(c => c.id === Number(id)); if (!c) fail(404, "Conversa não encontrada");
  return { id: c.id, mode: c.mode, scenario: c.scenario, messages: c.messages };
});
on("DELETE", "/ai/conversations/(\\d+)", async (S, b, [id]) => { S.convs = S.convs.filter(c => c.id !== Number(id)); return { ok: true }; });
on("POST", "/ai/conversations/(\\d+)/messages", async (S, b, [id]) => {
  const c = S.convs.find(c => c.id === Number(id)); if (!c) fail(404, "Conversa não encontrada");
  const content = String(b.content || "").trim().slice(0, 2000); if (!content) fail(422, "Mensagem vazia");
  const text = await rulesReply(c, c.messages, content), meta = { provider: "rules", offline: true };
  const keep = S.profile.consents?.ai_history !== false;
  if (keep) c.messages.push({ role: "user", content }, { role: "assistant", content: text, meta });
  await addXp(S, 3); await award(S, "tutor_first");
  return { reply: text, meta, saved: keep };
});
on("POST", "/speech/evaluate", async (S, b) => {
  const t = normalize(b.target || ""), h = normalize(b.transcript || ""), score = h ? round(similarity(t, h)) : 0;
  const hw = new Set(h.split(" ")), missed = t.split(" ").filter(w => w && !hw.has(w));
  if (S.profile.consents?.voice) S.speech.push({ target: b.target, transcript: b.transcript, score, at: nowIso() });
  return { score, missed_words: missed, feedback: score >= 0.85 ? "Ótimo! Bem inteligível." : score >= 0.6 ? "Bom! Algumas palavras não foram reconhecidas." : "Tente de novo, mais devagar e articulando.",
    note: "Avaliação de inteligibilidade baseada no reconhecimento de fala do aparelho; não mede sotaque." };
});

// --- jogos
on("GET", "/games", async S => {
  const G = await data("games");
  return Object.entries(G.games).map(([k, v]) => {
    const mine = S.games.filter(g => g.game === k);
    return { key: k, ...v, best: Math.max(0, ...mine.map(g => g.score)), plays: mine.length };
  });
});
on("GET", "/games/([a-z_]+)", async (S, b, [game], q) => {
  const G = await data("games"); if (!G.games[game]) fail(404, "Jogo não encontrado");
  const level = q.get("level") || S.profile.level_estimates?.overall || "A1";
  return { game, ...G.games[game], level, items: await buildRound(game, level) };
});
on("POST", "/games/([a-z_]+)/score", async (S, b, [game]) => {
  const G = await data("games"); if (!G.games[game]) fail(404, "Jogo não encontrado");
  const rec = { game, score: Math.max(0, Number(b.score) || 0), correct: Number(b.correct) || 0, total: Number(b.total) || 0, seconds: Number(b.seconds) || 0, at: nowIso() };
  S.games.push(rec);
  const fresh = await addXp(S, Math.min(30, rec.correct * 2));
  if (S.games.length >= 10 && await award(S, "game_10")) fresh.push("game_10");
  if (rec.total && rec.correct === rec.total && rec.total >= 5 && await award(S, "perfect_game")) fresh.push("perfect_game");
  const best = Math.max(...S.games.filter(g => g.game === game).map(g => g.score));
  return { best, new_record: rec.score >= best, achievements: fresh };
});

// --- progresso
on("GET", "/progress", async S => {
  const T = await data("tutor"), skills = {};
  for (const a of S.attempts) {
    const s = (skills[a.skill] ||= { attempts: 0, score: 0, recognition: [0, 0], production: [0, 0] });
    s.attempts++; s.score += a.score; const k = s[a.knowledge === "production" ? "production" : "recognition"]; k[0] += a.correct ? 1 : 0; k[1]++;
  }
  const skillOut = Object.fromEntries(Object.entries(skills).map(([k, s]) => [k, { attempts: s.attempts, accuracy: round(s.score / s.attempts),
    recognition_accuracy: s.recognition[1] ? round(s.recognition[0] / s.recognition[1]) : null, production_accuracy: s.production[1] ? round(s.production[0] / s.production[1]) : null }]));
  const logs = S.reviews.filter(r => r.before >= 1);
  const vocab = Object.fromEntries(["new", "learning", "review", "mastered", "relearning"].map(s => [s, Object.values(S.vocab).filter(v => v.state === s).length]));
  const lessons = Object.values(S.progress), done = lessons.filter(p => p.status === "completed");
  const errs = {}; for (const e of S.errors.slice(-200)) { const k = `${e.category} · ${e.topic}`; errs[k] = (errs[k] || 0) + 1; }
  const since = todayKey(new Date(Date.now() - 90 * 864e5));
  return {
    skills: skillOut, retention: logs.length ? round(logs.filter(r => r.grade > 0).length / logs.length) : null, retention_reviews: logs.length, vocabulary: vocab,
    lessons: { completed: done.length, needs_review: lessons.filter(p => p.status === "needs_review").length, in_progress: lessons.filter(p => p.status === "in_progress").length,
      avg_mastery: round(done.reduce((a, p) => a + p.mastery, 0) / Math.max(1, done.length)) },
    top_errors: Object.entries(errs).map(([topic, count]) => ({ topic, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    calendar: Object.entries(S.days).filter(([d]) => d >= since).map(([day, v]) => ({ day, xp: v.xp, activities: v.activities })),
    achievements: Object.entries(T.achievements).map(([code, [title, desc]]) => ({ code, title, desc, earned_at: S.achievements[code] || null })),
    level_estimates: S.profile.level_estimates, xp: S.profile.xp, streak: S.profile.streak_days, assessments: S.assessments.slice(0, 20),
    note: "XP e sequência medem consistência; seu avanço é medido por domínio, produção e retenção.",
  };
});

export async function handle(path, opts = {}) {
  const S = await load(), method = (opts.method || "GET").toUpperCase();
  const [p, qs] = path.split("?"), q = new URLSearchParams(qs || "");
  const body = typeof opts.body === "string" ? JSON.parse(opts.body || "{}") : (opts.body || {});
  for (const [m, re, fn] of routes) {
    if (m !== method) continue;
    const match = p.match(re);
    if (match) {
      const out = await fn(S, body, match.slice(1), q);
      if (method !== "GET") { save(); if (path.startsWith("/me/")) await flush(); }
      return out === undefined ? null : JSON.parse(JSON.stringify(out));
    }
  }
  fail(404, "Não disponível na versão offline");
}
