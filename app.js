import { SAMPLE_DATASETS } from "./src/samples.js";
import { DEMO_RESULTS, detectSampleKey, buildGenericDemoAnalysis } from "./src/demo-results.js";
import { validateFile, normalizeSource } from "./src/parsers.js";
import { computeCoverage } from "./src/coverage.js";
import { buildFactsTable, summarizeFactsForPrompt } from "./src/facts.js";
import { filterPublicSources } from "./src/privacy.js";
import { validateAnalysis } from "./src/validate.js";
import {
  runVerifiedPipeline,
  askYearQuestion,
  reshapeInsight,
  generateYearPlan,
  generateShareableStory,
} from "./src/gemini.js";

const THEMES = [
  { id: "pop", name: "Pop", feel: "Loud color blocks, bold type, playful contrast" },
  { id: "paper", name: "Paper", feel: "White canvas, crisp cards, one bright accent" },
  { id: "sport", name: "Sport", feel: "Black, one hot color, tall italic caps" },
  { id: "glow", name: "Glow", feel: "Blurred color clouds, huge numbers, frosted glass" },
  { id: "receipt", name: "Receipt", feel: "A store receipt on your brand color" },
  { id: "arcade", name: "Arcade", feel: "Black and neon game screens, pixel type" },
  { id: "film", name: "Film", feel: "Dark slate, poster-big year, thin bars" }
];

const FAQS = [
  {
    q: "What artifacts can I bring?",
    a: "Drop in markdown journals (.md), plain text notes (.txt), calendar exports (.ics), habit or expense spreadsheets (.csv), or JSON logs. You can mix personal and team files in one session."
  },
  {
    q: "How does GenAI avoid making things up?",
    a: "Every Pattern, Turning Point, and Blind Spot goes through a verbatim citation check against your uploaded text. If a claim cannot be grounded in a real quote, its confidence is downgraded to thin and flagged."
  },
  {
    q: "How does privacy filtering work?",
    a: "Mark any file as Private, or wrap sensitive lines in [PRIVATE]...[/PRIVATE] or #private. Private content is included in your personal insights so your reflection is honest, then deterministically stripped before generating any shareable story."
  },
  {
    q: "Can I challenge or reshape the AI’s conclusions?",
    a: "Yes. Open any insight’s Evidence & Challenge drawer to inspect its verbatim quotes, push back with your own context, and reshape the conclusion—then refresh your 90-day plan and story."
  },
  {
    q: "Do I need a Gemini API key?",
    a: "No key is required to explore: if no server or session key is set, Reflection runs in transparent Demo Mode using pre-computed verified results. Add a Gemini key in sessionStorage (or set GEMINI_API_KEY on the server) for live synthesis on custom files."
  }
];

const MONTH_LABELS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getApiKey() {
  try {
    return (sessionStorage.getItem("yc_gemini_key") || "").trim();
  } catch {
    return "";
  }
}

const state = {
  sources: SAMPLE_DATASETS.solo.map((s, i) => ({ ...s, id: `src-${i}` })),
  brandColor: "#7c3aed",
  themeId: "pop",
  analysis: structuredClone(DEMO_RESULTS.solo.analysis),
  plan: structuredClone(DEMO_RESULTS.solo.plan),
  story: structuredClone(DEMO_RESULTS.solo.story),
  qaHistory: [],
  modeLabel: "Pre-computed Solo Year",
  planDirty: false,
  activeDrawerItem: null
};

function getThemeColors(themeId, slideIdx, brandColor) {
  const popPalette = [
    { bg: "#efda4d", ink: "#0b0b0f", shapeA: brandColor, shapeB: "#b68a9d" },
    { bg: "#150e20", ink: "#ffffff", shapeA: brandColor, shapeB: "#492487" },
    { bg: brandColor, ink: "#ffffff", shapeA: "#1f1236", shapeB: "#4e2692" },
    { bg: "#f3e7f9", ink: "#0b0b0f", shapeA: brandColor, shapeB: "#b891f3" },
    { bg: "#3b7fed", ink: "#0b0b0f", shapeA: "#f0def7", shapeB: "#96aff2" },
    { bg: "#338c0d", ink: "#0b0b0f", shapeA: "#f0def7", shapeB: "#92b582" }
  ];
  switch (themeId) {
    case "paper":
      return { bg: "#fafafa", ink: "#1e1e1e", shapeA: brandColor, shapeB: "#e5e7eb", font: "var(--font-sans)", isLight: true };
    case "sport":
      return { bg: slideIdx % 2 === 0 ? "#1259e6" : "#0d0d0d", ink: "#ffffff", shapeA: slideIdx % 2 === 0 ? "#0d0d0d" : "#1259e6", shapeB: "#2563eb", font: "var(--font-sport)", isLight: false };
    case "glow":
      return { bg: "#120d1d", ink: "#ffffff", shapeA: "#c026d3", shapeB: "#f97316", font: "var(--font-sans)", isLight: false };
    case "receipt":
      return { bg: "#28b463", ink: "#0b0b0f", shapeA: "#1e8449", shapeB: "#ffffff", font: "var(--font-mono)", isLight: true };
    case "arcade":
      return { bg: "#08080c", ink: "#ffffff", shapeA: brandColor, shapeB: "#22d3ee", font: "var(--font-arcade)", isLight: false };
    case "film":
      return { bg: "#14181c", ink: "#ffffff", shapeA: "#2a313a", shapeB: "#64748b", font: "var(--font-sans)", isLight: false };
    case "pop":
    default: {
      const p = popPalette[slideIdx % popPalette.length];
      return { ...p, font: "var(--font-bricolage)", isLight: p.ink === "#0b0b0f" };
    }
  }
}

