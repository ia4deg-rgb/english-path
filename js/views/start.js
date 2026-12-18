import { $, $$, ACH_ICONS, LEVEL_NAMES, SKILL_NAMES, annotate, api, en, esc, speak, state, toast } from "../core.js";

// ------------------------------------------------------------------ Login / cadastro
export async function viewLogin(main) {
  let mode = "login";
  const draw = () => {
    main.innerHTML = `<div class="auth-wrap"><div class="hero brand" style="padding:0 0 4px"><img src="./icon.svg" alt="" width="56" height="56"><span>English Path</span></div><p class="sub">Seu curso de inglês personalizado, do zero ao avançado.</p>
      <div class="card"><div class="tabs" role="tablist"><button class="tab" role="tab" aria-selected="${mode === "login"}" data-m="login">Entrar</button><button class="tab" role="tab" aria-selected="${mode === "register"}" data-m="register">Criar conta</button></div>
      <form data-f>${mode === "register" ? `<label class="field"><span>Nome</span><input type="text" name="name" autocomplete="name"></label>` : ""}
        <label class="field"><span>E-mail</span><input type="email" name="email" required autocomplete="email"></label>
        <label class="field"><span>Senha ${mode === "register" ? "(mín. 8 caracteres)" : ""}</span><input type="password" name="password" required minlength="${mode === "register" ? 8 : 1}" autocomplete="${mode === "register" ? "new-password" : "current-password"}"></label>
        ${mode === "register" ? `<label class="check"><input type="checkbox" required name="terms"> Li e aceito a <a href="#" data-privacy>política de privacidade</a>.</label>` : ""}
        <p data-err class="muted" role="alert"></p><button class="btn primary" style="width:100%">${mode === "login" ? "Entrar" : "Criar conta"}</button></form></div>
      <details class="card"><summary><b>Privacidade (resumo)</b></summary><p class="small">Seus dados ficam no banco deste app, no seu computador. A IA roda localmente (Ollama) e nada é enviado para serviços externos. Nenhuma gravação de voz é armazenada: o reconhecimento de fala é feito pelo navegador. Você pode exportar ou excluir seus dados a qualquer momento em Perfil.</p></details></div>`;
    $$("[data-m]", main).forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    $("[data-privacy]", main)?.addEventListener("click", e => { e.preventDefault(); main.querySelector("details").open = true; });
    $("[data-f]", main).onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      try {
        const res = await api(`/auth/${mode}`, { method: "POST", body: { email: f.get("email"), password: f.get("password"), ...(mode === "register" ? { name: f.get("name") || "" } : {}) } });
        state.token = res.token; state.user = res.user; localStorage.setItem("token", res.token);
        document.body.innerHTML = ""; location.hash = res.user.profile.onboarded ? "#/home" : "#/onboarding";
      } catch (err) { $("[data-err]", main).textContent = err.message; }
    };
  };
  draw();
}

