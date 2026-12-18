// Núcleo: API, estado, voz, anotação de pronúncia, markdown e utilitários de UI.
// LOCAL = versão offline (celular/GitHub Pages): o "servidor" roda no próprio aparelho (js/local/server.js).
export const LOCAL = !!window.APP_LOCAL;
export const state = { user: null, token: LOCAL ? "local" : localStorage.getItem("token"), dueCount: 0 };

// ------------------------------------------------------------------ API
let localServer = null;
export async function api(path, opts = {}) {
  if (LOCAL) { localServer ||= import("./local/server.js"); return (await localServer).handle(path, opts); }
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`/api${path}`, { ...opts, headers, body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body });
  if (res.status === 401 && state.token) { logoutLocal(); location.hash = "#/login"; throw new Error("Sessão expirada"); }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
  if (!res.ok) { const err = new Error(typeof data?.detail === "string" ? data.detail : data?.detail?.message || "Erro"); err.status = res.status; err.data = data?.detail; throw err; }
  return data;
}
export function logoutLocal() { state.user = null; if (LOCAL) return; state.token = null; localStorage.removeItem("token"); }

// ------------------------------------------------------------------ DOM helpers
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
export function toast(msg, ms = 2600) {
  const t = document.createElement("div"); t.className = "toast"; t.role = "status"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ------------------------------------------------------------------ Ilustrações 3D (Fluent Emoji, Microsoft, licença MIT)
// Troca automaticamente os emojis do texto por imagens 3D — ficam iguais em qualquer aparelho.
let EMOJI_SET = null;
async function loadEmoji() {
  try { EMOJI_SET = new Set(await (await fetch("./emoji/available.json")).json()); } catch { EMOJI_SET = new Set(); }
}
const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*/gu;
const emojiKey = e => [...e].filter(c => c !== "\uFE0F").map(c => c.codePointAt(0).toString(16)).join("-");
const NO_FLUENT = new Set(["SCRIPT", "STYLE", "TEXTAREA", "OPTION", "SELECT", "INPUT", "TITLE", "RT", "CODE"]);
export function fluentify(root) {
  if (!EMOJI_SET?.size || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
    const p = n.parentNode; if (!p || NO_FLUENT.has(p.nodeName) || p.closest?.(".no-fluent")) return NodeFilter.FILTER_REJECT;
    EMOJI_RE.lastIndex = 0; return EMOJI_RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
  } });
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const s = n.nodeValue, frag = document.createDocumentFragment(); let last = 0, changed = false;
    for (const m of s.matchAll(EMOJI_RE)) {
      const k = emojiKey(m[0]); if (!EMOJI_SET.has(k)) continue;
      frag.append(s.slice(last, m.index));
      const img = document.createElement("img"); img.className = "emo"; img.src = `./emoji/${k}.webp`;
      img.alt = m[0]; img.draggable = false; img.decoding = "async";
      frag.append(img); last = m.index + m[0].length; changed = true;
    }
    if (changed) { frag.append(s.slice(last)); n.replaceWith(frag); }
  }
}
export async function startFluent() {
  await loadEmoji(); fluentify(document.body);
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType === 1) fluentify(n); else if (n.nodeType === 3 && n.parentNode) fluentify(n.parentNode);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

// Marca texto como inglês: será anotado com a pronúncia figurada embaixo de cada palavra.
export const en = (text, cls = "") => `<span class="en ${cls}" lang="en">${esc(text)}</span>`;