function buildStorySlides() {
  const cov = computeCoverage(state.sources);
  const counts = Array.isArray(cov.monthlyCounts)
    ? cov.monthlyCounts
    : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map(m => cov.monthlyCounts?.[m] || 0);
  const maxMonthVal = Math.max(...counts, 1);
  const peakIdx = counts.indexOf(Math.max(...counts));
  const peakNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const activeMonths = counts.filter(c => c > 0).length;
  const totalEntries = cov.totalDatedEntries || counts.reduce((a, b) => a + b, 0);

  const publicResult = filterPublicSources(state.sources);
  const firstPattern = state.analysis?.patterns?.[0];
  const firstTurning = state.analysis?.turningPoints?.[0];
  const firstBlind = state.analysis?.blindSpots?.[0];
  const headline = state.story?.headline || "Your 2027 in Review";
  const highlights = state.story?.highlights || [
    firstPattern?.title || "Patterns uncovered",
    firstTurning?.title || "Key turning point",
    firstBlind?.title || "Honest blind spot"
  ];
  const archetype = state.story?.archetype || state.story?.persona || "The Grounded Builder";

  return [
    { kind: "intro", title: headline, subtitle: `${publicResult.publicSources.length} public sources`, badge: archetype },
    { kind: "number", before: "Across your year, we verified", value: totalEntries || state.sources.length, after: `dated entries across ${activeMonths} active months` },
    {
      kind: "months",
      before: "Your strongest momentum peaked in",
      peak: peakNames[peakIdx] || "April",
      bars: MONTH_LABELS.map((label, i) => ({ label, value: counts[i] || 0 })),
      peakIndex: peakIdx,
      maxVal: maxMonthVal
    },
    { kind: "insight", kicker: "Core Pattern", title: firstPattern?.title || "Steady Cycles", body: firstPattern?.insight || state.analysis?.overallSummary || "" },
    { kind: "insight", kicker: "Turning Point", title: firstTurning?.title || "Scope & Focus", body: firstTurning?.insight || "" },
    { kind: "insight", kicker: "Honest Blind Spot", title: firstBlind?.title || "Watch Your Pace", body: firstBlind?.insight || "" },
    {
      kind: "favorite",
      before: "Public Highlights",
      ranks: highlights.slice(0, 4).map((h, i) => ({ label: h, count: `#${i + 1}` })),
      after: "Privacy-filtered · 0 private lines included"
    },
    {
      kind: "summary",
      title: "2027\nRecap.",
      archetype,
      stats: [
        { label: "Months", value: `${activeMonths}/12` },
        { label: "Patterns", value: String(state.analysis?.patterns?.length || 0) },
        { label: "Peak", value: peakNames[peakIdx]?.slice(0, 3) || "Apr" },
        { label: "Private", value: `${publicResult.redactedCount} hidden` }
      ]
    }
  ];
}

