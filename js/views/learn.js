import { $, $$, LEVEL_NAMES, annotate, api, en, esc, md, speak, state, toast } from "../core.js";
import { renderExercise } from "../exercises.js";

const STATUS = { completed: ["ok", "✓ Dominada"], needs_review: ["warn", "↺ Revisar"], in_progress: ["pri", "▶ Em andamento"], available: ["", "Disponível"], locked: ["", "🔒 Bloqueada"] };

export async function viewCourses(main) {
  const cur = await api("/curriculum");
  const byLevel = {}; cur.modules.forEach(m => (byLevel[m.level] ||= []).push(m));
  main.innerHTML = `<h1>Cursos</h1><p class="sub">Trilha CEFR do Pré-A1 ao C2. Cada aula é liberada quando você atinge <b>${Math.round(cur.mastery_threshold * 100)}% de domínio</b> na anterior — XP não pula etapas.</p>
    ${cur.levels.map(lvl => byLevel[lvl] ? byLevel[lvl].map(m => `<section class="card"><div class="row"><span class="pill pri">${lvl}</span><h2 style="margin:0">${esc(m.title)}</h2></div><p class="muted">${esc(m.description)}</p>
      ${m.lessons.map(l => { const [c, t] = STATUS[l.status]; return `<div class="row" style="padding:10px 0;border-top:1px solid var(--border)">
        <div style="flex:1;min-width:200px"><b>${esc(l.title)}</b><div class="muted small">${l.minutes} min · ${esc(l.objectives[0] || "")}</div></div>
        <span class="pill ${c}">${t}${l.mastery != null && l.status !== "in_progress" ? ` · ${Math.round(l.mastery * 100)}%` : ""}</span>
        ${l.status === "locked" ? `<button class="btn small" disabled aria-label="Aula bloqueada">Bloqueada</button>` : `<a class="btn small ${l.status === "in_progress" || l.status === "available" ? "primary" : ""}" href="#/lesson/${l.id}">${l.status === "in_progress" ? "Continuar" : l.status === "completed" ? "Rever" : l.status === "needs_review" ? "Refazer" : "Começar"}</a>`}</div>`; }).join("")}</section>`).join("")
      : `<section class="card" style="opacity:.7"><div class="row"><span class="pill">${lvl}</span><h2 style="margin:0">${esc(LEVEL_NAMES[lvl])}</h2></div><p class="muted">Em produção — níveis B1–C2 entram após a validação do MVP (roadmap fase 6).</p></section>`).join("")}`;
}

