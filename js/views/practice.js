import { $, $$, annotate, api, canListen, en, esc, listen, shuffle, speak, state, toast } from "../core.js";

export const normalizeClient = s => String(s || "").toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ]/g, " ").replace(/\s+/g, " ").trim()
  .replace(/\bi'm\b/g, "i am").replace(/\bdon't\b/g, "do not").replace(/\bdoesn't\b/g, "does not").replace(/\bdidn't\b/g, "did not")
  .replace(/\bisn't\b/g, "is not").replace(/\baren't\b/g, "are not").replace(/\bwon't\b/g, "will not").replace(/\bcan't\b/g, "can not")
  .replace(/\b(he|she|it|that|what)'s\b/g, "$1 is").replace(/\b(you|we|they)'re\b/g, "$1 are").replace(/\b(i|you|we|they)'ve\b/g, "$1 have")
  .replace(/\b(i|you|he|she|we|they)'ll\b/g, "$1 will").replace(/\b(has|have)n't\b/g, "$1 not");

// ------------------------------------------------------------------ Professor IA
export async function viewTutor(main) {
  const st = await api("/ai/status");
  const convs = await api("/ai/conversations");
  let conv = null;
  main.innerHTML = `<h1>Professor IA</h1>
    <p class="sub">Converse, tire dúvidas e pratique situações reais. ${st.offline ? `<span class="pill pri">Professor offline</span>` : st.provider === "ollama" ? `<span class="pill ok">IA local ativa · ${esc(st.model)}</span>` : `<span class="pill warn">Modo básico (sem IA local)</span>`}</p>
    ${st.offline ? `<p class="small muted">No celular o professor funciona sem internet: corrige os erros mais comuns de brasileiros e conduz conversas roteirizadas por cenário. Escreva "resumo" para ver as correções da conversa.</p>` : ""}
    ${st.provider !== "ollama" && !st.offline ? `<details class="card"><summary><b>Ativar a IA local gratuita (Ollama)</b> — sem custo, sem limite de mensagens, nada sai do seu computador</summary>
      <ol class="small"><li>Instale o Ollama: <code>winget install Ollama.Ollama</code></li><li>Baixe um modelo leve: <code>ollama pull qwen2.5:3b</code> (ou <code>llama3.2:3b</code>; para PCs fortes, <code>qwen2.5:7b</code>)</li><li>Deixe o Ollama aberto e recarregue esta página.</li></ol>
      <p class="small muted">Sem o Ollama, o professor funciona em modo básico: corrige erros comuns de brasileiros e conduz role-plays roteirizados.</p></details>` : ""}
    <div class="card"><div class="row"><label style="flex:1;min-width:180px"><span class="small muted">Modo</span><select data-mode>${Object.entries(st.modes).map(([k, v]) => `<option value="${k}" ${k === "normal" ? "selected" : ""}>${esc(v.split(":")[0])}</option>`).join("")}</select></label>
      <label style="flex:1;min-width:180px"><span class="small muted">Cenário</span><select data-scn>${Object.entries(st.scenarios).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
      <button class="btn primary" data-new style="align-self:flex-end">Nova conversa</button></div>
      <p class="muted small" data-modedesc></p>
      <div class="chat" data-chat aria-live="polite"><div class="empty">Escolha um modo e um cenário e comece a conversa. Escreva em inglês do seu jeito — erros fazem parte!</div></div>
      <div class="composer"><textarea data-in lang="en" placeholder="Escreva sua mensagem…" aria-label="Mensagem" disabled></textarea>
        <button class="icon-btn" data-mic aria-label="Falar" ${canListen() ? "" : "hidden"} disabled>🎙️</button><button class="btn primary" data-send disabled>Enviar</button></div>
      <div class="row" style="margin-top:8px"><button class="btn small ghost" data-summary disabled>📋 Resumo de correções</button><span class="spacer"></span><span class="muted small">${state.user.profile.consents?.ai_history === false ? "Histórico desativado: as mensagens não são salvas." : "Histórico salvo (pode apagar em Perfil)."}</span></div></div>
    ${convs.length ? `<h2>Conversas anteriores</h2><div class="card">${convs.slice(0, 8).map(c => `<div class="row" style="padding:6px 0"><button class="btn small ghost" data-open="${c.id}">💬 ${esc(c.title)} · ${esc(st.modes[c.mode]?.split(":")[0] || c.mode)}</button><span class="muted small">${new Date(c.created_at).toLocaleDateString("pt-BR")} · ${c.messages} msg</span><span class="spacer"></span><button class="btn small ghost" data-del="${c.id}" aria-label="Apagar conversa">🗑️</button></div>`).join("")}</div>` : ""}`;
  const chat = $("[data-chat]", main), inp = $("[data-in]", main), send = $("[data-send]", main), mic = $("[data-mic]", main);
  const desc = () => { $("[data-modedesc]", main).textContent = st.modes[$("[data-mode]", main).value]; };
  $("[data-mode]", main).onchange = desc; desc();
  const enable = on => { [inp, send, mic, $("[data-summary]", main)].forEach(e => e.disabled = !on); if (on) inp.focus(); };
  const bubble = (role, text) => {
    chat.querySelector(".empty")?.remove();
    const html = esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>").replace(/(^|\s)_(.+?)_(?=\s|$)/g, "$1<i>$2</i>");
    chat.insertAdjacentHTML("beforeend", `<div class="msg ${role}"><span class="mixed">${html}</span>${role === "assistant" ? ` <button class="btn small ghost" data-read aria-label="Ouvir resposta">🔊</button>` : ""}</div>`);
    const last = chat.lastElementChild; $("[data-read]", last)?.addEventListener("click", () => speak(englishOnly(text)));
    annotate(last); chat.scrollTop = chat.scrollHeight;
  };
  const start = async (opening = true) => {
    conv = await api("/ai/conversations", { method: "POST", body: { mode: $("[data-mode]", main).value, scenario: $("[data-scn]", main).value } });
    chat.innerHTML = ""; enable(true);
    if (opening) await talk("Hi!", true);
  };
  const talk = async (text, silentUser = false) => {
    if (!silentUser) bubble("user", text);
    chat.insertAdjacentHTML("beforeend", `<div class="msg assistant" data-typing>…</div>`); enable(false);
    try { const r = await api(`/ai/conversations/${conv.id}/messages`, { method: "POST", body: { content: text } }); chat.querySelector("[data-typing]")?.remove(); bubble("assistant", r.reply); }
    catch (err) { chat.querySelector("[data-typing]")?.remove(); toast(err.message); }
    enable(true);
  };
  $("[data-new]", main).onclick = () => start();
  send.onclick = () => { const t = inp.value.trim(); if (!t) return; inp.value = ""; talk(t); };
  inp.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send.click(); } };
  $("[data-summary]", main).onclick = () => talk("resumo");
  mic.onclick = async () => { mic.classList.add("mic-on"); try { const t = await listen(); if (t) inp.value = (inp.value + " " + t).trim(); } catch (err) { toast(err.message); } mic.classList.remove("mic-on"); inp.focus(); };
  main.addEventListener("click", async e => {
    const o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
    if (o) { const c = await api(`/ai/conversations/${o.dataset.open}`); conv = c; chat.innerHTML = ""; c.messages.forEach(m => bubble(m.role, m.content)); enable(true); $("[data-mode]", main).value = c.mode; $("[data-scn]", main).value = c.scenario; desc(); }
    if (d) { await api(`/ai/conversations/${d.dataset.del}`, { method: "DELETE" }); d.closest(".row").remove(); toast("Conversa apagada"); }
  });
}
function englishOnly(text) {
  // Lê em voz alta só os trechos em inglês (linhas sem acentuação típica do português)
  return text.split("\n").filter(l => l.trim() && !/[ãõçáéíóúâê]/i.test(l) && !/^[-📝📋]/.test(l.trim())).join(". ").replace(/[*_]/g, "") || text.replace(/[*_]/g, "");
}