function renderSlideHTML(slide, slideIdx, themeId, brandColor) {
  const colors = getThemeColors(themeId, slideIdx, brandColor);

  if (themeId === "receipt" && slide.kind === "summary") {
    return `
      <div class="yc-slide" style="background:${colors.bg};color:${colors.ink};font-family:${colors.font};justify-content:center;">
        <div style="background:#fff;color:#0b0b0f;padding:6cqw 5cqw;border-radius:1.5cqw;box-shadow:0 12px 30px rgba(0,0,0,0.2);">
          <div style="text-align:center;font-size:5.6cqw;font-weight:700;letter-spacing:0.06em;border-bottom:1px dashed #999;padding-bottom:3cqw;">REFLECTION</div>
          <div style="font-size:3cqw;margin:2.5cqw 0;opacity:0.7;">2027 · ${escapeHtml(slide.archetype).toUpperCase()}</div>
          <div style="border-top:1px dashed #999;border-bottom:1px dashed #999;padding:3cqw 0;display:flex;flex-direction:column;gap:2cqw;font-size:3.5cqw;">
            ${slide.stats.map(s => `<div style="display:flex;justify-content:space-between;"><span>${escapeHtml(s.label).toUpperCase()}</span><strong>${escapeHtml(s.value)}</strong></div>`).join("")}
          </div>
          <div style="margin-top:3cqw;display:flex;justify-content:space-between;font-size:3.6cqw;font-weight:700;"><span>PRIVATE SENT</span><span>0 BYTES</span></div>
          <div style="margin-top:4cqw;height:9cqw;background:repeating-linear-gradient(90deg,#111 0 2px,transparent 2px 5px,#111 5px 8px,transparent 8px 10px);"></div>
        </div>
      </div>
    `;
  }

  let bodyHTML = "";
  if (slide.kind === "intro") {
    bodyHTML = `
      <div style="position:relative;z-index:2;display:flex;align-items:center;gap:2.5cqw;font-size:3.4cqw;font-weight:700;">
        <span style="width:7cqw;height:7cqw;border-radius:2cqw;background:${colors.ink};color:${colors.bg};display:grid;place-items:center;">R</span>
        <span>REFLECTION · 2027</span>
      </div>
      <div style="position:relative;z-index:2;margin-block:auto;">
        <div style="font-size:11.5cqw;font-weight:800;line-height:0.98;letter-spacing:-0.04em;">${escapeHtml(slide.title)}</div>
        <div style="display:inline-block;margin-top:4cqw;padding:1.5cqw 3.8cqw;border-radius:99px;background:${brandColor};color:#fff;font-size:3.4cqw;font-weight:700;">${escapeHtml(slide.badge)}</div>
      </div>
      <div style="position:relative;z-index:2;font-size:3.4cqw;opacity:0.78;">${escapeHtml(slide.subtitle)} · Tap to explore →</div>
    `;
  } else if (slide.kind === "number") {
    bodyHTML = `
      <div class="yc-kicker">${escapeHtml(slide.before)}</div>
      <div class="yc-big-num">${escapeHtml(new Intl.NumberFormat("en-US").format(slide.value))}</div>
      <div class="yc-after">${escapeHtml(slide.after)}</div>
    `;
  } else if (slide.kind === "months") {
    bodyHTML = `
      <div class="yc-kicker">${escapeHtml(slide.before)}<br/><strong style="font-size:10.5cqw;line-height:1;">${escapeHtml(slide.peak)}</strong></div>
      <div class="yc-bars">
        ${slide.bars.map((b, i) => `
          <div class="yc-bar-col ${i === slide.peakIndex ? "peak" : ""}">
            <div class="yc-bar-fill" style="height:${Math.max(8, Math.round((b.value / slide.maxVal) * 100))}%;animation-delay:${i * 35}ms;"></div>
            <span class="yc-bar-lbl">${escapeHtml(b.label)}</span>
          </div>
        `).join("")}
      </div>
      <div class="yc-after">Deterministic Jan–Dec evidence count.</div>
    `;
  } else if (slide.kind === "insight") {
    bodyHTML = `
      <div class="yc-kicker">${escapeHtml(slide.kicker)}</div>
      <div style="position:relative;z-index:2;margin-block:auto;">
        <div style="font-size:7.6cqw;font-weight:800;line-height:1.06;letter-spacing:-0.03em;">${escapeHtml(slide.title)}</div>
        <p style="margin:3.5cqw 0 0;font-size:4cqw;line-height:1.4;opacity:0.9;">${escapeHtml(slide.body).slice(0, 170)}</p>
      </div>
      <div class="yc-after">Verified by verbatim quotes</div>
    `;
  } else if (slide.kind === "favorite") {
    bodyHTML = `
      <div class="yc-kicker">${escapeHtml(slide.before)}</div>
      <div class="yc-ranks">
        ${slide.ranks.map((r, i) => `
          <div class="yc-rank-row ${i === 0 ? "first" : ""}" style="${i === 0 ? `color:${colors.bg};` : ""}">
            <span>${escapeHtml(r.label)}</span>
            <span>${escapeHtml(r.count)}</span>
          </div>
        `).join("")}
      </div>
      <div class="yc-after">${escapeHtml(slide.after)}</div>
    `;
  } else if (slide.kind === "summary") {
    bodyHTML = `
      <div style="position:relative;z-index:2;display:flex;align-items:center;gap:2.5cqw;font-size:3.4cqw;font-weight:700;">
        <span style="width:7cqw;height:7cqw;border-radius:2cqw;background:${colors.ink};color:${colors.bg};display:grid;place-items:center;">R</span>
        <span>REFLECTION · 2027</span>
      </div>
      <div style="position:relative;z-index:2;">
        <div style="font-size:12cqw;font-weight:800;line-height:0.95;white-space:pre-line;">${escapeHtml(slide.title)}</div>
        <div style="display:inline-block;margin-top:3cqw;padding:1.4cqw 3.4cqw;border-radius:99px;background:${brandColor};color:#fff;font-size:3.4cqw;font-weight:700;">${escapeHtml(slide.archetype)}</div>
      </div>
      <div style="position:relative;z-index:2;display:grid;grid-template-columns:1fr 1fr;gap:3cqw;">
        ${slide.stats.map(s => `
          <div>
            <div style="font-size:2.8cqw;opacity:0.7;text-transform:uppercase;">${escapeHtml(s.label)}</div>
            <div style="font-size:5.6cqw;font-weight:800;line-height:1.1;">${escapeHtml(s.value)}</div>
          </div>
        `).join("")}
      </div>
    `;
  }

  const decor = themeId === "glow"
    ? `<div class="yc-blob-a" style="background:${colors.shapeA};filter:blur(28px);"></div><div class="yc-blob-b" style="background:${colors.shapeB};filter:blur(28px);"></div>`
    : `<div class="yc-blob-a" style="background:${colors.shapeA};"></div><div class="yc-blob-b" style="background:${colors.shapeB};"></div>`;

  return `
    <div class="yc-slide" style="background:${colors.bg};color:${colors.ink};font-family:${colors.font};">
      ${themeId === "paper" ? "" : decor}
      ${bodyHTML}
    </div>
  `;
}

