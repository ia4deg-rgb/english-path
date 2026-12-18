import { $, $$, annotate, api, en, esc, speak, toast } from "../core.js";
import { normalizeClient } from "./practice.js";

// ------------------------------------------------------------------ Vocabulário
export async function viewVocab(main) {
  const f = { q: "", level: "", theme: "", mine: false, favorites: false, offset: 0 };
  main.innerHTML = `<h1>Vocabulário</h1><p class="sub">As 1000 palavras mais usadas em conversas, com áudio, pronúncia, IPA e exemplo. Adicione à revisão para memorizar com repetição espaçada.</p>
    <div class="card"><div class="row"><input type="search" data-q placeholder="Buscar em inglês ou português…" aria-label="Buscar palavra" style="flex:2;min-width:200px">
      <select data-level aria-label="Nível"><option value="">Todos os níveis</option><option>A1</option><option>A2</option><option>B1</option></select>
      <select data-theme aria-label="Tema"><option value="">Todos os temas</option></select></div>
      <div class="row"><label class="check"><input type="checkbox" data-mine> Meu caderno</label><label class="check"><input type="checkbox" data-fav> ⭐ Favoritas</label><span class="spacer"></span><button class="btn small" data-addpage>＋ Adicionar página à revisão</button></div></div>
    <p class="muted small" data-total role="status"></p><div data-list></div><div class="row" style="justify-content:center;margin-top:12px"><button class="btn" data-prev>← Anterior</button><button class="btn" data-more>Próxima →</button></div>`;
  let current = [];
  const load = async () => {
    const qs = new URLSearchParams({ q: f.q, level: f.level, theme: f.theme, mine: f.mine, favorites: f.favorites, offset: f.offset, limit: 30 });
    const d = await api(`/vocabulary?${qs}`); current = d.items;
    const sel = $("[data-theme]", main); if (sel.options.length === 1) d.themes.forEach(t => sel.add(new Option(t, t)));
    $("[data-total]", main).textContent = `${d.total} palavra(s) · mostrando ${d.total ? f.offset + 1 : 0}–${Math.min(f.offset + 30, d.total)}`;
    $("[data-prev]", main).disabled = f.offset === 0; $("[data-more]", main).disabled = f.offset + 30 >= d.total;
    $("[data-list]", main).innerHTML = d.items.length ? `<div class="card scroll-x"><table class="t"><thead><tr><th>#</th><th>Palavra</th><th>Tradução</th><th>Exemplo</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>
      ${d.items.map(v => `<tr><td class="muted">${v.rank ?? ""}</td><td><span class="en-block">${v.emoji ? v.emoji + " " : ""}${en(v.en)}</span><div class="muted small">${esc(v.ipa)} · ${esc(v.pos)} · ${v.level}</div></td>
        <td>${esc(v.pt)}</td><td><span class="en small">${esc(v.example)}</span><div class="muted small">${esc(v.example_pt)}</div></td>
        <td style="white-space:nowrap"><button class="icon-btn" data-say="${esc(v.en)}" aria-label="Ouvir ${esc(v.en)}">🔊</button>
        <button class="icon-btn" data-fav="${v.id}" aria-pressed="${!!v.state?.favorite}" aria-label="Favoritar ${esc(v.en)}">${v.state?.favorite ? "⭐" : "☆"}</button>
        ${v.state ? `<span class="pill ${v.state.state === "mastered" ? "ok" : "pri"}" title="Próxima revisão">${esc(v.state.state)}</span>` : `<button class="btn small" data-learn="${v.id}">＋ Revisar</button>`}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty card">Nenhuma palavra encontrada.</div>`;
    annotate(main);
  };
  let t; $("[data-q]", main).oninput = e => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.offset = 0; load(); }, 300); };
  $("[data-level]", main).onchange = e => { f.level = e.target.value; f.offset = 0; load(); };
  $("[data-theme]", main).onchange = e => { f.theme = e.target.value; f.offset = 0; load(); };
  $("[data-mine]", main).onchange = e => { f.mine = e.target.checked; f.offset = 0; load(); };
  $("[data-fav]", main).onchange = e => { f.favorites = e.target.checked; f.offset = 0; load(); };
  $("[data-prev]", main).onclick = () => { f.offset = Math.max(0, f.offset - 30); load(); };
  $("[data-more]", main).onclick = () => { f.offset += 30; load(); };
  $("[data-addpage]", main).onclick = async () => { const r = await api("/vocabulary/learn", { method: "POST", body: { item_ids: current.map(v => v.id) } }); toast(`${r.added} palavra(s) adicionadas à revisão`); load(); };
  $("[data-list]", main).addEventListener("click", async e => {
    const s = e.target.closest("[data-say]"), fav = e.target.closest("[data-fav]"), l = e.target.closest("[data-learn]");
    if (s) speak(s.dataset.say);
    if (fav) { const on = fav.getAttribute("aria-pressed") !== "true"; await api(`/vocabulary/${fav.dataset.fav}`, { method: "PATCH", body: { favorite: on } }); fav.setAttribute("aria-pressed", on); fav.textContent = on ? "⭐" : "☆"; }
    if (l) { await api("/vocabulary/learn", { method: "POST", body: { item_ids: [Number(l.dataset.learn)] } }); l.outerHTML = `<span class="pill pri">new</span>`; toast("Adicionada à revisão ✓"); }
  });
  await load();
}