// ------------------------------------------------------------------ Jogos
export async function viewGames(main) {
  const games = await api("/games");
  main.innerHTML = `<h1>Jogos</h1><p class="sub">Partidas rápidas com cronômetro para fixar vocabulário, verbos, pronomes, estruturas e sons. Os pontos premiam acertos e consistência.</p>
    <div class="grid">${games.map(g => `<a class="card game-card" href="#/game/${g.key}" style="text-decoration:none;color:inherit"><div class="gi" aria-hidden="true">${g.icon}</div><h3>${esc(g.title)}</h3><p class="muted small">${esc(g.desc)}</p>
      <div class="row small"><span class="pill">⏱️ ${g.seconds}s</span>${g.best ? `<span class="pill ok">🏆 ${g.best}</span>` : ""}${g.plays ? `<span class="muted">${g.plays} partida(s)</span>` : ""}</div></a>`).join("")}</div>`;
}

export async function viewGame(main, key) {
  const data = await api(`/games/${key}`);
  main.innerHTML = `<div class="row"><a class="btn small ghost" href="#/games">← Jogos</a></div><div class="card" style="text-align:center"><div style="font-size:3rem">${data.icon}</div><h1>${esc(data.title)}</h1><p>${esc(data.desc)}</p>
    <p class="muted">⏱️ ${data.seconds} segundos · nível ${esc(data.level)}</p><div class="row" style="justify-content:center"><label class="small muted">Nível <select data-lvl>${["A1", "A2", "B1"].map(l => `<option ${l === data.level ? "selected" : ""}>${l}</option>`).join("")}</select></label><button class="btn primary" data-start>▶ Jogar</button></div></div>`;
  $("[data-start]", main).onclick = async () => { const lvl = $("[data-lvl]", main).value; const d = lvl === data.level ? data : await api(`/games/${key}?level=${lvl}`); play(main, key, d); };
}