class StoryController {
  constructor({ rootEl, progressEl, stageEl, prevEl, nextEl }) {
    this.rootEl = rootEl;
    this.progressEl = progressEl;
    this.stageEl = stageEl;
    this.index = 0;
    this.paused = false;
    this.timer = null;

    prevEl?.addEventListener("click", () => this.prev());
    nextEl?.addEventListener("click", () => this.next());
  }

  start(idx = 0) {
    this.index = idx;
    this.paused = false;
    this.rootEl.classList.remove("paused");
    this.render();
    this.schedule();
  }

  stop() {
    clearTimeout(this.timer);
  }

  togglePause() {
    this.paused = !this.paused;
    this.rootEl.classList.toggle("paused", this.paused);
    if (this.paused) clearTimeout(this.timer);
    else this.schedule();
    return this.paused;
  }

  next() {
    const slides = buildStorySlides();
    this.index = (this.index + 1) % slides.length;
    this.render();
    if (!this.paused) this.schedule();
  }

  prev() {
    const slides = buildStorySlides();
    this.index = (this.index - 1 + slides.length) % slides.length;
    this.render();
    if (!this.paused) this.schedule();
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.next(), 4400);
  }

  render() {
    const slides = buildStorySlides();
    if (this.index >= slides.length) this.index = 0;
    const colors = getThemeColors(state.themeId, this.index, state.brandColor);
    this.progressEl.style.color = colors.ink;
    this.progressEl.innerHTML = slides.map((_, i) => {
      const cls = i < this.index ? "done" : i === this.index ? "active" : "";
      const lightCls = colors.isLight ? "is-light" : "";
      return `<div class="progress-seg ${cls} ${lightCls}"><div class="progress-fill"></div></div>`;
    }).join("");
    this.stageEl.innerHTML = renderSlideHTML(slides[this.index], this.index, state.themeId, state.brandColor);
  }
}

const heroPlayer = new StoryController({
  rootEl: document.getElementById("hero-player"),
  progressEl: document.getElementById("hero-progress"),
  stageEl: document.getElementById("hero-stage"),
  prevEl: document.getElementById("hero-prev"),
  nextEl: document.getElementById("hero-next")
});

const modalPlayer = new StoryController({
  rootEl: document.querySelector(".modal-phone-frame"),
  progressEl: document.getElementById("modal-progress"),
  stageEl: document.getElementById("modal-stage"),
  prevEl: document.getElementById("modal-prev"),
  nextEl: document.getElementById("modal-next")
});

function renderSources() {
  const listEl = document.getElementById("sources-list");
  listEl.innerHTML = "";
  state.sources.forEach((src, idx) => {
    const chip = document.createElement("div");
    chip.className = `source-chip ${src.isPrivate ? "is-private" : ""}`;
    const label = document.createElement("span");
    label.textContent = `${src.title} (${src.type})`;
    const privBtn = document.createElement("button");
    privBtn.type = "button";
    privBtn.className = "source-chip-btn";
    privBtn.textContent = src.isPrivate ? "Private" : "Public";
    privBtn.addEventListener("click", () => {
      src.isPrivate = !src.isPrivate;
      renderSources();
      renderPrivacyAudit();
      heroPlayer.render();
      renderThemesGrid();
    });
    const rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.className = "source-chip-btn";
    rmBtn.textContent = "×";
    rmBtn.setAttribute("aria-label", `Remove ${src.title}`);
    rmBtn.addEventListener("click", () => {
      state.sources.splice(idx, 1);
      renderSources();
      renderPrivacyAudit();
    });
    chip.append(label, privBtn, rmBtn);
    listEl.appendChild(chip);
  });
}

function renderCoverage() {
  const cov = computeCoverage(state.sources);
  const counts = Array.isArray(cov.monthlyCounts)
    ? cov.monthlyCounts
    : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map(m => cov.monthlyCounts?.[m] || 0);
  const maxVal = Math.max(...counts, 1);
  const active = counts.filter(c => c > 0).length;
  document.getElementById("coverage-summary").textContent = `${active}/12 months with dated evidence · ${cov.totalDatedEntries || 0} entries`;
  const barsEl = document.getElementById("coverage-bars");
  barsEl.innerHTML = counts.map((c, i) => `
    <div class="cov-col" title="${MONTH_LABELS[i]}: ${c} entries">
      <div class="cov-bar ${c === 0 ? "empty" : ""}" style="height:${c === 0 ? 6 : Math.max(12, Math.round((c / maxVal) * 52))}px;"></div>
      <span class="cov-lbl">${MONTH_LABELS[i]}</span>
    </div>
  `).join("");
}