// ------------------------------------------------------------------ Revisões (SRS)
export async function viewReviews(main) {
  const d = await api("/reviews/due?limit=20");
  if (!d.cards.length) {
    main.innerHTML = `<h1>Revisões</h1><div class="card empty"><div style="font-size:3rem">✅</div><h2>Nada para revisar agora!</h2><p>Novas revisões aparecem conforme o algoritmo agenda. Que tal adicionar palavras do <a href="#/vocab">vocabulário</a> ou fazer uma <a href="#/courses">aula</a>?</p></div>`;
    return;
  }
  let i = 0, right = 0;
  const next = () => { i++; i < d.cards.length ? card() : finish(); };
  const grade = async (g, c) => { const r = await api(`/reviews/${c.id}/answer`, { method: "POST", body: { grade: g } }); if (g > 0) right++; return r; };
  const when = days => days < 1 ? "em alguns minutos" : days < 2 ? "amanhã" : `em ${Math.round(days)} dias`;
  function card() {
    const c = d.cards[i];
    const head = `<div class="lesson-top"><div class="progress"><div style="width:${100 * i / d.cards.length}%"></div></div><span class="muted small">${i + 1}/${d.cards.length} · ${d.total_due} vencidas</span></div>`;
    if (c.mode === "recognition") {
      main.innerHTML = `${head}<div class="card"><span class="pill">reconhecimento</span><p class="big-en" style="text-align:center">${c.emoji ? c.emoji + " " : ""}${en(c.en)}</p>
        <div class="row" style="justify-content:center"><button class="icon-btn" data-say aria-label="Ouvir">🔊</button></div><div class="options">${c.options.map(o => `<button class="opt" data-o="${esc(o)}">${esc(o)}</button>`).join("")}</div><div data-fb></div></div>`;
      $("[data-say]", main).onclick = () => speak(c.en); speak(c.en);
      $$(".opt", main).forEach(b => b.onclick = async () => {
        const ok = b.dataset.o === c.pt; $$(".opt", main).forEach(x => { x.disabled = true; if (x.dataset.o === c.pt) x.classList.add("correct"); }); if (!ok) b.classList.add("wrong");
        const r = await grade(ok ? 2 : 0, c); feedback(ok, c, r);
      });
    } else if (c.mode === "production") {
      main.innerHTML = `${head}<div class="card"><span class="pill pri">produção</span><p class="muted">Escreva em inglês:</p><p class="big-en" style="text-align:center">${esc(c.pt)}</p>
        <input type="text" data-in lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite a palavra em inglês" aria-label="Palavra em inglês">
        <div class="row" style="margin-top:10px"><button class="btn ghost" data-idk>Não lembro</button><span class="spacer"></span><button class="btn primary" data-ok>Verificar</button></div><div data-fb></div></div>`;
      const inp = $("[data-in]", main); inp.focus();
      const submit = async (idk = false) => {
        const ok = !idk && normalizeClient(inp.value) === normalizeClient(c.en);
        const close = !ok && !idk && lev(normalizeClient(inp.value), normalizeClient(c.en)) <= 1;
        const r = await grade(ok ? 2 : close ? 1 : 0, c); feedback(ok || close, c, r, close ? "Quase! Confira a ortografia." : "");
      };
      $("[data-ok]", main).onclick = () => submit(); $("[data-idk]", main).onclick = () => submit(true);
      inp.onkeydown = e => { if (e.key === "Enter") submit(); };
    } else {
      main.innerHTML = `${head}<div class="card"><span class="pill">lembrança</span><p class="big-en" style="text-align:center">${en(c.en)}</p><p class="muted" style="text-align:center">Pense no significado e depois revele.</p>
        <div class="row" style="justify-content:center"><button class="btn primary" data-show>Mostrar resposta</button></div><div data-fb></div></div>`;
      $("[data-show]", main).onclick = () => {
        $("[data-fb]", main).innerHTML = `<p style="text-align:center;font-size:1.2rem"><b>${esc(c.pt)}</b></p><p class="en" style="text-align:center">${esc(c.example)}</p><p class="muted" style="text-align:center">Como foi?</p>
          <div class="row" style="justify-content:center">${[["0", "😵 Errei"], ["1", "😓 Difícil"], ["2", "🙂 Bom"], ["3", "😎 Fácil"]].map(([g, t]) => `<button class="btn" data-g="${g}">${t}</button>`).join("")}</div>`;
        annotate(main); speak(c.en);
        $$("[data-g]", main).forEach(b => b.onclick = async () => { await grade(Number(b.dataset.g), c); next(); });
      };
    }
    annotate(main);
  }
  function feedback(ok, c, r, note = "") {
    $("[data-fb]", main).innerHTML = `<div class="feedback ${ok ? "ok" : "bad"}" role="status"><b>${ok ? "✓ Isso!" : "✗ Resposta:"}</b> ${en(c.en)} = ${esc(c.pt)} ${note ? `<div>${esc(note)}</div>` : ""}
      ${c.example ? `<div class="en small" style="margin-top:6px">${esc(c.example)}</div>` : ""}<div class="muted small">Próxima revisão ${when(r.interval_days)}.</div></div>
      <div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn primary" data-n>Continuar →</button></div>`;
    annotate(main); $("[data-n]", main).focus(); $("[data-n]", main).onclick = next;
  }
  function finish() {
    main.innerHTML = `<div class="card" style="text-align:center"><div style="font-size:3rem">🧠</div><h1>Revisão concluída!</h1><p>${right} de ${d.cards.length} lembradas.</p>
      <p class="muted">Itens errados voltam em alguns minutos; acertos consistentes ganham intervalos maiores.</p><div class="row" style="justify-content:center"><a class="btn primary" href="#/home">Início</a><button class="btn" onclick="location.reload()">Revisar mais</button></div></div>`;
  }
  card();
}

