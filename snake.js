// Brain Snake — learn how ONE brain cell responds to pictures.
//
// The player picks an area (V1 / V4 / IT); the game picks one neuron from it
// and uses only that neuron for the whole game. Each round shows that neuron's
// "baseline" picture and two others: one that drove it MORE than the baseline
// and one that drove it LESS. The question (more / less) is random. A right
// answer adds the chosen picture to the snake, which winds 3 across, 1 down:
//
//   H . .        H = animated head, . = pictures
//       .
//   . . .
//   .
//   . . .
//
// Data, built by tools/build_index.py:
//   neurons.js      -> window.NEURONS (one entry per neuron)
//   curves/<id>.js  -> every picture that neuron has, with its response;
//                      loaded only for the chosen neuron.

(() => {
  "use strict";

  const ROUNDS = 15;
  const NAMES = { V1: "Edges", V4: "Shapes", IT: "Objects" };
  const CLASSES = { V1: "edges", V4: "shapes", IT: "objects" };
  // Minimum gap between the baseline and each choice, as a share of the
  // neuron's full response range. Starts easy and shrinks as the snake grows.
  const GAP_START = 0.35;
  const GAP_STEP = 0.015;
  const GAP_MIN = 0.12;

  // ---------- data ----------
  const ALL = (window.NEURONS || []).filter(n => (n.n_images || 0) >= 5);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const imgSrc = (n, f) => `${n.dir}/${f}`;
  const cellName = n => `${n.region} neuron #${n.num}` + (n.session ? ` (recording ${n.session})` : "");

  // Build one round from the game's neuron. Avoids repeating the previous
  // baseline and any exact picture trio already used, when possible.
  function makeRound(gapShare) {
    const n = state.neuron;
    const L = state.pictures;
    const gap = gapShare * (L[L.length - 1].r - L[0].r);
    const bases = L.filter(b => L.some(x => x.r >= b.r + gap) && L.some(x => x.r <= b.r - gap));
    if (!bases.length || gap <= 0) return gapShare > 0.02 ? makeRound(gapShare / 2) : null;

    let best = null;
    for (let tries = 0; tries < 40; tries++) {
      const base = pick(bases);
      const hi = pick(L.filter(x => x.r >= base.r + gap));
      const lo = pick(L.filter(x => x.r <= base.r - gap));
      const key = [base.f, hi.f, lo.f].join("|");
      best = { base, hi, lo, key };
      if (base.f !== state.lastBase && !state.usedTrios.has(key)) break;
    }
    state.usedTrios.add(best.key);
    state.lastBase = best.base.f;
    const ask = Math.random() < 0.5 ? "more" : "less";
    return { n, base: best.base, options: shuffle([best.hi, best.lo]), ask, answer: ask === "more" ? best.hi : best.lo };
  }

  // ---------- snake path ----------
  // Position p along the snake -> [row, col] on a 3-wide board.
  function cellOf(p) {
    const block = Math.floor(p / 4), q = p % 4, row = 2 * block;
    const rightward = block % 2 === 0;
    if (q < 3) return [row, rightward ? q : 2 - q];
    return [row + 1, rightward ? 2 : 0];
  }

  const HEAD_SVG = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path class="tongue" d="M12 50 H-4 M-4 50 L-12 43 M-4 50 L-12 57"
            stroke="#c0392b" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M104 12 C62 8 20 20 10 50 C20 80 62 92 104 88 Z"
            fill="var(--snake)" stroke="var(--snake-dark)" stroke-width="3"/>
      <circle cx="18" cy="44" r="2.2" fill="var(--snake-dark)"/>
      <circle cx="18" cy="56" r="2.2" fill="var(--snake-dark)"/>
      <circle cx="44" cy="31" r="10" fill="#fff" stroke="var(--snake-dark)" stroke-width="2"/>
      <circle cx="44" cy="69" r="10" fill="#fff" stroke="var(--snake-dark)" stroke-width="2"/>
      <circle cx="40" cy="31" r="5" fill="#1d2430"/>
      <circle cx="40" cy="69" r="5" fill="#1d2430"/>
      <ellipse class="lid" cx="44" cy="31" rx="11" ry="11" fill="var(--snake)"/>
      <ellipse class="lid" cx="44" cy="69" rx="11" ry="11" fill="var(--snake)"/>
    </svg>`;

  // ---------- dom ----------
  const $ = id => document.getElementById(id);
  const board = $("board");
  const opts = [$("opt-0"), $("opt-1")];
  const screens = { start: $("screen-start"), meet: $("screen-meet"), play: $("screen-play") };
  const state = { region: null, neuron: null, body: [], round: 0, phase: "idle", log: [], usedTrios: new Set() };

  function show(name) {
    for (const [k, s] of Object.entries(screens)) s.hidden = k !== name;
    window.scrollTo(0, 0);
  }

  function fitBoard() {
    const rows = cellOf(ROUNDS)[0] + 1;
    const avail = window.innerHeight - 120;
    const cell = Math.max(38, Math.min(72, Math.floor(avail / rows)));
    document.documentElement.style.setProperty("--cell", `${cell}px`);
  }

  function renderBoard(newIndex = -1) {
    const cells = [];
    for (let p = 0; p <= ROUNDS; p++) {
      const [row, col] = cellOf(p);
      const style = `grid-row:${row + 1};grid-column:${col + 1}`;
      if (p === 0) {
        cells.push(`<div class="cell head" style="${style}">${HEAD_SVG}</div>`);
      } else if (p <= state.body.length) {
        const f = state.body[p - 1];
        const cls = ["cell", "body", p === state.body.length ? "tail" : "", p - 1 === newIndex ? "new" : ""].join(" ");
        cells.push(`<div class="${cls}" style="${style}"><img src="${imgSrc(state.neuron, f)}" alt=""></div>`);
      } else {
        const next = p === state.body.length + 1 && state.phase !== "over";
        cells.push(`<div class="cell slot ${next ? "next" : ""}" style="${style}"></div>`);
      }
    }
    board.innerHTML = cells.join("");
  }

  function headHappy() {
    const head = board.querySelector(".head");
    if (!head) return;
    head.classList.remove("happy");
    void head.offsetWidth;
    head.classList.add("happy");
  }

  // ---------- choosing the area and the cell ----------
  function chooseArea(region) {
    state.region = region;
    state.neuron = null;
    chooseCell();
  }

  // Pick a random neuron in the chosen area (a different one if we had one).
  function chooseCell() {
    const pool = ALL.filter(n => n.region === state.region && n !== state.neuron);
    state.neuron = pick(pool.length ? pool : ALL.filter(n => n.region === state.region));
    state.pictures = null;
    const n = state.neuron;
    const name = $("meet-name");
    name.textContent = `${NAMES[n.region]} area`;
    name.className = `group-name ${CLASSES[n.region]}`;
    $("meet-cell").innerHTML = `Your brain cell: <b>${cellName(n)}</b>`;
    $("meet-grid").innerHTML = n.top.map(f => `<img src="${imgSrc(n, f)}" alt="">`).join("");
    $("meet-count").textContent = "";
    show("meet");
    loadPictures(n);
  }

  // Load curves/<id>.js (all of this neuron's pictures + responses) with a
  // <script> tag, which also works when the page is opened from disk.
  function loadPictures(n) {
    const btn = $("btn-play");
    btn.disabled = true;
    btn.textContent = "Loading pictures…";
    const done = () => {
      if (state.neuron !== n) return; // player already picked another cell
      const c = (window.CURVES || {})[n.id];
      if (!c) {
        btn.textContent = "Couldn't load this cell's pictures";
        return;
      }
      state.pictures = c.f.map((f, i) => ({ f, r: c.r[i] }));
      $("meet-count").textContent = `It looked at ${state.pictures.length} pictures in all.`;
      btn.disabled = false;
      btn.textContent = "Start";
      btn.focus();
    };
    if (window.CURVES && window.CURVES[n.id]) return done();
    const s = document.createElement("script");
    s.src = `curves/${n.id}.js`;
    s.onload = done;
    s.onerror = done;
    document.head.appendChild(s);
  }

  // ---------- game ----------
  function newGame() {
    if (!state.neuron || !state.pictures) { show("start"); return; } // no cell ready yet
    Object.assign(state, { body: [], round: 0, log: [], phase: "guess", usedTrios: new Set(), lastBase: null });
    show("play");
    $("end").hidden = true;
    $("round").hidden = false;
    const label = $("cell-label");
    label.textContent = cellName(state.neuron);
    label.className = `cell-label ${CLASSES[state.neuron.region]}`;
    fitBoard();
    nextRound();
  }

  function nextRound() {
    state.round++;
    const r = makeRound(Math.max(GAP_MIN, GAP_START - GAP_STEP * state.body.length));
    if (!r) { endGame(); return; }
    state.current = r;
    state.phase = "guess";
    state.roundStart = performance.now();

    $("progress-text").textContent = `Round ${state.round} of ${ROUNDS}`;
    $("question").innerHTML =
      `Which picture made this brain cell fire <b class="${r.ask}">${r.ask.toUpperCase()}</b> than this one?`;
    $("baseline-img").src = imgSrc(r.n, r.base.f);
    $("baseline-val").textContent = "";
    r.options.forEach((o, i) => {
      const b = opts[i];
      b.querySelector("img").src = imgSrc(r.n, o.f);
      b.querySelector(".val").textContent = "";
      b.className = "option";
      b.disabled = false;
    });
    $("feedback").hidden = true;
    renderBoard();
  }

  function choose(i) {
    if (state.phase !== "guess") return;
    state.phase = "reveal";
    const r = state.current;
    const chosen = r.options[i];
    const ok = chosen === r.answer;
    state.log.push({
      id: r.n.id, region: r.n.region, ask: r.ask, base: r.base.f, chosen: chosen.f,
      other: r.options[1 - i].f, correct: ok,
      seconds: +((performance.now() - state.roundStart) / 1000).toFixed(2),
    });

    const fmt = x => x.toFixed(2);
    $("baseline-val").textContent = `(${fmt(r.base.r)})`;
    r.options.forEach((o, j) => {
      const b = opts[j];
      b.disabled = true;
      b.querySelector(".val").textContent = `Activation ${fmt(o.r)}`;
      if (o === r.answer) b.classList.add("right");
      else if (j === i) b.classList.add("wrong");
      else b.classList.add("faded");
    });

    if (ok) {
      state.body.push(chosen.f);
      renderBoard(state.body.length - 1);
      headHappy();
      $("fb-verdict").textContent = "Yes! Your snake grows.";
      $("fb-verdict").className = "verdict good";
      $("fb-detail").textContent = `That picture made the cell fire ${r.ask} than the one on top.`;
    } else {
      $("fb-verdict").textContent = "Not quite.";
      $("fb-verdict").className = "verdict soft";
      $("fb-detail").textContent = `The picture with the green border made the cell fire ${r.ask}.`;
    }
    $("btn-next").textContent = state.round >= ROUNDS ? "See my snake" : "Next";
    $("feedback").hidden = false;
    $("btn-next").focus();
  }

  function advance() {
    if (state.phase !== "reveal") return;
    if (state.round >= ROUNDS) endGame();
    else nextRound();
  }

  function endGame() {
    state.phase = "over";
    $("round").hidden = true;
    $("end").hidden = false;
    const len = state.body.length;
    $("final-length").textContent = len;
    $("final-message").textContent =
      len >= 12 ? "What a long snake. You know this brain cell well." :
      len >= 8 ? "A fine snake. You're learning what this cell likes." :
      "Thank you for playing. Try this cell again to get to know it better.";
    renderBoard();
    headHappy();
    window.lastGameLog = state.log; // inspect from the console
  }

  // ---------- input ----------
  document.querySelectorAll(".mode").forEach(b => b.addEventListener("click", () => chooseArea(b.dataset.region)));
  $("btn-play").addEventListener("click", newGame);
  $("btn-other-cell").addEventListener("click", chooseCell);
  $("btn-again").addEventListener("click", newGame);
  $("btn-new-cell").addEventListener("click", chooseCell);
  $("btn-areas").addEventListener("click", () => show("start"));
  $("btn-next").addEventListener("click", advance);
  opts.forEach((b, i) => b.addEventListener("click", () => choose(i)));
  document.addEventListener("keydown", e => {
    if (e.repeat || state.phase !== "guess" || screens.play.hidden) return;
    if (e.key === "1" || e.key === "ArrowLeft") choose(0);
    if (e.key === "2" || e.key === "ArrowRight") choose(1);
  });
  window.addEventListener("resize", fitBoard);

  if (!ALL.length) {
    document.querySelector(".lead").textContent =
      "No picture data found. Run: python tools/build_index.py";
    document.querySelectorAll(".mode").forEach(b => (b.disabled = true));
  }
})();