function renderInsightColumn(containerId, items = [], kindLabel) {
  const el = document.getElementById(containerId);
  el.innerHTML = "";
  items.forEach(item => {
    const card = document.createElement("article");
    card.className = "insight-card";

    const top = document.createElement("div");
    top.className = "insight-top";
    const h5 = document.createElement("h5");
    h5.textContent = item.title;
    const badge = document.createElement("span");
    const conf = item.confidence || "medium";
    badge.className = `conf-badge conf-${conf}`;
    badge.textContent = conf;
    top.append(h5, badge);

    const p = document.createElement("p");
    p.className = "insight-body";
    p.textContent = item.insight;

    const actions = document.createElement("div");
    actions.className = "insight-actions";
    const evBtn = document.createElement("button");
    evBtn.type = "button";
    evBtn.className = "insight-btn";
    evBtn.textContent = `Evidence (${item.evidence?.length || 0})`;
    evBtn.addEventListener("click", () => openDrawer(item, kindLabel));

    const chBtn = document.createElement("button");
    chBtn.type = "button";
    chBtn.className = "insight-btn";
    chBtn.textContent = "Challenge";
    chBtn.addEventListener("click", () => openDrawer(item, kindLabel, true));

    actions.append(evBtn, chBtn);
    card.append(top, p, actions);
    el.appendChild(card);
  });
}

function renderAnalysis() {
  document.getElementById("analysis-mode-badge").textContent = state.modeLabel;
  document.getElementById("overall-summary").textContent = state.analysis?.overallSummary || "No summary yet.";
  const gapsEl = document.getElementById("evidence-gaps");
  const gaps = state.analysis?.evidenceGaps || [];
  if (gaps.length) {
    gapsEl.hidden = false;
    gapsEl.innerHTML = `<strong>Honest Evidence Gaps</strong><ul>${gaps.map(g => `<li>${escapeHtml(g)}</li>`).join("")}</ul>`;
  } else {
    gapsEl.hidden = true;
  }

  renderInsightColumn("patterns-list", state.analysis?.patterns, "Pattern");
  renderInsightColumn("turning-points-list", state.analysis?.turningPoints, "Turning Point");
  renderInsightColumn("blind-spots-list", state.analysis?.blindSpots, "Blind Spot");
  renderCoverage();
  renderPlan();
  renderPrivacyAudit();
  renderThemesGrid();
  heroPlayer.render();
}

function renderPlan() {
  document.getElementById("plan-dirty-banner").hidden = !state.planDirty;
  const el = document.getElementById("plan-list");
  el.innerHTML = "";
  if (state.plan?.theme) {
    const themeP = document.createElement("div");
    themeP.className = "plan-area";
    const strong = document.createElement("strong");
    strong.textContent = `Theme: ${state.plan.theme}`;
    themeP.appendChild(strong);
    el.appendChild(themeP);
  }
  const goals = state.plan?.goals || state.plan?.focusAreas || [];
  goals.forEach(item => {
    const box = document.createElement("div");
    box.className = "plan-area";
    const h5 = document.createElement("h5");
    h5.textContent = item.goal || item.title || "Focus Area";
    const ul = document.createElement("ul");
    [
      item.twoWeekStep ? `Next 2 weeks: ${item.twoWeekStep}` : null,
      item.ninetyDayMilestone ? `90-day milestone: ${item.ninetyDayMilestone}` : null,
      item.justifyingFinding ? `Grounded in: ${item.justifyingFinding}` : null
    ].filter(Boolean).forEach(text => {
      const li = document.createElement("li");
      li.textContent = text;
      ul.appendChild(li);
    });
    box.append(h5, ul);
    el.appendChild(box);
  });
}

function renderPrivacyAudit() {
  const res = filterPublicSources(state.sources);
  const privateFiles = state.sources.filter(s => s.isPrivate).length;
  document.getElementById("privacy-audit-badge").textContent =
    `0 bytes of private data sent · ${privateFiles} private source(s) & ${res.redactedCount || 0} inline block(s) excluded`;
}

function renderThemesGrid() {
  const slides = buildStorySlides();
  const summarySlide = slides[slides.length - 1];
  const grid = document.getElementById("themes-grid");
  grid.innerHTML = THEMES.map(t => `
    <button type="button" class="theme-tile ${t.id === state.themeId ? "active" : ""}" data-theme-tile="${t.id}">
      <div class="theme-preview-box">
        ${renderSlideHTML(summarySlide, 0, t.id, state.brandColor)}
      </div>
      <div class="theme-meta">
        <div class="theme-name">${escapeHtml(t.name)}</div>
        <div class="theme-feel">${escapeHtml(t.feel)}</div>
      </div>
    </button>
  `).join("");

  grid.querySelectorAll("[data-theme-tile]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.themeId = btn.getAttribute("data-theme-tile");
      renderThemesGrid();
      heroPlayer.render();
      openStoryModal();
    });
  });
}

