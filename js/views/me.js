import { $, $$, ACH_ICONS, LEVEL_NAMES, LOCAL, SKILL_NAMES, api, applyPrefs, esc, logoutLocal, speak, state, toast, voiceStatus } from "../core.js";

const pct = x => x == null ? "—" : `${Math.round(x * 100)}%`;

// ------------------------------------------------------------------ Progresso
export async function viewProgress(main) {
  const d = await api("/progress");
  const v = d.vocabulary, totalVocab = Object.values(v).reduce((a, b) => a + b, 0);
  const days = Object.fromEntries(d.calendar.map(c => [c.day, c]));
  const cells = []; for (let k = 89; k >= 0; k--) { const day = new Date(Date.now() - k * 864e5).toISOString().slice(0, 10); const c = days[day]; cells.push(`<span data-l="${c ? Math.min(3, 1 + Math.floor(c.xp / 60)) : 0}" title="${day}: ${c ? c.xp + " XP" : "sem estudo"}"></span>`); }
  main.innerHTML = `<h1>Progresso</h1><p class="sub">${esc(d.note)}</p>
    <div class="grid">
      <div class="card"><div class="kpi">${d.level_estimates?.overall || "—"}</div><div class="kpi-label">nível estimado geral</div></div>
      <div class="card"><div class="kpi">${pct(d.retention)}</div><div class="kpi-label">retenção (revisões após ≥1 dia${d.retention_reviews ? `, n=${d.retention_reviews}` : ""})</div></div>
      <div class="card"><div class="kpi">${d.lessons.completed}</div><div class="kpi-label">aulas dominadas · domínio médio ${pct(d.lessons.avg_mastery)}</div></div>
      <div class="card"><div class="kpi">${v.mastered}/${totalVocab}</div><div class="kpi-label">palavras dominadas / em estudo</div></div>
    </div>
    <h2>Por habilidade</h2><div class="card scroll-x">${Object.keys(d.skills).length ? `<table class="t"><thead><tr><th>Habilidade</th><th>Desempenho</th><th>Reconhecimento</th><th>Produção independente</th><th>Tentativas</th></tr></thead><tbody>
      ${Object.entries(d.skills).map(([k, s]) => `<tr><td>${SKILL_NAMES[k] || k}</td><td style="min-width:140px"><div class="progress"><div style="width:${s.accuracy * 100}%"></div></div><span class="small">${pct(s.accuracy)}</span></td><td>${pct(s.recognition_accuracy)}</td><td>${pct(s.production_accuracy)}</td><td>${s.attempts}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">Faça sua primeira aula para ver seus dados por habilidade.</p>`}
      <p class="small muted">Reconhecimento = escolher/identificar. Produção = escrever ou falar sem alternativas. O app acompanha os dois separadamente.</p></div>
    <h2>Vocabulário na revisão espaçada</h2><div class="card"><div class="row">${Object.entries({ new: "novas", learning: "aprendendo", review: "em revisão", relearning: "reaprendendo", mastered: "dominadas" }).map(([k, t]) => `<span class="pill ${k === "mastered" ? "ok" : k === "relearning" ? "warn" : ""}">${t}: ${v[k]}</span>`).join("")}</div></div>
    <h2>Erros mais frequentes</h2><div class="card">${d.top_errors.length ? `<ul>${d.top_errors.map(e => `<li>${esc(e.topic)} <span class="pill bad">${e.count}×</span></li>`).join("")}</ul><a class="btn small" href="#/tutor">Praticar com o professor IA</a>` : `<p class="muted">Nenhum erro registrado ainda.</p>`}</div>
    <h2>Constância (90 dias)</h2><div class="card"><div class="heat" aria-label="Calendário de estudo">${cells.join("")}</div><p class="small muted">🔥 Sequência atual: ${d.streak} dia(s) · ${d.xp} XP. Um dia de folga não zera sua sequência.</p></div>
    <h2>Conquistas</h2><div class="card grid">${d.achievements.map(a => `<div class="ach ${a.earned_at ? "on" : ""}"><span class="medal" aria-hidden="true">${ACH_ICONS[a.code] || "🏅"}</span><div><b>${esc(a.title)}</b><div class="small muted">${esc(a.desc)}</div></div><span class="sr-only">${a.earned_at ? "conquistada" : "bloqueada"}</span></div>`).join("")}</div>
    ${d.assessments.length ? `<h2>Avaliações</h2><div class="card scroll-x"><table class="t"><thead><tr><th>Tipo</th><th>Habilidade</th><th>Resultado</th><th>Data</th></tr></thead><tbody>${d.assessments.map(a => `<tr><td>${esc(a.kind)}</td><td>${SKILL_NAMES[a.skill] || a.skill}</td><td>${esc(a.reference)} (${pct(a.score)})</td><td>${new Date(a.at).toLocaleDateString("pt-BR")}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <p style="margin-top:16px"><a class="btn" href="#/placement">Refazer nivelamento</a></p>`;
}

// ------------------------------------------------------------------ Perfil e configurações
export async function viewProfile(main) {
  const u = state.user, p = u.profile, prefs = p.preferences || {}, acc = p.accessibility || {}, cons = p.consents || {};
  const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  main.innerHTML = `<h1>Perfil</h1><p class="sub">${esc(u.email)}${u.is_admin ? " · administrador" : ""}</p>
    <div class="grid" style="grid-template-columns:1fr">
    <section class="card"><h2 style="margin-top:0">Dados</h2><label class="field"><span>Nome</span><input type="text" data-name value="${esc(u.name)}"></label>
      <label class="field"><span>Sotaque do áudio</span><select data-accent><option value="en-US" ${p.accent === "en-US" ? "selected" : ""}>🇺🇸 Americano</option><option value="en-GB" ${p.accent === "en-GB" ? "selected" : ""}>🇬🇧 Britânico</option></select></label>
      <p class="small muted">Nível estimado: ${esc(LEVEL_NAMES[p.level_estimates?.overall] || "não avaliado")} · Objetivos: ${esc((p.goals || []).join(", ") || "—")}</p></section>
    <section class="card" data-voicebox><h2 style="margin-top:0">Voz</h2><p class="small muted">Carregando opções de voz…</p></section>
    <section class="card"><h2 style="margin-top:0">Rotina</h2>
      <label class="field"><span>Meta diária (minutos)</span><input type="number" min="5" max="240" data-min value="${p.minutes_per_day}"></label>
      <div class="field"><span>Dias de estudo</span><div class="chips">${DAYS.map((d, i) => `<button class="chip" data-day="${i}" aria-pressed="${(p.study_days || []).includes(i)}">${d}</button>`).join("")}</div></div>
      <label class="field"><span>Horário do lembrete</span><input type="time" data-time value="${p.reminder_time}"></label>
      <button class="btn small" data-notif>🔔 Permitir lembretes neste dispositivo</button>
      <label class="check"><input type="checkbox" data-strict ${p.strict_sequence ? "checked" : ""}> Não iniciar uma aula nova antes de concluir a aula pendente</label></section>
    <section class="card"><h2 style="margin-top:0">Aparência e acessibilidade</h2>
      <label class="field"><span>Tema</span><select data-theme>${[["auto", "Automático"], ["light", "Claro"], ["dark", "Escuro"]].map(([k, t]) => `<option value="${k}" ${(prefs.theme || "auto") === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <label class="field"><span>Tamanho do texto</span><select data-font>${[[0.9, "Pequeno"], [1, "Normal"], [1.15, "Grande"], [1.3, "Muito grande"]].map(([k, t]) => `<option value="${k}" ${(acc.font_scale || 1) == k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <label class="check"><input type="checkbox" data-pron ${prefs.show_pronunciation !== false ? "checked" : ""}> Mostrar a pronúncia escrita embaixo das palavras em inglês</label>
      <label class="check"><input type="checkbox" data-motion ${acc.reduce_motion ? "checked" : ""}> Reduzir animações</label></section>
    <section class="card"><h2 style="margin-top:0">Privacidade (LGPD)</h2>
      <label class="check"><input type="checkbox" data-hist ${cons.ai_history !== false ? "checked" : ""}> Guardar histórico de conversas com o professor IA</label>
      <label class="check"><input type="checkbox" data-voice ${cons.voice ? "checked" : ""}> Guardar transcrições dos exercícios de fala (o áudio nunca é guardado)</label>
      ${LOCAL ? `<p class="small muted">Versão offline: todo o seu progresso fica guardado só neste aparelho. Nada é enviado para a internet.</p>` : ""}
      <div class="row" style="margin-top:10px"><button class="btn small" data-export>⬇️ ${LOCAL ? "Fazer backup do progresso" : "Exportar meus dados (JSON)"}</button>${LOCAL ? `<label class="btn small">⬆️ Restaurar backup<input type="file" accept="application/json,.json" data-import hidden></label>` : ""}<button class="btn small" data-delconv>🗑️ Apagar conversas com o professor</button></div>
      ${LOCAL ? `<p class="small muted">Guarde o backup no Drive/iCloud. Para levar o progresso para outro celular, restaure o arquivo lá.</p>` : ""}
      <details style="margin-top:12px"><summary class="small">${LOCAL ? "Apagar todo o progresso deste aparelho" : "Excluir minha conta"}</summary><p class="small">${LOCAL ? "Apaga permanentemente todo o progresso guardado neste aparelho (faça um backup antes)." : "Exclui permanentemente sua conta e todo o seu progresso."} Não pode ser desfeito.</p>${LOCAL ? "" : `<input type="password" data-pw placeholder="Confirme sua senha" aria-label="Senha">`}<button class="btn small danger" data-delacc style="margin-top:8px">${LOCAL ? "Apagar tudo" : "Excluir conta definitivamente"}</button></details></section>
    </div>
    <div class="sticky-actions">${LOCAL ? "" : `<button class="btn" data-logout>Sair</button>`}<button class="btn primary" data-save>Salvar alterações</button></div>`;
  const vst = await voiceStatus();
  const voiceSel = (lang, label) => vst?.voices?.[lang] ? `<label class="field"><span>${label}</span><select data-vsel="${lang}">${Object.entries(vst.voices[lang]).map(([k, t]) => `<option value="${k}" ${(prefs[`voice_${lang}`] || vst.default[lang]) === k ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>` : "";
  $("[data-voicebox]", main).innerHTML = LOCAL ? `<h2 style="margin-top:0">Voz</h2>
    <label class="field"><span>Tipo de voz</span><select data-vengine>
      <option value="neural" ${prefs.voice_engine !== "browser" ? "selected" : ""}>Voz natural gravada (conteúdo do curso) + voz do aparelho</option>
      <option value="browser" ${prefs.voice_engine === "browser" ? "selected" : ""}>Só a voz do aparelho</option></select></label>
    <p class="small muted">As palavras, exemplos e frases do curso usam uma voz neural americana já gravada. Outras palavras usam a voz do seu celular — no Android/iPhone você pode baixar vozes melhores nas configurações de "Texto para fala".</p>
    <div class="row"><button class="btn small" data-vtest>🔊 Testar voz</button><button class="btn small" data-dlaudio>⬇️ Baixar todos os áudios (uso sem internet)</button></div>
    <p class="small muted" data-dlout>Os áudios também ficam guardados automaticamente conforme você os ouve.</p>` : `<h2 style="margin-top:0">Voz</h2>
    <label class="field"><span>Tipo de voz</span><select data-vengine>
      <option value="neural" ${prefs.voice_engine !== "browser" ? "selected" : ""}>Voz neural natural (gerada no seu PC)${vst?.available ? "" : " — indisponível"}</option>
      <option value="browser" ${prefs.voice_engine === "browser" ? "selected" : ""}>Voz do navegador/aparelho</option></select></label>
    ${vst?.available ? `${voiceSel(p.accent === "en-GB" ? "gb" : "en", "Voz em inglês")}${voiceSel("pt", "Voz em português (traduções)")}` : `<p class="small muted">A voz neural não está disponível neste servidor${vst?.reason ? ` (${esc(vst.reason)})` : ""}; será usada a voz do aparelho.</p>`}
    <button class="btn small" data-vtest>🔊 Testar voz</button>`;
  const voicePrefs = () => Object.fromEntries([["voice_engine", $("[data-vengine]", main).value], ...$$("[data-vsel]", main).map(s => [`voice_${s.dataset.vsel}`, s.value])]);
  $("[data-vtest]", main).onclick = () => {
    const saved = state.user.profile.preferences; state.user.profile.preferences = { ...saved, ...voicePrefs() };
    speak(LOCAL ? "Good morning! How are you today?" : "Hello! Nice to meet you. How was your day?"); state.user.profile.preferences = saved;
  };
  $("[data-dlaudio]", main)?.addEventListener("click", async () => {
    const out = $("[data-dlout]", main), reg = await navigator.serviceWorker?.ready;
    if (!reg?.active) { out.textContent = "Instale/abra o app pela tela inicial e tente de novo."; return; }
    out.textContent = "Baixando áudios… pode continuar usando o app.";
    navigator.serviceWorker.onmessage = ev => { if (ev.data?.type === "audio-progress") out.textContent = ev.data.done >= ev.data.total ? "✓ Todos os áudios estão guardados neste aparelho." : `Baixando áudios… ${ev.data.done}/${ev.data.total}`; };
    reg.active.postMessage({ type: "download-audio" });
  });
  $("[data-import]", main)?.addEventListener("change", async e => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!confirm("Restaurar este backup? O progresso atual deste aparelho será substituído.")) return;
    try { await api("/me/import", { method: "POST", body: JSON.parse(await file.text()) }); state.user = null; toast("Backup restaurado ✓"); location.hash = "#/home"; location.reload(); }
    catch (err) { toast(err.message || "Arquivo inválido"); }
  });
  $$("[data-day]", main).forEach(b => b.onclick = () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")));
  $("[data-notif]", main).onclick = async () => { if (!("Notification" in window)) return toast("Este navegador não suporta notificações."); const r = await Notification.requestPermission(); toast(r === "granted" ? "Lembretes ativados (enquanto o app estiver aberto)." : "Permissão negada."); };
  $("[data-save]", main).onclick = async () => {
    state.user = await api("/me", { method: "PATCH", body: {
      name: $("[data-name]", main).value, accent: $("[data-accent]", main).value, minutes_per_day: Number($("[data-min]", main).value),
      study_days: $$("[data-day][aria-pressed=true]", main).map(b => Number(b.dataset.day)), reminder_time: $("[data-time]", main).value,
      strict_sequence: $("[data-strict]", main).checked,
      preferences: { ...prefs, theme: $("[data-theme]", main).value, show_pronunciation: $("[data-pron]", main).checked, ...voicePrefs() },
      accessibility: { font_scale: Number($("[data-font]", main).value), reduce_motion: $("[data-motion]", main).checked },
      consents: { ai_history: $("[data-hist]", main).checked, voice: $("[data-voice]", main).checked } } });
    applyPrefs(); toast("Preferências salvas ✓");
  };
  $("[data-export]", main).onclick = async () => {
    const data = await api("/me/export"); const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = LOCAL ? `english-path-backup-${new Date().toISOString().slice(0, 10)}.json` : "meus-dados-english-path.json"; a.click();
  };
  $("[data-delconv]", main).onclick = async () => { if (confirm("Apagar todas as conversas com o professor IA?")) { await api("/me/conversations", { method: "DELETE" }); toast("Conversas apagadas"); } };
  $("[data-delacc]", main).onclick = async () => {
    if (!confirm("Tem certeza? Esta ação é permanente.")) return;
    try { await api("/me/delete", { method: "POST", body: { password: $("[data-pw]", main)?.value || "" } }); logoutLocal(); document.body.innerHTML = ""; location.hash = LOCAL ? "#/onboarding" : "#/login"; if (LOCAL) location.reload(); }
    catch (err) { toast(err.message); }
  };
  if ($("[data-logout]", main)) $("[data-logout]", main).onclick = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); logoutLocal(); document.body.innerHTML = ""; location.hash = "#/login"; };
}

// ------------------------------------------------------------------ Admin
export async function viewAdmin(main) {
  if (!state.user.is_admin) { main.innerHTML = `<div class="card">Acesso restrito.</div>`; return; }
  const [stats, mods, users] = await Promise.all([api("/admin/stats"), api("/admin/lessons"), api("/admin/users")]);
  main.innerHTML = `<h1>Painel administrativo</h1><p class="sub">Conteúdo, usuários e métricas de qualidade.</p>
    <div class="grid">${[["users", "usuários"], ["lessons", "aulas"], ["exercises", "exercícios"], ["vocabulary", "palavras"], ["attempts_today", "respostas hoje"], ["conversations", "conversas IA"]].map(([k, t]) => `<div class="card"><div class="kpi">${stats[k]}</div><div class="kpi-label">${t}</div></div>`).join("")}</div>
    <h2>IA</h2><div class="card small"><p>Por provedor: ${esc(JSON.stringify(stats.ai.by_provider))} · latência média: ${stats.ai.avg_latency_ms} ms</p><p class="muted">${esc(stats.ai.cost_note)}</p></div>
    <h2>Acerto por tipo de exercício</h2><div class="card scroll-x"><table class="t"><thead><tr><th>Tipo</th><th>Tentativas</th><th>Acerto médio</th></tr></thead><tbody>${stats.accuracy_by_exercise_type.map(r => `<tr><td>${esc(r.type)}</td><td>${r.attempts}</td><td>${pct(r.accuracy)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Sem dados.</td></tr>`}</tbody></table>
      <p class="small muted">Tipos com acerto muito baixo podem indicar item ambíguo ou gabarito incompleto: revise as respostas aceitas.</p></div>
    <h2>Aulas</h2>${mods.map(m => `<div class="card"><b>${esc(m.level)} · ${esc(m.title)}</b>${m.lessons.map(l => `<div class="row" style="padding:6px 0;border-top:1px solid var(--border)"><span style="flex:1">${esc(l.title)} <span class="muted small">v${l.version} · ${l.exercises} exercícios</span></span>
      <select data-status="${l.id}" aria-label="Status de ${esc(l.title)}">${["draft", "review", "published"].map(s => `<option ${s === l.status ? "selected" : ""}>${s}</option>`).join("")}</select><button class="btn small" data-edit="${l.id}">Editar exercícios</button></div>`).join("")}</div>`).join("")}
    <div data-editor></div>
    <h2>Adicionar / editar palavra</h2><div class="card"><div class="row"><input type="text" data-ven placeholder="inglês" style="flex:1"><input type="text" data-vpt placeholder="português" style="flex:1"><select data-vlvl><option>A1</option><option>A2</option><option>B1</option><option>B2</option></select><button class="btn primary" data-vsave>Salvar</button></div><p class="small muted" data-vout></p></div>
    <h2>Usuários</h2><div class="card scroll-x"><table class="t"><thead><tr><th>E-mail</th><th>Nome</th><th>Admin</th><th>XP</th><th>Criado</th></tr></thead><tbody>${users.map(x => `<tr><td>${esc(x.email)}</td><td>${esc(x.name)}</td><td>${x.is_admin ? "sim" : ""}</td><td>${x.xp}</td><td>${new Date(x.created_at).toLocaleDateString("pt-BR")}</td></tr>`).join("")}</tbody></table></div>`;
  $$("[data-status]", main).forEach(s => s.onchange = async () => { await api(`/admin/lessons/${s.dataset.status}`, { method: "PATCH", body: { status: s.value } }); toast("Status atualizado"); });
  $$("[data-edit]", main).forEach(b => b.onclick = async () => {
    const l = await api(`/admin/lessons/${b.dataset.edit}`), ed = $("[data-editor]", main);
    ed.innerHTML = `<div class="card"><h2 style="margin-top:0">${esc(l.title)}</h2><p class="small muted">Edite o JSON de enunciado (prompt) e gabarito (answer). Inclua variantes válidas em "accepted" (RB-04).</p>
      ${l.exercises.map(e => `<details><summary>${e.id} · ${esc(e.type)} · ${esc(e.phase)}</summary><label class="field"><span>prompt</span><textarea data-p="${e.id}" rows="4" style="font-family:monospace">${esc(JSON.stringify(e.prompt, null, 1))}</textarea></label>
        <label class="field"><span>answer</span><textarea data-a="${e.id}" rows="4" style="font-family:monospace">${esc(JSON.stringify(e.answer, null, 1))}</textarea></label><button class="btn small primary" data-sx="${e.id}">Salvar exercício</button></details>`).join("")}</div>`;
    $$("[data-sx]", ed).forEach(s => s.onclick = async () => {
      try { await api(`/admin/exercises/${s.dataset.sx}`, { method: "PATCH", body: { prompt: JSON.parse($(`[data-p="${s.dataset.sx}"]`, ed).value), answer: JSON.parse($(`[data-a="${s.dataset.sx}"]`, ed).value) } }); toast("Exercício salvo ✓"); }
      catch (err) { toast("JSON inválido ou erro: " + err.message); }
    });
    ed.scrollIntoView({ behavior: "smooth" });
  });
  $("[data-vsave]", main).onclick = async () => {
    const r = await api("/admin/vocabulary", { method: "POST", body: { en: $("[data-ven]", main).value, pt: $("[data-vpt]", main).value, level: $("[data-vlvl]", main).value } });
    $("[data-vout]", main).textContent = `Salvo #${r.id} · ${r.ipa} · pronúncia: ${r.respelling}`;
  };
}
