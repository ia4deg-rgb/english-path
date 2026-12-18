// Armazenamento do progresso no próprio aparelho (IndexedDB). Nada sai do celular.
const DB_NAME = "english-path", STORE = "kv", KEY = "state";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idb(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode), st = tx.objectStore(STORE), req = fn(st);
    tx.oncomplete = () => resolve(req?.result); tx.onerror = () => reject(tx.error);
  });
}

export function emptyState() {
  const now = new Date().toISOString();
  return {
    version: 1, created_at: now,
    user: { id: 1, email: "", name: "", is_admin: false },
    profile: {
      onboarded: false, accent: "en-US", support_language: "pt-BR", goals: [], minutes_per_day: 20, study_days: [0, 1, 2, 3, 4],
      reminder_time: "19:00", level_estimates: {}, preferences: { show_pronunciation: true, theme: "auto" }, accessibility: {},
      consents: { ai_history: true, voice: false }, strict_sequence: true, xp: 0, streak_days: 0, last_study_date: null,
    },
    progress: {}, attempts: [], errors: [], vocab: {}, custom: {}, reviews: [], placement: null, assessments: [],
    convs: [], games: [], achievements: {}, days: {}, speech: [], seq: { conv: 1, err: 1, custom: 900000 },
  };
}

let state = null, timer = null;
export async function load() {
  if (state) return state;
  try { state = await idb("readonly", st => st.get(KEY)); } catch { state = null; }
  if (!state) {
    // Fallback (ex.: navegação privada sem IndexedDB)
    try { state = JSON.parse(localStorage.getItem("ep-state") || "null"); } catch { state = null; }
  }
  state = { ...emptyState(), ...(state || {}) };
  try { navigator.storage?.persist?.(); } catch { /* opcional */ }
  return state;
}
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}
export async function flush() {
  clearTimeout(timer);
  if (!state) return;
  try { await idb("readwrite", st => st.put(state, KEY)); }
  catch { try { localStorage.setItem("ep-state", JSON.stringify(state)); } catch { /* sem espaço */ } }
}
export async function replace(newState) {
  state = { ...emptyState(), ...newState }; await flush(); return state;
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
window.addEventListener("pagehide", () => flush());
