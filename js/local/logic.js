// Lógica pedagógica portada do servidor (services/grading.py, srs.py, placement.py) para rodar no celular, offline.

// ------------------------------------------------------------------ difflib.SequenceMatcher (Ratcliff/Obershelp)
export class SequenceMatcher {
  constructor(a, b) {
    this.a = a; this.b = b; this.b2j = new Map();
    for (let j = 0; j < b.length; j++) { const x = b[j]; if (!this.b2j.has(x)) this.b2j.set(x, []); this.b2j.get(x).push(j); }
    this._blocks = null;
  }
  findLongestMatch(alo, ahi, blo, bhi) {
    let besti = alo, bestj = blo, bestsize = 0, j2len = new Map();
    for (let i = alo; i < ahi; i++) {
      const newj2len = new Map();
      for (const j of this.b2j.get(this.a[i]) || []) {
        if (j < blo) continue; if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1; newj2len.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = newj2len;
    }
    return [besti, bestj, bestsize];
  }
  getMatchingBlocks() {
    if (this._blocks) return this._blocks;
    const la = this.a.length, lb = this.b.length, queue = [[0, la, 0, lb]], blocks = [];
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const [i, j, k] = this.findLongestMatch(alo, ahi, blo, bhi);
      if (k) {
        blocks.push([i, j, k]);
        if (alo < i && blo < j) queue.push([alo, i, blo, j]);
        if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
      }
    }
    blocks.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const out = []; let [i1, j1, k1] = [0, 0, 0];
    for (const [i2, j2, k2] of blocks) {
      if (i1 + k1 === i2 && j1 + k1 === j2) k1 += k2;
      else { if (k1) out.push([i1, j1, k1]); [i1, j1, k1] = [i2, j2, k2]; }
    }
    if (k1) out.push([i1, j1, k1]);
    out.push([la, lb, 0]);
    return (this._blocks = out);
  }
  getOpcodes() {
    let i = 0, j = 0; const ops = [];
    for (const [ai, bj, size] of this.getMatchingBlocks()) {
      const tag = i < ai && j < bj ? "replace" : i < ai ? "delete" : j < bj ? "insert" : "";
      if (tag) ops.push([tag, i, ai, j, bj]);
      i = ai + size; j = bj + size;
      if (size) ops.push(["equal", ai, i, bj, j]);
    }
    return ops;
  }
  ratio() {
    const m = this.getMatchingBlocks().reduce((s, b) => s + b[2], 0), t = this.a.length + this.b.length;
    return t ? 2 * m / t : 1;
  }
}
export const similarity = (a, b) => new SequenceMatcher([...a], [...b]).ratio();

// ------------------------------------------------------------------ correção (grading.py)
const CONTRACTIONS = {
  "i'm": "i am", "you're": "you are", "he's": "he is", "she's": "she is", "it's": "it is",
  "we're": "we are", "they're": "they are", "i've": "i have", "you've": "you have", "we've": "we have",
  "they've": "they have", "i'll": "i will", "you'll": "you will", "he'll": "he will", "she'll": "she will",
  "we'll": "we will", "they'll": "they will", "i'd": "i would", "you'd": "you would",
  "don't": "do not", "doesn't": "does not", "didn't": "did not", "isn't": "is not", "aren't": "are not",
  "wasn't": "was not", "weren't": "were not", "haven't": "have not", "hasn't": "has not",
  "hadn't": "had not", "won't": "will not", "wouldn't": "would not", "can't": "can not",
  "cannot": "can not", "couldn't": "could not", "shouldn't": "should not", "let's": "let us",
  "that's": "that is", "there's": "there is", "what's": "what is", "where's": "where is",
  "who's": "who is", "how's": "how is", "gonna": "going to", "wanna": "want to",
};
const CONTRACTION_RES = Object.entries(CONTRACTIONS).map(([k, v]) => [new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), v]);
const PT_EQUIV = { voce: "voce", vc: "voce", ce: "voce", ta: "esta", to: "estou", pra: "para", pro: "para o" };
const stripAccents = s => s.normalize("NFD").replace(/\p{M}/gu, "");