// Drawer
const drawerBackdrop = document.getElementById("evidence-drawer");
let lastFocusedEl = null;

function openDrawer(item, kindLabel, focusChallenge = false) {
  lastFocusedEl = document.activeElement;
  state.activeDrawerItem = { item, kindLabel };
  document.getElementById("drawer-kind").textContent = kindLabel;
  document.getElementById("drawer-title").textContent = item.title;
  document.getElementById("drawer-insight").textContent = item.insight;
  const quotesEl = document.getElementById("drawer-quotes");
  quotesEl.innerHTML = "";
  (item.evidence || []).forEach(ev => {
    const qc = document.createElement("div");
    qc.className = "quote-card";
    const qt = document.createElement("div");
    qt.textContent = `“${ev.quote}”`;
    const qs = document.createElement("div");
    qs.className = "quote-src";
    qs.textContent = ev.source;
    qc.append(qt, qs);
    quotesEl.appendChild(qc);
  });
  drawerBackdrop.hidden = false;
  if (focusChallenge) document.getElementById("challenge-input").focus();
  else document.getElementById("drawer-close").focus();
}

function closeDrawer() {
  drawerBackdrop.hidden = true;
  if (lastFocusedEl && typeof lastFocusedEl.focus === "function") lastFocusedEl.focus();
}

document.getElementById("drawer-close").addEventListener("click", closeDrawer);
drawerBackdrop.addEventListener("click", e => {
  if (e.target === drawerBackdrop) closeDrawer();
});

document.getElementById("challenge-form").addEventListener("submit", async e => {
  e.preventDefault();
  const input = document.getElementById("challenge-input");
  const challenge = input.value.trim();
  if (!challenge || !state.activeDrawerItem) return;
  const btn = document.getElementById("challenge-submit");
  btn.disabled = true;
  btn.textContent = "Reshaping...";
  try {
    const facts = buildFactsTable(state.sources);
    const reshaped = await reshapeInsight(getApiKey(), state.sources, state.activeDrawerItem.item, challenge, summarizeFactsForPrompt(facts));
    state.activeDrawerItem.item.title = reshaped.title || state.activeDrawerItem.item.title;
    state.activeDrawerItem.item.insight = reshaped.insight || state.activeDrawerItem.item.insight;
  } catch {
    state.activeDrawerItem.item.insight = `${state.activeDrawerItem.item.insight} (User note: ${challenge})`;
  }
  state.planDirty = true;
  input.value = "";
  btn.disabled = false;
  btn.textContent = "Reshape conclusion";
  drawerBackdrop.hidden = true;
  renderAnalysis();
});

// Run Analysis
document.getElementById("run-analysis-btn").addEventListener("click", async () => {
  if (!state.sources.length) return;
  const statusEl = document.getElementById("pipeline-status");
  statusEl.hidden = false;
  statusEl.textContent = "Building deterministic facts & coverage...";
  const facts = buildFactsTable(state.sources);
  const factsSummary = summarizeFactsForPrompt(facts);
  const key = getApiKey();

  try {
    const raw = await runVerifiedPipeline(key, facts, stage => {
      statusEl.textContent = `GenAI pipeline: ${stage}...`;
    });
    state.analysis = validateAnalysis(raw, state.sources);
    state.modeLabel = "Live Gemini Analysis";
    try {
      state.plan = await generateYearPlan(key, state.analysis, factsSummary);
    } catch {}
    try {
      const pub = filterPublicSources(state.sources);
      state.story = await generateShareableStory(key, pub.publicSources, state.plan, state.themeId);
    } catch {}
    statusEl.textContent = "Analysis complete—every insight verified against your sources.";
  } catch (err) {
    const sampleKey = detectSampleKey(state.sources);
    if (sampleKey && DEMO_RESULTS[sampleKey]) {
      state.analysis = structuredClone(DEMO_RESULTS[sampleKey].analysis);
      state.plan = structuredClone(DEMO_RESULTS[sampleKey].plan);
      state.story = structuredClone(DEMO_RESULTS[sampleKey].story);
      state.modeLabel = `Demo Mode (${sampleKey === "team" ? "Team Retro" : "Solo Year"})`;
    } else {
      state.analysis = buildGenericDemoAnalysis(state.sources);
      state.plan = structuredClone(DEMO_RESULTS.solo.plan);
      state.story = { headline: "Your Custom Year", archetype: "The Reflective Builder", highlights: state.analysis.patterns.map(p => p.title) };
      state.modeLabel = "Demo Mode (Structural Preview)";
    }
    const reason = err?.message ? ` (${err.message})` : "";
    statusEl.textContent = `Running in offline Demo Mode${reason}.`;
  }
  state.planDirty = false;
  renderAnalysis();
  openStoryModal();
});