// ------------------------------------------------------------------ Onboarding
export async function viewOnboarding(main) {
  const GOALS = ["Viajar", "Trabalho", "Conversação", "Entrevistas", "Estudos/intercâmbio", "Séries e filmes", "Provas/certificados"];
  const sel = new Set(state.user.profile.goals || []);
  main.innerHTML = `<h1>Bem-vindo(a)${state.user.name ? ", " + esc(state.user.name) : ""}! 👋</h1><p class="sub">Vamos montar seu plano em 1 minuto.</p>
    <div class="card"><h2 style="margin-top:0">Quais são seus objetivos?</h2><div class="chips">${GOALS.map(g => `<button class="chip" aria-pressed="${sel.has(g)}" data-g="${g}">${g}</button>`).join("")}</div>
    <h2>Quanto tempo por dia?</h2><div class="chips" data-min>${[10, 15, 20, 30, 45, 60].map(m => `<button class="chip" aria-pressed="${state.user.profile.minutes_per_day === m}" data-m="${m}">${m} min</button>`).join("")}</div>
    <p class="muted small">Uma rotina curta e constante costuma funcionar melhor do que sessões longas e irregulares.</p>
    <h2>Sotaque de referência</h2><div class="chips">${[["en-US", "🇺🇸 Americano"], ["en-GB", "🇬🇧 Britânico (áudio)"]].map(([k, t]) => `<button class="chip" aria-pressed="${state.user.profile.accent === k}" data-a="${k}">${t}</button>`).join("")}</div>
    <p class="muted small">A pronúncia escrita e o conteúdo seguem o inglês americano. Você não precisa eliminar seu sotaque: o foco é ser entendido.</p>
    <h2>Acessibilidade</h2><label class="check"><input type="checkbox" data-big> Texto maior</label><label class="check"><input type="checkbox" data-motion> Reduzir animações</label>
    <label class="check"><input type="checkbox" data-pron checked> Mostrar a pronúncia embaixo das palavras em inglês</label>
    <h2>Consentimentos</h2><label class="check"><input type="checkbox" data-hist checked> Guardar meu histórico de conversas com o professor IA (memória pedagógica)</label>
    <label class="check"><input type="checkbox" data-voice> Guardar as transcrições dos meus exercícios de fala para acompanhar minha evolução (o áudio nunca é guardado)</label>
    <div class="row" style="margin-top:18px"><span class="spacer"></span><button class="btn" data-skip>Começar do zero</button><button class="btn primary" data-go>Fazer teste de nivelamento →</button></div></div>`;
  const toggle = (attr, single) => $$(`[${attr}]`, main).forEach(b => b.onclick = () => { if (single) $$(`[${attr}]`, main).forEach(x => x.setAttribute("aria-pressed", "false")); b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); });
  toggle("data-g"); toggle("data-m", true); toggle("data-a", true);
  const save = async () => {
    const goals = $$("[data-g][aria-pressed=true]", main).map(b => b.dataset.g);
    const minutes = Number($("[data-m][aria-pressed=true]", main)?.dataset.m || 20), accent = $("[data-a][aria-pressed=true]", main)?.dataset.a || "en-US";
    state.user = await api("/me", { method: "PATCH", body: { goals, minutes_per_day: minutes, accent, onboarded: true,
      accessibility: { font_scale: $("[data-big]", main).checked ? 1.15 : 1, reduce_motion: $("[data-motion]", main).checked },
      preferences: { show_pronunciation: $("[data-pron]", main).checked }, consents: { ai_history: $("[data-hist]", main).checked, voice: $("[data-voice]", main).checked } } });
  };
  $("[data-go]", main).onclick = async () => { await save(); document.body.innerHTML = ""; location.hash = "#/placement"; };
  $("[data-skip]", main).onclick = async () => { await save(); document.body.innerHTML = ""; location.hash = "#/home"; };
}

// ------------------------------------------------------------------ Nivelamento
export async function viewPlacement(main) {
  main.innerHTML = `<h1>Teste de nivelamento</h1><p class="sub">16 perguntas rápidas de vocabulário, gramática, leitura e compreensão auditiva. Se não souber, escolha “Não sei” — chutar atrapalha a estimativa.</p>
    <div class="card"><button class="btn primary" data-start>Começar</button></div>`;
  $("[data-start]", main).onclick = async () => { const s = await api("/placement/start", { method: "POST" }); ask(s.item); };
  function ask(item) {
    main.innerHTML = `<div class="lesson-top"><div class="progress" role="progressbar" aria-valuenow="${item.progress.done}" aria-valuemax="${item.progress.total}"><div style="width:${100 * item.progress.done / item.progress.total}%"></div></div><span class="muted">${item.progress.done + 1}/${item.progress.total}</span></div>
      <div class="card"><span class="pill pri">${SKILL_NAMES[item.skill]}</span><h2>${item.audio_text ? "Ouça e escolha o significado" : `<span class="mixed">${esc(item.question)}</span>`}</h2>
      ${item.audio_text ? `<div class="audio-big"><button class="icon-btn" data-say aria-label="Ouvir">🔊</button><button class="icon-btn" data-slow aria-label="Ouvir devagar">🐢</button></div>` : ""}
      <div class="options">${item.options.map(o => `<button class="opt" data-o="${esc(o)}">${/[áéíóúãçõê]/i.test(o) || /^\d/.test(o) ? esc(o) : en(o, "nopop")}</button>`).join("")}<button class="opt" data-o="__idk">🤷 Não sei</button></div></div>`;
    if (item.audio_text) { $("[data-say]", main).onclick = () => speak(item.audio_text); $("[data-slow]", main).onclick = () => speak(item.audio_text, { rate: 0.65 }); setTimeout(() => speak(item.audio_text), 300); }
    annotate(main);
    $$(".opt", main).forEach(b => b.onclick = async () => {
      $$(".opt", main).forEach(x => x.disabled = true);
      const r = await api("/placement/answer", { method: "POST", body: { item_id: item.id, choice: b.dataset.o } });
      if (r.result) result(r.result); else ask(r.item);
    });
  }
  function result(r) {
    state.user.profile.level_estimates = { overall: r.overall };
    main.innerHTML = `<h1>Seu ponto de partida: ${esc(LEVEL_NAMES[r.overall] || r.overall)}</h1><p class="sub">${esc(r.disclaimer)}</p>
      <div class="card"><table class="t"><thead><tr><th>Habilidade</th><th>Nível estimado</th><th>Acertos</th><th>Confiança</th></tr></thead><tbody>
      ${Object.entries(r.skills).map(([k, v]) => `<tr><td>${SKILL_NAMES[k]}</td><td>${v.level ? `<b>${v.level}</b>` : "—"}</td><td>${v.answered ? `${v.correct}/${v.answered}` : "—"}</td><td>${v.note ? `<span class="small muted">${esc(v.note)}</span>` : v.confidence}</td></tr>`).join("")}
      </tbody></table></div><div class="row" style="margin-top:16px"><span class="spacer"></span><a class="btn primary" href="#/home" onclick="document.body.innerHTML=''">Ver meu plano →</a></div>`;
  }
}

