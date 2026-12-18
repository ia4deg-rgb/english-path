// Renderização e correção dos tipos de exercício da aula.
import { $, $$, annotate, api, canListen, en, esc, listen, shuffle, speak, toast } from "./core.js";

const TITLES = {
  multiple_choice: "Escolha a resposta certa", context_choice: "Escolha a resposta que faz sentido", match_pairs: "Ligue os pares",
  order_words: "Monte a frase", fill_blank: "Complete a lacuna", conjugate: "Conjugue o verbo", find_error: "Encontre e corrija o erro",
  translate_pt_en: "Traduza para o inglês", translate_en_pt: "Traduza para o português", dictation: "Ditado: ouça e escreva",
  image_word: "Escreva o nome da imagem em inglês", synonym_antonym: "Sinônimos e antônimos", listen_choice: "Ouça e escolha",
  dialogue_order: "Coloque o diálogo em ordem", open_question: "Produção livre", speak_repeat: "Ouça e repita em voz alta",
};
const PHASE = { guided: "Prática guiada", retrieval: "Recuperação (sem consulta)", production: "Produção" };

/** Renderiza um exercício. onDone({correct, score}) é chamado quando o aluno clica em Continuar. */
export function renderExercise(root, ex, { onDone }) {
  const p = ex.prompt; let started = Date.now(), response = null, usedHint = false;
  root.innerHTML = `<div class="card" aria-live="polite">
    <div class="row"><span class="pill pri">${PHASE[ex.phase] || ""}</span><span class="pill">${ex.knowledge === "production" ? "produção" : "reconhecimento"}</span></div>
    <h2 style="margin-top:12px">${TITLES[ex.type] || ex.type}</h2><div data-body></div><div data-fb></div>
    <div class="sticky-actions"><button class="btn primary" data-check disabled>Verificar</button></div></div>`;
  const body = $("[data-body]", root), check = $("[data-check]", root), fb = $("[data-fb]", root);
  const ready = (resp) => { response = resp; check.disabled = !resp; };
  const textInput = (placeholder = "Digite em inglês…", lang = "en") => {
    body.insertAdjacentHTML("beforeend", `<label class="field"><span class="sr-only">Resposta</span><input type="text" data-in autocomplete="off" autocapitalize="off" spellcheck="false" lang="${lang}" placeholder="${placeholder}"></label>`);
    const inp = $("[data-in]", body); inp.addEventListener("input", () => ready(inp.value.trim() ? { text: inp.value } : null));
    inp.addEventListener("keydown", e => { if (e.key === "Enter" && !check.disabled) check.click(); }); setTimeout(() => inp.focus(), 50);
  };
  const choice = (options, isEn = true) => {
    body.insertAdjacentHTML("beforeend", `<div class="options" role="radiogroup">${options.map(o => `<button class="opt" role="radio" aria-checked="false" data-o="${esc(o)}">${isEn ? en(o, "nopop") : esc(o)}</button>`).join("")}</div>`);
    $$(".opt", body).forEach(b => b.addEventListener("click", () => { $$(".opt", body).forEach(x => { x.classList.remove("selected"); x.setAttribute("aria-checked", "false"); }); b.classList.add("selected"); b.setAttribute("aria-checked", "true"); ready({ choice: b.dataset.o }); }));
  };
  const audioBtns = text => `<div class="audio-big"><button class="icon-btn" data-say aria-label="Ouvir">🔊</button><button class="icon-btn" data-slow aria-label="Ouvir devagar">🐢</button></div>`;
  const bindAudio = text => { $("[data-say]", body).onclick = () => speak(text); $("[data-slow]", body).onclick = () => speak(text, { rate: 0.6 }); setTimeout(() => speak(text), 300); };

  switch (ex.type) {
    case "multiple_choice": case "context_choice":
      body.innerHTML = `<p class="en-block">${looksEnglish(p.question) ? en(p.question) : `<span class="mixed">${esc(p.question)}</span>`}</p>`;
      choice(p.options, true); break;
    case "synonym_antonym":
      body.innerHTML = `<p>${esc(p.question.replace(/“.*”/, ""))}<span class="big-en">${en(p.word)}</span></p>`; choice(p.options); break;
    case "listen_choice":
      body.innerHTML = audioBtns(p.audio_text); bindAudio(p.audio_text); choice(p.options); break;
    case "fill_blank": case "conjugate":
      body.innerHTML = `<p class="big-en">${en(p.sentence)}</p>${p.hint ? `<p class="muted">Dica: ${esc(p.hint)}</p>` : ""}`; textInput("Escreva só a parte que falta…"); break;
    case "find_error":
      body.innerHTML = `<p class="muted">A frase abaixo tem um erro. Escreva a frase inteira corrigida.</p><p class="big-en">${en(p.sentence)}</p>`; textInput("Frase corrigida…"); break;
    case "translate_pt_en":
      body.innerHTML = `<p class="big-en">${esc(p.text)}</p>`; textInput(); break;
    case "translate_en_pt":
      body.innerHTML = `<p class="big-en">${en(p.text)}</p><button class="btn small" data-say2>🔊 Ouvir</button>`; $("[data-say2]", body).onclick = () => speak(p.text); textInput("Digite em português…", "pt-BR"); break;
    case "dictation":
      body.innerHTML = audioBtns(p.audio_text); bindAudio(p.audio_text); textInput("Escreva o que ouviu…"); break;
    case "image_word":
      body.innerHTML = `<div class="emoji-big" role="img" aria-label="Imagem para nomear${p.hint ? ": " + esc(p.hint) : ""}">${p.emoji}</div>
        <div class="row" style="justify-content:center"><button class="btn small ghost" data-hint>💡 Ver dica</button><span data-hinttext class="muted"></span></div>`;
      $("[data-hint]", body).onclick = () => { usedHint = true; $("[data-hinttext]", body).textContent = p.hint || "sem dica"; };
      textInput(); break;
    case "order_words": {
      body.innerHTML = `<p class="muted">Traduza montando os blocos:</p><p class="big-en">${esc(p.pt)}</p><div class="answer-line" data-line aria-label="Sua frase"></div><div class="word-bank" data-bank></div>`;
      const line = $("[data-line]", body), bank = $("[data-bank]", body), picked = [];
      const draw = () => {
        line.innerHTML = picked.map((w, i) => `<button class="wtile" data-i="${i}">${en(w.t, "nopop")}</button>`).join("") || `<span class="muted">Toque nos blocos abaixo</span>`;
        bank.innerHTML = p.words.map((w, i) => picked.find(x => x.i === i) ? "" : `<button class="wtile" data-b="${i}">${en(w, "nopop")}</button>`).join("");
        ready(picked.length ? { order: picked.map(x => x.t) } : null); annotate(body);
      };
      body.addEventListener("click", e => { const b = e.target.closest("[data-b]"), l = e.target.closest("[data-i]"); if (b) { picked.push({ i: +b.dataset.b, t: p.words[+b.dataset.b] }); speak(p.words[+b.dataset.b], { rate: 1.05 }); draw(); } if (l) { picked.splice(+l.dataset.i, 1); draw(); } });
      draw(); break;
    }
    case "dialogue_order": {
      body.innerHTML = `<p class="muted">Toque nas falas na ordem correta.</p><div data-line class="options"></div><hr style="border:none;border-top:1px solid var(--border)"><div data-bank class="options"></div>`;
      const picked = [];
      const draw = () => {
        $("[data-line]", body).innerHTML = picked.map((t, i) => `<button class="opt selected" data-i="${i}">${i + 1}. ${en(t, "nopop")}</button>`).join("");
        $("[data-bank]", body).innerHTML = p.lines.filter(t => !picked.includes(t)).map(t => `<button class="opt" data-t="${esc(t)}">${en(t, "nopop")}</button>`).join("");
        annotate(body); ready(picked.length === p.lines.length ? { order: [...picked] } : null);
      };
      body.addEventListener("click", e => { const b = e.target.closest("[data-t]"), l = e.target.closest("[data-i]"); if (b) { picked.push(b.dataset.t); draw(); } if (l) { picked.splice(+l.dataset.i, 1); draw(); } });
      draw(); break;
    }
    case "match_pairs": {
      body.innerHTML = `<div class="match"><div class="col" data-left>${p.left.map(w => `<button data-l="${esc(w)}">${en(w, "nopop")}</button>`).join("")}</div><div class="col" data-right>${p.right.map(w => `<button data-r="${esc(w)}">${esc(w)}</button>`).join("")}</div></div>`;
      const pairs = {}; let selL = null;
      body.addEventListener("click", e => {
        const l = e.target.closest("[data-l]"), r = e.target.closest("[data-r]");
        if (l && !l.classList.contains("done")) { $$("[data-l]", body).forEach(x => x.classList.remove("sel")); l.classList.add("sel"); selL = l; speak(l.dataset.l); }
        if (r && selL && !r.classList.contains("done")) {
          pairs[selL.dataset.l] = r.dataset.r; selL.classList.replace("sel", "done"); r.classList.add("done"); selL.setAttribute("aria-label", `${selL.dataset.l} ligado a ${r.dataset.r}`); selL = null;
          ready(Object.keys(pairs).length === p.left.length ? { pairs } : null);
        }
      });
      const reset = document.createElement("button"); reset.className = "btn small ghost"; reset.textContent = "↺ Recomeçar"; reset.style.marginTop = "10px";
      reset.onclick = () => { Object.keys(pairs).forEach(k => delete pairs[k]); $$(".match button", body).forEach(b => b.classList.remove("done", "sel")); ready(null); };
      body.appendChild(reset); break;
    }
    case "open_question":
      body.innerHTML = `<p class="mixed">${esc(p.question)}</p><label class="field"><span class="sr-only">Sua resposta</span><textarea data-in lang="en" placeholder="Escreva em inglês, do seu jeito…"></textarea></label>
        <p class="muted small">A correção automática aqui é limitada: ela confere tamanho e palavras-chave. Para um feedback completo, envie seu texto ao Professor IA.</p>`;
      $("[data-in]", body).addEventListener("input", e => ready(e.target.value.trim() ? { text: e.target.value } : null)); break;
    case "speak_repeat":
      body.innerHTML = `<p class="big-en">${en(p.text)}</p>${p.pt ? `<p class="muted">${esc(p.pt)}</p>` : ""}
        <div class="audio-big"><button class="icon-btn" data-say aria-label="Ouvir">🔊</button><button class="icon-btn" data-slow aria-label="Ouvir devagar">🐢</button><button class="icon-btn" data-mic aria-label="Gravar minha fala">🎙️</button></div>
        <p data-heard class="muted" style="text-align:center"></p>
        ${canListen() ? "" : `<p class="muted small">Reconhecimento de fala indisponível neste navegador. Repita em voz alta e digite o que falou:</p>`}`;
      $("[data-say]", body).onclick = () => speak(p.text); $("[data-slow]", body).onclick = () => speak(p.text, { rate: 0.6 });
      $("[data-mic]", body).onclick = async e => {
        const b = e.currentTarget; b.classList.add("mic-on");
        try { const t = await listen(); $("[data-heard]", body).textContent = t ? `Ouvi: “${t}”` : "Não ouvi nada."; if (t) ready({ transcript: t }); }
        catch (err) { toast(err.message); } finally { b.classList.remove("mic-on"); }
      };
      if (!canListen()) { body.insertAdjacentHTML("beforeend", `<input type="text" data-typed placeholder="Digite o que você falou">`); $("[data-typed]", body).addEventListener("input", e => ready(e.target.value ? { transcript: e.target.value } : null)); }
      break;
    default: body.textContent = "Tipo de exercício não suportado.";
  }
  annotate(root);

  check.addEventListener("click", async () => {
    if (!response) return; check.disabled = true;
    let res;
    try { res = await api(`/exercises/${ex.id}/attempts`, { method: "POST", body: { response, seconds: (Date.now() - started) / 1000, used_hint: usedHint } }); }
    catch (err) { toast(err.message); check.disabled = false; return; }
    showFeedback(res);
  });

  function showFeedback(res) {
    const ok = res.correct, typo = res.verdict === "typo";
    $$(".opt", body).forEach(b => { if (b.dataset.o === res.expected) b.classList.add("correct"); else if (b.classList.contains("selected") && !ok) b.classList.add("wrong"); });
    let expected = "";
    if (res.expected && typeof res.expected === "string") expected = `<p><b>Resposta ${ok ? "" : "esperada"}:</b> ${en(res.expected)}</p>`;
    if (Array.isArray(res.expected) && !ok) expected = `<p><b>Ordem correta:</b></p><ol>${res.expected.map(t => `<li>${en(t)}</li>`).join("")}</ol>`;
    if (ex.type === "match_pairs" && !ok) expected = `<p>${res.hits} de ${res.total} pares certos.</p><ul>${Object.entries(res.expected).map(([a, b]) => `<li>${en(a)} = ${esc(b)}</li>`).join("")}</ul>`;
    const diff = res.diff && !ok || typo ? `<p class="diff en-block">${(res.diff || []).map(d => d.op === "ok" ? `<span class="ok">${esc(d.text)}</span>` : d.op === "wrong" ? `<span class="wrong">${esc(d.text)}</span> <span class="missing">${esc(d.expected)}</span>` : d.op === "missing" ? `<span class="missing">${esc(d.expected)}</span>` : `<span class="extra">${esc(d.text)}</span>`).join(" ")}</p>` : "";
    const missing = res.missing?.length ? `<p>Tente usar: ${res.missing.map(m => en(m)).join(", ")}</p>` : "";
    const heard = res.heard !== undefined ? `<p>Pontuação de inteligibilidade: <b>${Math.round(res.score * 100)}%</b></p>` : "";
    fb.innerHTML = `<div class="feedback ${ok ? (typo ? "warn" : "ok") : "bad"}" role="status">
      <h3 style="margin-top:0">${ok ? (typo ? "✓ Quase perfeito!" : "✓ Correto!") : res.uncertain ? "Vamos melhorar" : "✗ Ainda não"}</h3>
      ${res.note ? `<p>${esc(res.note)}</p>` : ""}${diff}${expected}${heard}${missing}
      ${res.explanation ? `<p class="mixed">💡 ${esc(res.explanation)}</p>` : ""}
      ${res.alternatives?.length ? `<p class="small">Também aceito: ${res.alternatives.map(a => en(a)).join(" · ")}</p>` : ""}
      ${res.uncertain ? `<p class="small muted">Correção automática limitada para respostas abertas (modelo: ${en(res.expected || "")}).</p>` : ""}
    </div>`;
    annotate(fb);
    const actions = $(".sticky-actions", root);
    actions.innerHTML = `${!ok ? `<button class="btn" data-retry>↺ Tentar de novo</button>` : ""}<button class="btn primary" data-next>Continuar →</button>`;
    $("[data-next]", actions).focus();
    $("[data-next]", actions).onclick = () => onDone(res);
    $("[data-retry]", actions)?.addEventListener("click", () => renderExercise(root, ex, { onDone }));
  }
}

function looksEnglish(s) { return !/[áéíóúãõâêôç“”]|Qual|Como|Escolha/.test(s); }
export { looksEnglish };