function play(main, key, data) {
  let score = 0, correct = 0, total = 0, combo = 0, left = data.seconds, idx = 0, over = false;
  const startedAt = Date.now();
  main.innerHTML = `<div class="row"><a class="btn small ghost" href="#/games">← Sair</a><span class="spacer"></span><b>${esc(data.title)}</b></div>
    <div class="timer" role="timer" aria-label="Tempo restante"><div data-bar style="width:100%"></div></div>
    <div class="hud"><span data-time>⏱️ ${left}s</span><span>⭐ <span data-score>0</span></span><span class="combo" data-combo></span><span class="spacer"></span><span class="muted" data-count></span></div><div class="card" data-stage></div>`;
  const stage = $("[data-stage]", main);
  const hud = () => { $("[data-score]", main).textContent = score; $("[data-combo]", main).textContent = combo > 1 ? `🔥 x${combo}` : ""; $("[data-count]", main).textContent = `${Math.min(idx + 1, data.items.length)}/${data.items.length}`; };
  const timer = setInterval(() => { left--; $("[data-time]", main).textContent = `⏱️ ${left}s`; $("[data-bar]", main).style.width = `${100 * left / data.seconds}%`; if (left <= 0) end(); }, 1000);
  window.addEventListener("hashchange", () => clearInterval(timer), { once: true });
  const hit = (ok, n = 1) => { total += n; if (ok) { correct += n; combo++; score += 10 * n + Math.min(combo, 10) * 2; stage.classList.remove("flash-ok"); void stage.offsetWidth; stage.classList.add("flash-ok"); } else { combo = 0; stage.classList.remove("flash-bad"); void stage.offsetWidth; stage.classList.add("flash-bad"); } hud(); };
  const next = () => { idx++; if (idx >= data.items.length) end(); else render(); };
  const reveal = (msg, ms = 1100) => new Promise(r => { stage.insertAdjacentHTML("beforeend", `<div class="feedback bad" role="status">${msg}</div>`); annotate(stage); setTimeout(r, ms); });

  async function end() {
    if (over) return; over = true; clearInterval(timer);
    const secs = Math.round((Date.now() - startedAt) / 1000) + (left > 0 ? 0 : 0);
    const timeBonus = idx >= data.items.length ? Math.max(0, left) * 2 : 0; score += timeBonus;
    const r = await api(`/games/${key}/score`, { method: "POST", body: { score, correct, total, seconds: secs } }).catch(() => ({}));
    main.innerHTML = `<div class="card" style="text-align:center"><div style="font-size:3rem">${r.new_record ? "🏆" : "🎯"}</div><h1>${r.new_record ? "Novo recorde!" : "Fim de jogo"}</h1>
      <div class="grid" style="text-align:left"><div class="card"><div class="kpi">${score}</div><div class="kpi-label">pontos${timeBonus ? ` (bônus de tempo +${timeBonus})` : ""}</div></div><div class="card"><div class="kpi">${correct}/${total}</div><div class="kpi-label">acertos</div></div><div class="card"><div class="kpi">${r.best ?? "—"}</div><div class="kpi-label">seu recorde</div></div></div>
      <div class="row" style="justify-content:center;margin-top:16px"><button class="btn primary" data-again>Jogar de novo</button><a class="btn" href="#/games">Outros jogos</a></div></div>`;
    (r.achievements || []).forEach(a => toast(`🏅 Conquista: ${a}`));
    $("[data-again]", main).onclick = async () => play(main, key, await api(`/games/${key}?level=${data.level}`));
  }

  const typeInput = (onSubmit, placeholder = "Digite em inglês…") => {
    stage.insertAdjacentHTML("beforeend", `<div class="row" style="margin-top:12px"><input type="text" data-in lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${placeholder}" style="flex:1" aria-label="Resposta"><button class="btn primary" data-ok>OK</button><button class="btn ghost" data-skip>Pular</button></div>`);
    const inp = $("[data-in]", stage); inp.focus();
    const go = () => onSubmit(inp.value); $("[data-ok]", stage).onclick = go; inp.onkeydown = e => { if (e.key === "Enter") go(); };
    $("[data-skip]", stage).onclick = () => onSubmit(null);
  };

  function render() {
    hud(); const it = data.items[idx];
    if (key === "match_columns") {
      const right = shuffle(it.pairs.map(p => p[1])); let sel = null, done = 0;
      stage.innerHTML = `<p class="muted">Ligue as colunas: inglês ↔ português</p><div class="match"><div class="col">${it.pairs.map(p => `<button data-l="${esc(p[0])}">${en(p[0], "nopop")}</button>`).join("")}</div><div class="col">${right.map(r => `<button data-r="${esc(r)}">${esc(r)}</button>`).join("")}</div></div>`;
      stage.onclick = e => {
        const l = e.target.closest("[data-l]"), r = e.target.closest("[data-r]");
        if (l && !l.classList.contains("done")) { $$("[data-l]", stage).forEach(x => x.classList.remove("sel")); l.classList.add("sel"); sel = l; speak(l.dataset.l, { rate: 1.1 }); }
        if (r && sel && !r.classList.contains("done")) {
          const ok = it.pairs.find(p => p[0] === sel.dataset.l)[1] === r.dataset.r; hit(ok);
          if (ok) { sel.classList.replace("sel", "done"); r.classList.add("done"); sel = null; if (++done === it.pairs.length) { stage.onclick = null; setTimeout(next, 300); } }
          else { r.classList.add("err"); setTimeout(() => r.classList.remove("err"), 400); }
        }
      };
    } else if (key === "floating_blocks") {
      const picked = [];
      stage.innerHTML = `<p class="muted">Monte em inglês:</p><p class="big-en">${esc(it.pt)}</p><div class="answer-line" data-line></div><div class="arena" data-arena></div><div class="row" style="margin-top:10px"><button class="btn ghost" data-skip>Pular</button><span class="spacer"></span><button class="btn" data-clear>↺ Limpar</button><button class="btn primary" data-ok>Confirmar</button></div>`;
      const arena = $("[data-arena]", stage);
      it.blocks.forEach((b, i) => { const el = document.createElement("button"); el.className = "wtile float en nopop"; el.lang = "en"; el.textContent = b; el.dataset.i = i; el.dataset.t = b;
        el.style.left = `${8 + (i % 4) * 23 + Math.random() * 6}%`; el.style.top = `${15 + Math.floor(i / 4) * 30 + Math.random() * 10}%`; el.style.animationDelay = `${-Math.random() * 6}s`; el.style.animationDuration = `${5 + Math.random() * 3}s`; arena.appendChild(el); });
      const draw = () => { $("[data-line]", stage).innerHTML = picked.map((p, k) => `<button class="wtile" data-k="${k}">${en(p.t, "nopop")}</button>`).join("") || `<span class="muted">Toque nos blocos que flutuam ↓</span>`; $$(".float", arena).forEach(el => el.hidden = picked.some(p => p.i === +el.dataset.i)); annotate(stage); };
      arena.onclick = e => { const b = e.target.closest(".float"); if (b) { picked.push({ i: +b.dataset.i, t: b.dataset.t }); speak(b.dataset.t, { rate: 1.1 }); draw(); } };
      $("[data-line]", stage).onclick = e => { const k = e.target.closest("[data-k]"); if (k) { picked.splice(+k.dataset.k, 1); draw(); } };
      $("[data-clear]", stage).onclick = () => { picked.length = 0; draw(); };
      $("[data-skip]", stage).onclick = async () => { hit(false); await reveal(`Resposta: ${en(it.answer)}`); next(); };
      $("[data-ok]", stage).onclick = async () => { const ok = normalizeClient(picked.map(p => p.t).join(" ")) === normalizeClient(it.answer); hit(ok); if (!ok) await reveal(`Resposta: ${en(it.answer)}`, 1600); next(); };
      draw();
    } else if (key === "image_name") {
      stage.innerHTML = `<div class="emoji-big" role="img" aria-label="Imagem">${it.emoji}</div>`;
      typeInput(async v => { const ok = v != null && normalizeClient(v) === normalizeClient(it.answer); hit(ok); if (!ok) await reveal(`Era: ${en(it.answer)}${it.pt ? " — " + esc(it.pt) : ""}`); next(); });
    } else if (key === "verb_race") {
      stage.innerHTML = `<p class="muted">Conjugue (afirmativa) · <b>${esc(it.tense)}</b></p><p class="big-en">${en(it.prompt)}</p><p class="muted small">${esc(it.verb_pt)}</p>`;
      typeInput(async v => { const ok = v != null && normalizeClient(v) === normalizeClient(it.answer); hit(ok); if (!ok) await reveal(`Resposta: ${en(it.answer)}`, 1500); next(); }, "Ex.: She goes");
    } else if (key === "pronoun_quiz" || key === "sound_duel" || key === "true_false") {
      const opts = key === "true_false" ? [["true", "✅ Verdadeiro"], ["false", "❌ Falso"]] : it.options.map(o => [o, o]);
      stage.innerHTML = key === "pronoun_quiz" ? `<p class="big-en">${en(it.sentence)}</p>` : key === "sound_duel" ? `<p class="muted">Qual palavra você ouviu?</p><div class="audio-big"><button class="icon-btn" data-say aria-label="Ouvir de novo">🔊</button></div>`
        : `<p class="big-en" style="text-align:center">${en(it.en)} = <b>${esc(it.pt)}</b> ?</p>`;
      stage.insertAdjacentHTML("beforeend", `<div class="options">${opts.map(([v, t]) => `<button class="opt" data-o="${esc(v)}">${key !== "true_false" ? en(t, "nopop") : esc(t)}</button>`).join("")}</div>`);
      if (key === "sound_duel") { $("[data-say]", stage).onclick = () => speak(it.audio_text); setTimeout(() => speak(it.audio_text), 200); }
      $$(".opt", stage).forEach(b => b.onclick = async () => {
        const ok = String(it.answer) === b.dataset.o; hit(ok); $$(".opt", stage).forEach(x => x.disabled = true); b.classList.add(ok ? "correct" : "wrong");
        if (!ok) await reveal(key === "true_false" ? `${en(it.en)} = ${esc(it.correct_pt)}` : `Resposta: ${en(String(it.answer))}`); else await new Promise(r => setTimeout(r, 250));
        next();
      });
    } else if (key === "dictation_race") {
      stage.innerHTML = `<p class="muted">Ouça e escreva:</p><div class="audio-big"><button class="icon-btn" data-say aria-label="Ouvir">🔊</button><button class="icon-btn" data-slow aria-label="Ouvir devagar">🐢</button></div>`;
      $("[data-say]", stage).onclick = () => speak(it.audio_text); $("[data-slow]", stage).onclick = () => speak(it.audio_text, { rate: 0.6 }); setTimeout(() => speak(it.audio_text), 200);
      typeInput(async v => { const ok = v != null && normalizeClient(v) === normalizeClient(it.answer); hit(ok); if (!ok) await reveal(`Era: ${en(it.answer)} — ${esc(it.pt)}`); next(); });
    } else if (key === "word_scramble") {
      stage.innerHTML = `<p class="muted">Dica: <b>${esc(it.hint)}</b></p><p class="big-en" style="letter-spacing:.3em;text-align:center">${esc(it.letters.join(" ").toUpperCase())}</p>`;
      typeInput(async v => { const ok = v != null && normalizeClient(v) === normalizeClient(it.answer); hit(ok); if (!ok) await reveal(`Era: ${en(it.answer)}`); next(); });
    } else if (key === "structure_builder") {
      stage.innerHTML = `<p class="muted">Complete a lacuna:</p><p class="big-en">${en(it.sentence)}</p>`;
      typeInput(async v => { const ok = v != null && normalizeClient(v) === normalizeClient(it.answer); hit(ok); if (!ok) await reveal(`Resposta: ${en(it.answer)}`); next(); }, "do, does, is, are…");
    }
    annotate(stage);
  }
  render();
}