function lev(a, b) {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}

// ------------------------------------------------------------------ Guia (referência)
export async function viewGuide(main, tab = "verbs") {
  const tabs = [["verbs", "🏃 15 verbos"], ["pronouns", "👥 Pronomes"], ["structures", "🏗️ Estruturas"], ["sounds", "👂 Sons"]];
  main.innerHTML = `<h1>Guia</h1><p class="sub">Referência rápida dos pontos essenciais. Toque em qualquer palavra em inglês para ouvir ou traduzir.</p>
    <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<a class="tab" role="tab" aria-selected="${k === tab}" href="#/guide/${k}">${t}</a>`).join("")}</div><div data-c></div>`;
  const c = $("[data-c]", main);
  if (tab === "verbs") {
    const d = await api("/reference/verbs"); let vi = 0;
    const draw = () => {
      const v = d.verbs[vi];
      c.innerHTML = `<div class="chips" role="group" aria-label="Escolha o verbo">${d.verbs.map((x, k) => `<button class="chip" aria-pressed="${k === vi}" data-v="${k}" lang="en">${k + 1}. ${esc(x.base)}</button>`).join("")}</div>
        <div class="card" style="margin-top:14px"><div class="row"><span class="big-en">${en("to " + v.base)}</span><button class="icon-btn" data-say="${esc(v.base)}" aria-label="Ouvir">🔊</button><span class="muted">${esc(v.pt)}</span></div>
          <p>Formas: ${en(v.base)} · ${en(v.third)} · passado ${en(v.past)} · particípio ${en(v.participle)} · ${en(v.ing)}</p>
          <p>${en(v.example)} <span class="muted">— ${esc(v.example_pt)}</span></p></div>
        ${Object.entries(v.tenses).map(([k, t]) => `<div class="card"><h3 style="margin-top:0">${esc(t.title)} <span class="muted small">— ${esc(t.use)}</span></h3><div class="scroll-x"><table class="t"><thead><tr><th>Pessoa</th><th>Afirmativa</th><th>Negativa</th><th>Pergunta</th></tr></thead><tbody>
          ${t.rows.map(r => `<tr><td class="muted">${esc(r.person_pt)}</td><td>${en(r.affirmative)} <button class="btn small ghost" data-say="${esc(r.affirmative)}" aria-label="Ouvir">🔊</button></td><td>${en(r.negative)}</td><td>${en(r.question)}</td></tr>`).join("")}</tbody></table></div></div>`).join("")}
        <p class="muted small">${esc(d.note)}</p>`;
      annotate(c);
    };
    c.onclick = e => { const b = e.target.closest("[data-v]"), s = e.target.closest("[data-say]"); if (b) { vi = +b.dataset.v; draw(); } if (s) speak(s.dataset.say); };
    draw();
  } else if (tab === "pronouns") {
    const d = await api("/reference/pronouns");
    c.innerHTML = `<div class="card scroll-x"><table class="t"><thead><tr>${d.columns.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${d.rows.map(r => `<tr>${r.map((x, k) => `<td>${k < 5 ? en(x) : `<span class="muted">${esc(x)}</span>`}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="card"><h3 style="margin-top:0">Como usar</h3><ul>${d.notes.map(n => `<li class="mixed">${esc(n).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>")}</li>`).join("")}</ul></div>
      <div class="card"><h3 style="margin-top:0">Exemplos</h3>${d.examples.map(([e, p]) => `<div class="example"><button class="icon-btn" data-say="${esc(e)}" aria-label="Ouvir">🔊</button><div><div class="en-block">${en(e)}</div><div class="muted">${esc(p)}</div></div></div>`).join("")}</div>`;
  } else if (tab === "structures") {
    const d = await api("/reference/structures");
    c.innerHTML = d.structures.map(s => `<div class="card"><h3 style="margin-top:0">${esc(s.name)}</h3><p><span class="pill pri" lang="en">${esc(s.pattern)}</span></p><p class="mixed">${esc(s.how).replace(/\*(.+?)\*/g, "<i>$1</i>")}</p>
      ${s.examples.map(([e, p]) => `<div class="example"><button class="icon-btn" data-say="${esc(e)}" aria-label="Ouvir">🔊</button><div><div class="en-block">${en(e)}</div><div class="muted">${esc(p)}</div></div></div>`).join("")}</div>`).join("");
  } else {
    const d = await api("/reference/sounds");
    const block = (title, list) => `<h2>${title}</h2><div class="grid">${list.map(s => `<div class="card"><div class="row"><span style="font-size:1.4rem;font-weight:800">${esc(s.ipa)}</span><span class="muted">${esc(s.name)}</span></div>
      <p class="small">${esc(s.tip)}</p><div class="chips">${s.examples.map(w => `<button class="chip" data-say="${esc(w)}">🔊 ${en(w)}</button>`).join("")}</div>
      ${s.pair ? `<p class="small" style="margin-top:8px">Par mínimo: <button class="btn small" data-say="${esc(s.pair[0])}">${en(s.pair[0])}</button> × <button class="btn small" data-say="${esc(s.pair[1])}">${en(s.pair[1])}</button></p>` : ""}</div>`).join("")}</div>`;
    c.innerHTML = `<p class="muted">${esc(d.note)}</p>${block("Vogais e ditongos do inglês", d.vowels)}${block("Sons que não existem (ou são diferentes) no português", d.unique)}
      <p style="margin-top:16px"><a class="btn primary" href="#/game/sound_duel">👂 Treinar no Duelo de sons</a></p>`;
  }
  c.addEventListener("click", e => { const s = e.target.closest("[data-say]"); if (s && tab !== "verbs") speak(s.dataset.say); });
}