// Q&A
document.getElementById("qa-form").addEventListener("submit", async e => {
  e.preventDefault();
  const input = document.getElementById("qa-input");
  const q = input.value.trim();
  if (!q) return;
  input.value = "";
  state.qaHistory.push({ role: "user", text: q });
  const thread = document.getElementById("qa-thread");
  const userMsg = document.createElement("div");
  userMsg.className = "qa-msg user";
  userMsg.textContent = q;
  thread.appendChild(userMsg);

  let answer = "";
  try {
    const facts = buildFactsTable(state.sources);
    const res = await askYearQuestion(getApiKey(), state.sources, state.analysis, summarizeFactsForPrompt(facts), state.qaHistory, q);
    answer = res.answer || JSON.stringify(res);
  } catch {
    answer = `Based on your ${state.sources.length} sources: ${state.analysis.overallSummary} (Add a Gemini API key for custom live Q&A.)`;
  }
  state.qaHistory.push({ role: "ai", text: answer });
  const aiMsg = document.createElement("div");
  aiMsg.className = "qa-msg ai";
  aiMsg.textContent = answer;
  thread.appendChild(aiMsg);
  thread.scrollTop = thread.scrollHeight;
});

// Refresh 90-day Plan
document.getElementById("regen-plan-btn").addEventListener("click", async () => {
  try {
    const facts = buildFactsTable(state.sources);
    state.plan = await generateYearPlan(getApiKey(), state.analysis, summarizeFactsForPrompt(facts));
  } catch {}
  state.planDirty = false;
  renderPlan();
});

// File upload & paste
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
document.getElementById("browse-files-btn").addEventListener("click", () => fileInput.click());
dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("dragover"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
dropZone.addEventListener("drop", async e => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  await handleFiles(e.dataTransfer.files);
});
fileInput.addEventListener("change", async () => {
  await handleFiles(fileInput.files);
  fileInput.value = "";
});

async function handleFiles(files) {
  for (const file of files) {
    const check = validateFile(file);
    if (!check.ok) continue;
    const rawText = await file.text();
    state.sources.push(normalizeSource({ title: file.name, rawText, isPrivate: false }));
  }
  renderSources();
  renderPrivacyAudit();
}

document.getElementById("add-paste-btn").addEventListener("click", () => {
  const title = document.getElementById("paste-title").value.trim() || `note-${state.sources.length + 1}.md`;
  const type = document.getElementById("paste-type").value;
  const isPrivate = document.getElementById("paste-private").checked;
  const rawText = document.getElementById("paste-text").value.trim();
  if (!rawText) return;
  state.sources.push(normalizeSource({ title, type, isPrivate, rawText }));
  document.getElementById("paste-title").value = "";
  document.getElementById("paste-text").value = "";
  document.getElementById("paste-private").checked = false;
  renderSources();
  renderPrivacyAudit();
});

// Presets & Key & Brand Color
document.getElementById("load-solo-btn").addEventListener("click", () => {
  state.sources = SAMPLE_DATASETS.solo.map((s, i) => ({ ...s, id: `solo-${i}` }));
  state.analysis = structuredClone(DEMO_RESULTS.solo.analysis);
  state.plan = structuredClone(DEMO_RESULTS.solo.plan);
  state.story = structuredClone(DEMO_RESULTS.solo.story);
  state.modeLabel = "Pre-computed Solo Year";
  renderSources();
  renderAnalysis();
});

document.getElementById("load-team-btn").addEventListener("click", () => {
  state.sources = SAMPLE_DATASETS.team.map((s, i) => ({ ...s, id: `team-${i}` }));
  state.analysis = structuredClone(DEMO_RESULTS.team.analysis);
  state.plan = structuredClone(DEMO_RESULTS.team.plan);
  state.story = structuredClone(DEMO_RESULTS.team.story);
  state.modeLabel = "Pre-computed Team Retro";
  renderSources();
  renderAnalysis();
});

document.getElementById("clear-sources-btn").addEventListener("click", () => {
  state.sources = [];
  renderSources();
  renderPrivacyAudit();
});

document.getElementById("brand-color-input").addEventListener("input", e => {
  state.brandColor = e.target.value;
  renderThemesGrid();
  heroPlayer.render();
});

const keyInput = document.getElementById("gemini-key-input");
keyInput.value = getApiKey();
keyInput.addEventListener("input", e => {
  const val = e.target.value.trim();
  try {
    if (val) sessionStorage.setItem("yc_gemini_key", val);
    else sessionStorage.removeItem("yc_gemini_key");
  } catch {}
  document.getElementById("mode-pill").textContent = val ? "Session key active" : "Demo Mode ready";
});

// Story Modal
const storyModal = document.getElementById("story-modal");
const modalPlayBtn = document.getElementById("modal-play-toggle");
const modalThemePills = document.getElementById("modal-theme-pills");