// ------------------------------------------------------------------ Início
export async function viewHome(main) {
  const [plan, cur] = await Promise.all([api("/learning/plan"), api("/curriculum")]);
  const u = state.user, lvl = u.profile.level_estimates?.overall;
  const all = cur.modules.flatMap(m => m.lessons), done = all.filter(l => l.status === "completed").length;
  const icon = { review: "🔁", continue: "▶️", lesson: "📘", tutor: "💬", game: "🎮" };
  const href = s => s.kind === "review" ? "#/reviews" : s.kind === "tutor" ? "#/tutor" : s.kind === "game" ? "#/games" : `#/lesson/${s.lesson_id}`;
  const main_step = plan.steps.find(s => s.kind === "continue" || s.kind === "lesson");
  main.innerHTML = `<h1>Olá${u.name ? ", " + esc(u.name) : ""}! <span lang="en" class="en">Let's study!</span></h1>
    <p class="sub">${lvl ? `Nível estimado: <b>${esc(LEVEL_NAMES[lvl] || lvl)}</b> · ` : `<a href="#/placement">Fazer teste de nivelamento</a> · `}Meta: ${plan.minutes_per_day} min/dia</p>
    <div class="grid">
      <div class="card"><div class="kpi">🔥 ${plan.streak}</div><div class="kpi-label">dia(s) de sequência</div></div>
      <div class="card"><div class="kpi">${plan.due_reviews}</div><div class="kpi-label">revisões para hoje</div></div>
      <div class="card"><div class="kpi">${done}/${all.length}</div><div class="kpi-label">aulas concluídas com domínio</div><div class="progress ok" style="margin-top:8px"><div style="width:${100 * done / Math.max(1, all.length)}%"></div></div></div>
    </div>
    ${main_step ? `<div class="card" style="margin-top:14px;border-color:var(--primary)"><div class="row"><div><div class="muted small">Próxima atividade recomendada</div><h2 style="margin:4px 0">${icon[main_step.kind]} ${esc(main_step.title)}</h2><div class="muted small">Por quê? ${esc(main_step.why)}</div></div><span class="spacer"></span><a class="btn primary" href="${href(main_step)}">${main_step.kind === "continue" ? "Continuar" : "Começar"} →</a></div></div>` : ""}
    <h2>Plano de hoje</h2><div class="card"><ol style="margin:0;padding-left:20px">${plan.steps.map(s => `<li style="margin:8px 0"><a href="${href(s)}"><b>${icon[s.kind]} ${esc(s.title)}</b></a> <span class="pill">${s.minutes} min</span><div class="muted small">${esc(s.why)}</div></li>`).join("")}</ol></div>
    <h2>Atalhos</h2><div class="grid">
      <a class="card" href="#/guide/verbs" style="text-decoration:none;color:inherit"><b>🏃 15 verbos mais usados</b><div class="muted small">Conjugação nos tempos mais comuns</div></a>
      <a class="card" href="#/guide/pronouns" style="text-decoration:none;color:inherit"><b>👥 Pronomes</b><div class="muted small">Sujeito, objeto e possessivos</div></a>
      <a class="card" href="#/vocab" style="text-decoration:none;color:inherit"><b>📚 1000 palavras mais usadas</b><div class="muted small">Com áudio, pronúncia e exemplo</div></a>
      <a class="card" href="#/guide/structures" style="text-decoration:none;color:inherit"><b>🏗️ Estruturas de frase</b><div class="muted small">Como montar frases em inglês</div></a>
      <a class="card" href="#/guide/sounds" style="text-decoration:none;color:inherit"><b>👂 Sons do inglês</b><div class="muted small">Vogais e sons que não existem no português</div></a>
    </div>`;
}
export { ACH_ICONS, toast };