export async function viewLesson(main, id) {
  const lesson = await api(`/lessons/${id}`);
  try { await api(`/lessons/${id}/start`, { method: "POST", body: {} }); }
  catch (err) {
    if (err.status === 409) {
      main.innerHTML = `<div class="card"><h2>Você tem uma aula pendente</h2><p>Para manter a sequência, conclua “<b>${esc(err.data.pending_title)}</b>” antes de começar outra.</p>
        <p class="muted small">Você pode desativar essa regra em Perfil → Rotina.</p><div class="row"><a class="btn primary" href="#/lesson/${err.data.pending_lesson_id}">Continuar aula pendente</a><a class="btn" href="#/courses">Voltar</a></div></div>`;
      return;
    }
    throw err;
  }
  const due = await api("/reviews/due?limit=5");
  const c = lesson.content;
  const steps = [];
  if (due.cards.length) steps.push({ kind: "review" });
  steps.push({ kind: "objective" }, { kind: "explain" }, { kind: "examples" });
  if (lesson.vocab.length) steps.push({ kind: "vocab" });
  lesson.exercises.forEach(ex => steps.push({ kind: "exercise", ex }));
  steps.push({ kind: "finish" });
  let i = Math.min(lesson.progress?.status === "in_progress" ? lesson.progress.step : 0, steps.length - 1);
  if (i > 0) toast("Retomando de onde você parou ↩");

  const go = async n => { i = Math.max(0, Math.min(n, steps.length - 1)); api(`/lessons/${id}/step`, { method: "POST", body: { step: i } }).catch(() => {}); await draw(); };
  const nav = (back = true, nextLabel = "Continuar →") => `<div class="sticky-actions">${back && i > 0 ? `<button class="btn" data-back>← Voltar</button>` : ""}<button class="btn primary" data-next>${nextLabel}</button></div>`;
  const bindNav = () => { $("[data-back]", main)?.addEventListener("click", () => go(i - 1)); $("[data-next]", main)?.addEventListener("click", () => go(i + 1)); };

  async function draw() {
    const s = steps[i];
    const top = `<div class="lesson-top"><a class="icon-btn" href="#/courses" aria-label="Sair da aula" style="display:grid;place-items:center;text-decoration:none">✕</a>
      <div class="progress" role="progressbar" aria-label="Progresso da aula" aria-valuenow="${i}" aria-valuemax="${steps.length - 1}"><div style="width:${100 * i / (steps.length - 1)}%"></div></div><span class="muted small">${lesson.level}</span></div>`;
    if (s.kind === "review") {
      main.innerHTML = `${top}<div class="card"><h2 style="margin-top:0">🔁 Revisão rápida antes de começar</h2><p class="muted">Você lembra o significado? Toque para conferir.</p>
        ${due.cards.map(cd => `<details class="example"><summary class="big-en">${en(cd.en)}</summary><div style="margin-left:8px">${esc(cd.pt)}</div></details>`).join("")}
        <p class="small muted">A revisão completa com agendamento fica em <a href="#/reviews">Revisões</a>.</p></div>${nav()}`;
    } else if (s.kind === "objective") {
      main.innerHTML = `${top}<div class="card"><span class="pill pri">${esc(lesson.module)}</span><h1 style="margin-top:10px">${esc(lesson.title)}</h1>
        <h2>🎯 Ao final desta aula, você consegue…</h2><ul>${lesson.objectives.map(o => `<li>${esc(o)}</li>`).join("")}</ul>
        <p class="muted small">Referência CEFR: ${lesson.descriptors.map(esc).join("; ")}</p><p class="muted small">⏱️ ~${lesson.minutes} min · Toque em qualquer palavra em inglês para ouvir a pronúncia ou ver a tradução.</p></div>${nav()}`;
    } else if (s.kind === "explain") {
      main.innerHTML = `${top}<div class="card"><h2 style="margin-top:0">📖 Explicação</h2><div class="mixed">${md(c.explanation)}</div></div>${nav()}`;
    } else if (s.kind === "examples") {
      main.innerHTML = `${top}<div class="card"><h2 style="margin-top:0">🗣️ Exemplos</h2>${c.examples.map(([e, p]) => `<div class="example"><button class="icon-btn" data-say="${esc(e)}" aria-label="Ouvir ${esc(e)}">🔊</button><div><div class="en-block">${en(e)}</div><div class="muted">${esc(p)}</div></div></div>`).join("")}</div>${nav()}`;
      $$("[data-say]", main).forEach(b => b.onclick = () => speak(b.dataset.say));
    } else if (s.kind === "vocab") {
      main.innerHTML = `${top}<div class="card"><h2 style="margin-top:0">📚 Vocabulário da aula</h2><p class="muted">Estas palavras entram nas suas revisões ao concluir a aula.</p>
        <div class="grid">${lesson.vocab.map(v => `<div class="card" style="box-shadow:none"><div class="row"><span class="big-en">${v.emoji ? v.emoji + " " : ""}${en(v.en)}</span><span class="spacer"></span><button class="icon-btn" data-say="${esc(v.en)}" aria-label="Ouvir ${esc(v.en)}">🔊</button></div><div class="muted small">${esc(v.ipa)}</div><div>${esc(v.pt)}</div></div>`).join("")}</div></div>${nav()}`;
      $$("[data-say]", main).forEach(b => b.onclick = () => speak(b.dataset.say));
    } else if (s.kind === "exercise") {
      main.innerHTML = `${top}<div data-ex></div><div class="row" style="margin-top:8px"><button class="btn small ghost" data-back>← Voltar</button></div>`;
      $("[data-back]", main).onclick = () => go(i - 1);
      renderExercise($("[data-ex]", main), s.ex, { onDone: () => go(i + 1) });
      return annotate(main);
    } else if (s.kind === "finish") {
      main.innerHTML = `${top}<div class="card"><h2 style="margin-top:0">📝 Resumo</h2><div class="mixed">${md(c.summary)}</div>
        ${c.references?.length ? `<p class="small muted">Consulte: ${c.references.map(esc).join(", ")}</p>` : ""}</div>${nav(true, "Concluir aula ✓")}`;
      bindNav();
      $("[data-next]", main).onclick = async () => {
        const r = await api(`/lessons/${id}/complete`, { method: "POST" });
        const pct = x => `${Math.round(x * 100)}%`;
        main.innerHTML = `<div class="card" style="text-align:center"><div style="font-size:3.5rem">${r.passed ? "🎉" : "💪"}</div><h1>${r.passed ? "Aula dominada!" : "Quase lá!"}</h1><p>${esc(r.message)}</p>
          <div class="grid" style="text-align:left;margin-top:14px">
            <div class="card"><div class="kpi">${pct(r.mastery)}</div><div class="kpi-label">domínio (mínimo ${pct(r.threshold)})</div></div>
            <div class="card"><div class="kpi">${pct(r.recognition)}</div><div class="kpi-label">reconhecimento</div></div>
            <div class="card"><div class="kpi">${pct(r.production)}</div><div class="kpi-label">produção independente</div></div>
          </div>
          ${r.vocab_added ? `<p>📚 ${r.vocab_added} palavra(s) adicionadas às suas revisões espaçadas.</p>` : ""}
          ${r.errors.length ? `<div class="card" style="text-align:left"><h3>Pontos para revisar</h3><ul>${r.errors.slice(0, 6).map(e => `<li><span class="pill bad">${esc(e.category)}</span> ${typeof e.detail.expected === "string" ? `esperado: ${en(e.detail.expected)}` : ""}</li>`).join("")}</ul></div>` : ""}
          <div class="row" style="justify-content:center;margin-top:16px">${r.passed ? `<a class="btn primary" href="#/home">Próxima atividade →</a>` : `<a class="btn primary" href="#/lesson/${id}" onclick="setTimeout(()=>location.reload(),10)">Refazer aula</a><a class="btn" href="#/tutor">Praticar com o professor IA</a>`}</div></div>`;
        annotate(main);
      };
      return annotate(main);
    }
    bindNav(); await annotate(main);
  }
  await draw();
}