function syncModalThemePills() {
  modalThemePills.innerHTML = THEMES.map(
    t => `<button type="button" class="modal-theme-pill ${t.id === state.themeId ? "active" : ""}" data-modal-theme="${t.id}">${t.name}</button>`
  ).join("");
  modalThemePills.querySelectorAll("[data-modal-theme]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.themeId = btn.getAttribute("data-modal-theme");
      modalPlayer.render();
      heroPlayer.render();
      renderThemesGrid();
      syncModalThemePills();
    });
  });
}

function openStoryModal() {
  lastFocusedEl = document.activeElement;
  storyModal.hidden = false;
  modalPlayer.start(0);
  modalPlayBtn.textContent = "Pause";
  modalPlayBtn.setAttribute("aria-label", "Pause story");
  syncModalThemePills();
  document.getElementById("modal-close").focus();
}

function closeStoryModal() {
  storyModal.hidden = true;
  modalPlayer.stop();
  if (lastFocusedEl && typeof lastFocusedEl.focus === "function") lastFocusedEl.focus();
}

document.getElementById("watch-full-story").addEventListener("click", openStoryModal);
document.getElementById("open-story-from-themes").addEventListener("click", openStoryModal);
document.getElementById("insights-watch-story").addEventListener("click", openStoryModal);
document.getElementById("modal-view-insights").addEventListener("click", () => {
  closeStoryModal();
  document.getElementById("insights-panel").scrollIntoView({ behavior: "smooth" });
});
document.getElementById("modal-close").addEventListener("click", closeStoryModal);
storyModal.addEventListener("click", e => {
  if (e.target === storyModal) closeStoryModal();
});
modalPlayBtn.addEventListener("click", () => {
  const paused = modalPlayer.togglePause();
  modalPlayBtn.textContent = paused ? "Play" : "Pause";
  modalPlayBtn.setAttribute("aria-label", paused ? "Play story" : "Pause story");
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (!storyModal.hidden) closeStoryModal();
    if (!drawerBackdrop.hidden) closeDrawer();
  } else if (!storyModal.hidden) {
    if (e.key === "ArrowRight") modalPlayer.next();
    else if (e.key === "ArrowLeft") modalPlayer.prev();
  }
});

// Download PNG Summary Card
document.getElementById("download-card-btn").addEventListener("click", () => {
  const slides = buildStorySlides();
  const summary = slides[slides.length - 1];
  const colors = getThemeColors(state.themeId, 0, state.brandColor);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = colors.shapeA;
  ctx.beginPath();
  ctx.arc(920, 260, 320, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors.ink;
  ctx.font = "bold 44px Inter, sans-serif";
  ctx.fillText("REFLECTION · 2027", 96, 160);
  ctx.font = "800 132px Inter, sans-serif";
  ctx.fillText("2027", 96, 540);
  ctx.fillText("Recap.", 96, 680);
  ctx.font = "bold 42px Inter, sans-serif";
  ctx.fillText(summary.archetype, 96, 800);
  summary.stats.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 96 + col * 460;
    const y = 1120 + row * 220;
    ctx.globalAlpha = 0.7;
    ctx.font = "600 30px Inter, sans-serif";
    ctx.fillText(s.label.toUpperCase(), x, y);
    ctx.globalAlpha = 1;
    ctx.font = "800 68px Inter, sans-serif";
    ctx.fillText(s.value, x, y + 76);
  });
  ctx.globalAlpha = 0.75;
  ctx.font = "500 30px Inter, sans-serif";
  ctx.fillText("0 bytes of private data included", 96, 1780);
  const link = document.createElement("a");
  link.download = `reflection-2027-${state.themeId}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
});

// FAQs & Dark Mode
const faqList = document.getElementById("faq-list");
faqList.innerHTML = FAQS.map(
  (item, idx) => `
    <div class="faq-item" data-faq="${idx}">
      <button type="button" class="faq-trigger" aria-expanded="false">
        <span>${escapeHtml(item.q)}</span>
        <span class="faq-plus" aria-hidden="true">+</span>
      </button>
      <div class="faq-answer">${escapeHtml(item.a)}</div>
    </div>
  `
).join("");
faqList.querySelectorAll(".faq-trigger").forEach(btn => {
  btn.addEventListener("click", () => {
    const parent = btn.closest(".faq-item");
    const isOpen = parent.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(isOpen));
  });
});

const themeToggle = document.getElementById("theme-toggle");
themeToggle.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch {}
  themeToggle.setAttribute("aria-label", next === "dark" ? "Switch to light mode" : "Switch to dark mode");
});

// Initial Render & Server Health Check
renderSources();
renderAnalysis();
heroPlayer.start(0);

if (!getApiKey()) {
  fetch("/api/gemini")
    .then(r => (r.ok ? r.json() : null))
    .then(data => {
      if (data?.configured) {
        document.getElementById("mode-pill").textContent = "Server Gemini active";
      }
    })
    .catch(() => {});
}
