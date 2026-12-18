import { $, LOCAL, annotate, api, applyPrefs, closePopover, logoutLocal, startFluent, state } from "./core.js";
import { viewHome, viewLogin, viewOnboarding, viewPlacement } from "./views/start.js";
import { viewCourses, viewLesson } from "./views/learn.js";
import { viewGuide, viewReviews, viewVocab } from "./views/words.js";
import { viewGame, viewGames, viewTutor } from "./views/practice.js";
import { viewAdmin, viewProfile, viewProgress } from "./views/me.js";

const NAV = [
  ["home", "🏠", "Início"], ["courses", "📘", "Cursos"], ["tutor", "💬", "Professor IA"], ["games", "🎮", "Jogos"],
  ["vocab", "📚", "Vocabulário"], ["reviews", "🔁", "Revisões"], ["guide", "🧭", "Guia"], ["progress", "📈", "Progresso"], ["profile", "⚙️", "Perfil"],
];
const MOBILE = ["home", "courses", "games", "reviews", "more"];

function viewMore(main) {
  const items = [...NAV, ...(state.user?.is_admin ? [["admin", "🛠️", "Admin"]] : [])];
  main.innerHTML = `<h1>Mais</h1><div class="grid">${items.map(([k, i, t]) => `<a class="card" href="#/${k}" style="text-decoration:none;color:inherit;display:flex;gap:12px;align-items:center"><span style="font-size:1.6rem" aria-hidden="true">${i}</span><b>${t}</b></a>`).join("")}</div>`;
}

const ROUTES = {
  login: viewLogin, onboarding: viewOnboarding, placement: viewPlacement, home: viewHome, courses: viewCourses, lesson: viewLesson,
  vocab: viewVocab, reviews: viewReviews, guide: viewGuide, tutor: viewTutor, games: viewGames, game: viewGame,
  progress: viewProgress, profile: viewProfile, admin: viewAdmin, more: viewMore,
};

function shell() {
  const isAdmin = state.user?.is_admin;
  const items = [...NAV, ...(isAdmin ? [["admin", "🛠️", "Admin"]] : [])];
  document.body.innerHTML = `<a class="skip" href="#main">Pular para o conteúdo</a><div class="layout">
    <nav class="sidenav" aria-label="Navegação principal"><div class="brand"><img src="./icon.svg" alt="" width="34" height="34"><span>English Path</span></div>
      ${items.map(([k, i, t]) => `<a class="navlink" href="#/${k}" data-nav="${k}"><span class="ico" aria-hidden="true">${i}</span>${t}${k === "reviews" ? `<span class="badge" data-due hidden></span>` : ""}</a>`).join("")}
    </nav><main id="main" tabindex="-1"></main></div>
    <nav class="bottomnav" aria-label="Navegação rápida">${[...NAV, ["more", "🗂️", "Mais"]].filter(n => MOBILE.includes(n[0])).map(([k, i, t]) => `<a href="#/${k}" data-nav="${k}"><span class="ico" aria-hidden="true">${i}</span>${t}</a>`).join("")}</nav>`;
}

async function refreshDue() {
  try {
    const d = await api("/reviews/due?limit=1"); state.dueCount = d.total_due;
    const b = $("[data-due]"); if (b) { b.hidden = !d.total_due; b.textContent = d.total_due; }
  } catch { /* ignore */ }
}

export async function route() {
  closePopover();
  const [name, ...args] = (location.hash.replace(/^#\/?/, "") || "home").split("/");
  if (!state.token && name !== "login") { location.hash = "#/login"; return; }
  if (state.token && !state.user) {
    try { state.user = await api("/me"); } catch { logoutLocal(); location.hash = "#/login"; return; }
  }
  applyPrefs();
  if (name === "login" && LOCAL) { location.hash = "#/home"; return; }
  if (name === "login") { document.body.innerHTML = `<main id="main"></main>`; await viewLogin($("#main")); return; }
  if (state.user && !state.user.profile.onboarded && name !== "onboarding" && name !== "placement") { location.hash = "#/onboarding"; return; }
  if (!$(".layout")) shell();
  document.querySelectorAll("[data-nav]").forEach(a => a.toggleAttribute("aria-current", false));
  const navKey = name === "lesson" ? "courses" : name === "game" ? "games" : ["tutor", "vocab", "guide", "progress", "profile", "admin"].includes(name) && innerWidth <= 820 ? "more" : name;
  document.querySelectorAll(`[data-nav="${navKey}"]`).forEach(a => a.setAttribute("aria-current", "page"));
  const main = $("#main"); main.innerHTML = `<p class="muted" role="status">Carregando…</p>`;
  const view = ROUTES[name] || viewHome;
  try { await view(main, ...args); } catch (err) { main.innerHTML = `<div class="card"><h2>Ops!</h2><p>${err.message}</p><a class="btn" href="#/home">Voltar ao início</a></div>`; console.error(err); }
  await annotate(main);
  main.focus({ preventScroll: true }); window.scrollTo(0, 0);
  refreshDue();
}

export function rerenderShell() { document.body.innerHTML = ""; }

window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", () => { startFluent(); route(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

// Lembrete local de estudo (somente enquanto o app estiver aberto; push remoto fica para pós-MVP)
setInterval(() => {
  const p = state.user?.profile; if (!p || !("Notification" in window) || Notification.permission !== "granted") return;
  const now = new Date(), hhmm = now.toTimeString().slice(0, 5), today = now.toISOString().slice(0, 10);
  if (hhmm === p.reminder_time && p.last_study_date !== today && localStorage.getItem("reminded") !== today) {
    new Notification("Hora do inglês! 🇺🇸", { body: state.dueCount ? `${state.dueCount} revisões esperando por você.` : "Que tal uma aula rápida hoje?" });
    localStorage.setItem("reminded", today);
  }
}, 30_000);