export function normalize(text, lang = "en") {
  let t = String(text || "").trim().toLowerCase().replace(/’/g, "'").replace(/`/g, "'");
  if (lang === "en") for (const [re, v] of CONTRACTION_RES) t = t.replace(re, v);
  t = t.replace(/[^\p{L}\p{N}_\s']/gu, " ");
  if (lang === "pt") {
    t = stripAccents(t.replace(/'/g, ""));
    t = t.split(/\s+/).map(w => PT_EQUIV[w] || w).join(" ");
  }
  return t.replace(/\s+/g, " ").trim();
}

function wordDiff(user, expected) {
  const u = user.split(" ").filter(Boolean), e = expected.split(" ").filter(Boolean), out = [];
  for (const [op, i1, i2, j1, j2] of new SequenceMatcher(u, e).getOpcodes()) {
    if (op === "equal") out.push({ op: "ok", text: u.slice(i1, i2).join(" ") });
    else if (op === "replace") out.push({ op: "wrong", text: u.slice(i1, i2).join(" "), expected: e.slice(j1, j2).join(" ") });
    else if (op === "delete") out.push({ op: "extra", text: u.slice(i1, i2).join(" ") });
    else out.push({ op: "missing", expected: e.slice(j1, j2).join(" ") });
  }
  return out;
}

export function gradeText(response, accepted, lang = "en", typoTolerance = 0.88) {
  const userN = normalize(response, lang);
  if (!userN) return { correct: false, score: 0, verdict: "empty", best: accepted[0] || "" };
  let best = "", bestSim = 0;
  for (const a of accepted) {
    const aN = normalize(a, lang);
    if (userN === aN) return { correct: true, score: 1, verdict: "exact", best: a };
    const s = similarity(userN, aN);
    if (s > bestSim) { best = a; bestSim = s; }
  }
  const diff = wordDiff(userN, normalize(best, lang));
  if (bestSim >= typoTolerance) return { correct: true, score: 0.8, verdict: "typo", best, diff };
  return { correct: false, score: Math.round(bestSim * 0.5 * 100) / 100, verdict: "wrong", best, diff };
}

export function gradeExercise(type, prompt, answer, response, knowledgeByType) {
  const explanation = answer.explanation || "";
  let category = answer.error_category || "grammar", result;
  if (["multiple_choice", "context_choice", "synonym_antonym", "image_choice", "listen_choice"].includes(type)) {
    const ok = response.choice === answer.correct;
    result = { correct: ok, score: ok ? 1 : 0, expected: answer.correct };
  } else if (type === "match_pairs") {
    const pairs = Object.fromEntries(prompt.pairs || []), given = response.pairs || {};
    const hits = Object.entries(given).filter(([k, v]) => pairs[k] === v).length, total = Object.keys(pairs).length || 1;
    result = { correct: hits === total, score: hits / total, expected: pairs, hits, total };
  } else if (type === "order_words") {
    const g = gradeText((response.order || []).join(" "), answer.accepted || [answer.text || ""], "en", 1.01);
    result = { correct: g.correct, score: g.score, expected: g.best, diff: g.diff };
  } else if (type === "dialogue_order") {
    const given = response.order || [], expected = answer.order || [];
    const ok = JSON.stringify(given) === JSON.stringify(expected);
    const pos = given.filter((a, i) => a === expected[i]).length;
    result = { correct: ok, score: pos / Math.max(1, expected.length), expected };
  } else if (["fill_blank", "find_error", "translate_pt_en", "dictation", "image_word", "conjugate"].includes(type)) {
    const g = gradeText(response.text || "", answer.accepted || [answer.text || ""], "en");
    result = { correct: g.correct, score: g.score, expected: g.best, verdict: g.verdict, diff: g.diff };
    if (g.verdict === "typo") category = "spelling";
  } else if (type === "translate_en_pt") {
    const g = gradeText(response.text || "", answer.accepted || [answer.text || ""], "pt", 0.82);
    result = { correct: g.correct, score: g.score, expected: g.best, verdict: g.verdict, diff: g.diff };
    category = "lexical";
  } else if (type === "speak_repeat") {
    const target = normalize(prompt.text || ""), heard = normalize(response.transcript || "");
    const s = heard ? similarity(heard, target) : 0;
    result = { correct: s >= (answer.threshold ?? 0.75), score: Math.round(s * 100) / 100, expected: prompt.text || "",
      heard: response.transcript || "", diff: wordDiff(heard, target) };
    category = "pronunciation";
  } else if (type === "open_question") {
    const text = String(response.text || "").trim(), words = text.match(/[A-Za-z']+/g) || [];
    const minWords = answer.min_words ?? 3, norm = normalize(text);
    const missing = (answer.must_include || []).map(r => normalize(r)).filter(r => !norm.includes(r));
    const ok = words.length >= minWords && !missing.length;
    result = { correct: ok, score: ok ? 1 : (words.length >= minWords ? 0.5 : 0), expected: answer.model_answer || "", missing, uncertain: true };
  } else {
    result = { correct: false, score: 0, expected: null, error: `tipo desconhecido: ${type}` };
  }
  Object.assign(result, {
    explanation, alternatives: answer.alternatives || [],
    category: result.correct && result.verdict !== "typo" ? null : category,
    knowledge: knowledgeByType[type] || "recognition", can_retry: !result.correct,
  });
  if (result.verdict === "typo") result.note = "Quase perfeito! Confira a ortografia.";
  return result;
}

// ------------------------------------------------------------------ repetição espaçada (srs.py)
const BASELINE = [1, 3, 7, 14, 30], MASTERED_DAYS = 21, MIN_EASE = 1.3, MAX_EASE = 3.0;
const r2 = x => Math.round(x * 100) / 100;
export function schedule(card, grade, now = new Date(), weight = 1) {
  const c = { state: card.state || "new", interval_days: card.interval_days || 0, ease: card.ease || 2.5, reps: card.reps || 0, lapses: card.lapses || 0 };
  if (grade === 0) {
    c.lapses += c.reps > 0 ? 1 : 0; c.ease = Math.max(MIN_EASE, c.ease - 0.2);
    c.state = ["review", "mastered"].includes(card.state) ? "relearning" : "learning"; c.reps = 0; c.interval_days = 0;
    return [c, new Date(now.getTime() + 10 * 60e3)];
  }
  if (grade === 1) { c.ease = Math.max(MIN_EASE, c.ease - 0.15); c.interval_days = c.interval_days ? Math.max(1, r2(c.interval_days * 1.2)) : 1; }
  else if (grade === 2) c.interval_days = c.reps < BASELINE.length ? Math.max(BASELINE[c.reps], c.interval_days) : r2(c.interval_days * c.ease);
  else {
    c.ease = Math.min(MAX_EASE, c.ease + 0.15);
    const base = c.reps < BASELINE.length ? BASELINE[Math.min(c.reps + 1, BASELINE.length - 1)] : c.interval_days * c.ease;
    c.interval_days = r2(Math.max(base, c.interval_days * c.ease * 1.3));
  }
  c.interval_days = r2(Math.max(1, c.interval_days * weight)); c.reps += 1;
  c.state = c.interval_days >= MASTERED_DAYS ? "mastered" : c.reps >= 2 ? "review" : "learning";
  return [c, new Date(now.getTime() + c.interval_days * 864e5)];
}

// ------------------------------------------------------------------ aleatório com semente (para o nivelamento)
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const strHash = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
export function shuffleWith(arr, rand = Math.random) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const sample = (arr, n, rand = Math.random) => shuffleWith(arr, rand).slice(0, n);
export const choice = (arr, rand = Math.random) => arr[Math.floor(rand() * arr.length)];