// ------------------------------------------------------------------ Markdown mínimo (conteúdo próprio, já confiável; ainda assim escapado)
export function md(src) {
  const lines = esc(src || "").split("\n"); let html = "", inList = false, table = [];
  const inline = s => s.replace(/~~(.+?)~~/g, "<del>$1</del>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>").replace(/_(.+?)_/g, "<em>$1</em>");
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter(r => !/^\|\s*-+/.test(r)).map(r => r.replace(/^\||\|$/g, "").split("|").map(c => inline(c.trim())));
    html += `<div class="scroll-x"><table><thead><tr>${rows[0].map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    table = [];
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (l.startsWith("|")) { if (inList) { html += "</ul>"; inList = false; } table.push(l); continue; }
    flushTable();
    if (/^- /.test(l)) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${inline(l.slice(2))}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    if (/^### /.test(l)) html += `<h3>${inline(l.slice(4))}</h3>`;
    else if (l.trim()) html += `<p>${inline(l)}</p>`;
  }
  flushTable(); if (inList) html += "</ul>";
  return `<div class="md">${html}</div>`;
}

// ------------------------------------------------------------------ Voz
// 1º: voz neural gerada no PC (Kokoro, /api/tts) — natural e igual em qualquer aparelho.
// 2º (reserva): voz do navegador (Web Speech API), escolhendo a de melhor qualidade instalada.
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices(); }
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
export function accent() { return state.user?.profile?.accent || "en-US"; }

let neural = { token: null, status: null };
export function voiceStatus() {
  if (!state.token) return Promise.resolve(null);
  if (neural.token !== state.token) neural = { token: state.token, status: api("/tts/status").catch(() => null) };
  return neural.status;
}
const audioCache = new Map(); let player = null, speakSeq = 0;
function getPlayer() { return player ||= new Audio(); }
// iOS/Safari só deixa tocar áudio depois de um toque: "destrava" o player no primeiro toque.
document.addEventListener("pointerdown", () => {
  const p = getPlayer(); if (p.dataset.unlocked) return; p.dataset.unlocked = "1";
  p.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="; p.play().catch(() => {});
}, { once: true, capture: true });

async function neuralUrl(text, lang, voice, speed) {
  const key = `${lang}|${voice || ""}|${speed}|${text}`;
  if (audioCache.has(key)) return audioCache.get(key);
  const q = new URLSearchParams({ text, lang, speed: String(speed) }); if (voice) q.set("voice", voice);
  const res = await fetch(`/api/tts?${q}`, { headers: { Authorization: `Bearer ${state.token}` } });
  if (!res.ok) throw new Error(`tts ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  if (audioCache.size > 300) { const [k, u] = audioCache.entries().next().value; URL.revokeObjectURL(u); audioCache.delete(k); }
  audioCache.set(key, url); return url;
}
// Pacote de áudio offline: audio/index.json mapeia o texto normalizado → arquivo MP3.
export const audioKey = t => String(t).toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
let packIndex = null;
async function packAudio(text) {
  packIndex ||= fetch(new URL("../audio/index.json", import.meta.url)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const file = (await packIndex)[audioKey(text)];
  return file ? new URL(`../audio/${file}`, import.meta.url).href : null;
}
function speakBrowser(text, rate, lang) {
  if (!("speechSynthesis" in window)) { toast("Seu navegador não suporta áudio por voz."); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate;
  const best = /natural|neural|online|enhanced|premium|google|siri|samantha|aria|jenny/i;
  const v = voices.find(v => v.lang.replace("_", "-") === lang && best.test(v.name)) || voices.find(v => v.lang.replace("_", "-") === lang) || voices.find(v => v.lang.startsWith(lang.slice(0, 2)));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
export async function speak(text, { rate = 0.95, lang } = {}) {
  text = String(text || "").trim(); if (!text) return;
  const l = lang || accent(), seq = ++speakSeq;
  const short = l.startsWith("pt") ? "pt" : l === "en-GB" ? "gb" : "en";
  const prefs = state.user?.profile?.preferences || {};
  getPlayer().pause(); if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (LOCAL && prefs.voice_engine !== "browser" && short !== "pt") {
    // Offline: áudios da voz neural já gravados para o conteúdo do curso; o resto usa a voz do aparelho.
    try {
      const url = await packAudio(text);
      if (url && seq === speakSeq) { const p = getPlayer(); p.src = url; p.playbackRate = rate < 0.8 ? 0.72 : 1; await p.play(); return; }
    } catch (e) { console.warn("áudio gravado falhou:", e.message); }
  } else if (!LOCAL && prefs.voice_engine !== "browser") {
    try {
      const st = await voiceStatus();
      if (st?.available) {
        const speed = Math.min(1.3, Math.max(0.6, Math.round((rate + 0.05) * 100) / 100));
        const url = await neuralUrl(text, short, prefs[`voice_${short}`], speed);
        if (seq !== speakSeq) return; // outra fala começou enquanto esta carregava
        const p = getPlayer(); p.src = url; p.playbackRate = 1; await p.play(); return;
      }
    } catch (e) { console.warn("voz neural falhou, usando a do navegador:", e.message); }
  }
  if (seq === speakSeq) speakBrowser(text, rate, l);
}
export const speakPt = text => speak(text, { lang: "pt-BR", rate: 1 });
export function canListen() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }
export function listen({ lang } = {}) {
  return new Promise((resolve, reject) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { reject(new Error("Reconhecimento de fala indisponível neste navegador (use Chrome ou Edge).")); return; }
    const r = new SR(); r.lang = lang || accent(); r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = e => resolve(e.results[0][0].transcript); r.onerror = e => reject(new Error(e.error === "not-allowed" ? "Permissão de microfone negada." : "Não consegui ouvir. Tente de novo."));
    r.onend = () => resolve(""); r.start();
  });
}

// ------------------------------------------------------------------ Pronúncia figurada embaixo de cada palavra
const PRON_KEY = "pron-cache-v2";
localStorage.removeItem("pron-cache-v1");
const pronCache = new Map(Object.entries(JSON.parse(localStorage.getItem(PRON_KEY) || "{}")));
let saveTimer;
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { const o = Object.fromEntries([...pronCache].slice(-4000)); localStorage.setItem(PRON_KEY, JSON.stringify(o)); }, 800); }
// Tokeniza com letras acentuadas (para não partir "inglês"); só palavras ASCII são candidatas a inglês.
const WORD_RE = /\p{L}+(?:['’]\p{L}+)?/gu;
const ASCII_WORD = /^[A-Za-z]+(?:['’][A-Za-z]+)?$/;
// Palavras comuns do português que também existem no dicionário inglês (evita anotar português em textos mistos)
const PT_STOP = new Set("a o e é as os um uma de da do das dos em no na nos nas por para com sem que se não mais mas como ou eu tu ele ela nós vós eles elas me te lhe seu sua meu minha isso isto aqui ali lá já só bem mal muito pouco hoje ontem amanhã sim também quando onde porque qual quem tem ter ser estar foi vai vou dia ano casa sobre entre até depois antes ainda sempre nunca use usa veja dica regra exemplo frase frases verbo verbos ao aos à às pra pro the e.g ex nota tipo modo modos sua seus suas data pare fale diga".split(" "));

async function fetchPron(words) {
  const missing = [...new Set(words.filter(w => ASCII_WORD.test(w)).map(w => w.toLowerCase()))].filter(w => !pronCache.has(w));
  for (let i = 0; i < missing.length; i += 400) {
    const chunk = missing.slice(i, i + 400);
    try {
      const res = await api("/phonetics", { method: "POST", body: { words: chunk } });
      for (const w of chunk) pronCache.set(w, res[w] || null);
    } catch { /* offline: sem anotação */ }
  }
  persist();
}

function wrapText(node, mixed) {
  const text = node.nodeValue; WORD_RE.lastIndex = 0;
  if (!WORD_RE.test(text)) return; WORD_RE.lastIndex = 0;
  const frag = document.createDocumentFragment(); let last = 0, m;
  while ((m = WORD_RE.exec(text))) {
    const w = m[0], key = w.toLowerCase(), p = pronCache.get(key);
    if (!ASCII_WORD.test(w)) continue;
    // Texto misto: só palavras do léxico inglês do app (1000 palavras + todo o inglês das aulas e do guia)
    if (mixed && (PT_STOP.has(key) || !p || !p.common)) continue;
    frag.append(text.slice(last, m.index));
    const span = document.createElement("span"); span.className = "w"; span.dataset.w = w;
    if (!node.parentElement.closest(".nopop")) {
      span.tabIndex = 0; span.setAttribute("role", "button");
      span.setAttribute("aria-label", `${w}${p ? ", pronúncia " + p.respelling : ""}. Toque para ouvir e traduzir.`);
    }
    if (p && p.respelling) span.innerHTML = `<ruby>${esc(w)}<rt aria-hidden="true">${esc(p.respelling)}</rt></ruby>`; else span.textContent = w;
    frag.append(span); last = m.index + w.length;
  }
  frag.append(text.slice(last)); node.replaceWith(frag);
}

function textNodes(el) {
  const out = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest(".w, rt, script, style, textarea, input") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  while (walker.nextNode()) out.push(walker.currentNode); return out;
}

/** Anota todos os elementos .en (inglês puro) e .mixed (texto misto PT/EN: só palavras inglesas reconhecidas). */
export async function annotate(root = document) {
  const pure = $$(".en:not([data-done])", root), mixed = $$(".mixed:not([data-done])", root);
  const els = [...pure.map(e => [e, false]), ...mixed.map(e => [e, true])];
  if (!els.length) return;
  const words = []; for (const [el] of els) for (const n of textNodes(el)) words.push(...(n.nodeValue.match(WORD_RE) || []));
  await fetchPron(words);
  for (const [el, isMixed] of els) { for (const n of textNodes(el)) wrapText(n, isMixed); el.dataset.done = "1"; }
}

// ------------------------------------------------------------------ Popover: ouvir pronúncia ou ver tradução
let pop;
export function closePopover() { pop?.remove(); pop = null; }
async function openPopover(target) {
  closePopover(); const word = target.dataset.w; const p = pronCache.get(word.toLowerCase());
  pop = document.createElement("div"); pop.className = "popover"; pop.role = "dialog"; pop.setAttribute("aria-label", `Palavra ${word}`);
  pop.innerHTML = `<div class="row"><span class="pw" lang="en">${esc(word)}</span><span class="spacer"></span><button class="icon-btn" data-a="close" aria-label="Fechar">✕</button></div>
    <div class="muted">${p ? `<span>pronúncia: <b>${esc(p.respelling)}</b></span> · <span class="ipa">${esc(p.ipa)}</span>` : ""}</div>
    <div class="row" style="margin:10px 0"><button class="btn small primary" data-a="say">🔊 Ouvir</button><button class="btn small" data-a="slow">🐢 Devagar</button><button class="btn small" data-a="tr">🇧🇷 Tradução</button></div>
    <div data-a="out" aria-live="polite" class="small"></div>`;
  document.body.appendChild(pop);
  const r = target.getBoundingClientRect();
  pop.style.top = `${window.scrollY + r.bottom + 8}px`; pop.style.left = `${Math.max(8, Math.min(window.scrollX + r.left - 20, window.scrollX + innerWidth - pop.offsetWidth - 8))}px`;
  pop.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "close") closePopover();
    if (a === "say") speak(word); if (a === "slow") speak(word, { rate: 0.6 });
    if (a === "tr") {
      const out = $("[data-a=out]", pop); out.textContent = "Buscando…";
      try {
        const d = await api(`/dictionary/${encodeURIComponent(word)}`);
        out.innerHTML = d.pt ? `<div><b>${esc(d.pt)}</b>${d.base ? ` <span class="muted">(de “${esc(d.base)}”)</span>` : ""}</div>
          ${d.example ? `<div class="muted" style="margin-top:6px"><i lang="en">${esc(d.example)}</i><br>${esc(d.example_pt)}</div>` : ""}
          ${d.source ? `<div class="muted small" style="margin-top:4px">Fonte: ${esc(d.source)}</div>` : ""}
          ${d.id && state.token ? `<button class="btn small" style="margin-top:8px" data-a="learn" data-id="${d.id}">＋ Adicionar à revisão</button>` : ""}`
          : `<span class="muted">${esc(d.note || "Sem tradução.")}</span>`;
      } catch (err) { out.textContent = err.message; }
    }
    if (a === "learn") { const id = e.target.dataset.id; await api("/vocabulary/learn", { method: "POST", body: { item_ids: [/^\d+$/.test(id) ? Number(id) : id] } }); toast("Adicionada às suas revisões ✓"); }
  });
  $("[data-a=say]", pop).focus();
}
document.addEventListener("click", e => { const w = e.target.closest(".w"); if (w && w.closest(".nopop")) { closePopover(); return; } if (w) { e.preventDefault(); openPopover(w); } else if (pop && !e.target.closest(".popover")) closePopover(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closePopover(); if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("w")) { e.preventDefault(); openPopover(e.target); } });

// ------------------------------------------------------------------ Preferências visuais
export function applyPrefs() {
  const p = state.user?.profile || {}; const prefs = p.preferences || {}; const acc = p.accessibility || {};
  const theme = prefs.theme === "dark" || (prefs.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty("--font-scale", acc.font_scale || 1);
  document.body.classList.toggle("hide-pron", prefs.show_pronunciation === false);
  document.body.classList.toggle("reduce-motion", !!acc.reduce_motion);
}

export const LEVEL_NAMES = { "Pre-A1": "Pré-A1 · Primeiros passos", A1: "A1 · Iniciante", A2: "A2 · Básico", B1: "B1 · Intermediário", B2: "B2 · Intermediário superior", C1: "C1 · Avançado", C2: "C2 · Proficiente" };
export const SKILL_NAMES = { vocabulary: "Vocabulário", grammar: "Gramática", reading: "Leitura", listening: "Compreensão auditiva", writing: "Escrita", speaking: "Fala", pronunciation: "Pronúncia" };
export const ACH_ICONS = { first_lesson: "🎓", placement_done: "🧭", streak_3: "🔥", streak_7: "🏆", reviews_50: "🧠", words_100: "📚", mastered_25: "💎", tutor_first: "💬", game_10: "🎮", perfect_game: "⭐", level_a1: "🥇" };
