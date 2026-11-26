import { useState, useEffect, useRef } from "react";

const DAILY_GOAL = 100;
const NUM_WEEKS = 4;
const DAYS_PER_WEEK = 7;
const VIDEO = "https://www.youtube.com/watch?v=IODxDxX7oi4";
const ABS_GOAL = 100;
const ABS_VIDEO = "https://www.youtube.com/results?search_query=how+to+do+crunches+proper+form";
const EXTRA_REPS = 5;
const EXTRAS = [
  { id: "curl", name: "Biceps Curl", muscles: "Biceps", video: "https://www.youtube.com/results?search_query=biceps+curl+form" },
  { id: "pushdown", name: "Triceps Pushdown", muscles: "Triceps", video: "https://www.youtube.com/results?search_query=triceps+pushdown+form" },
];
const FIRST_CYCLE_START = "2026-07-27"; // original programme start (for migrating old data)

// ── Date helpers ─────────────────────────────────────────────────────────────
function toISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function parseISO(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return d;
}
function fmtShort(d) {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
function weekdayLabel(d) {
  return d.toLocaleDateString("en-GB", { weekday: "short" });
}
function daysBetween(isoStart, date) {
  const a = parseISO(isoStart);
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((b - a) / 86400000);
}

// Cycles created before abs existed only need abs from the day this version first opens
function normalizeCycles(arr) {
  const today = toISO(new Date());
  return arr.map((c) => {
    if (c.absFrom) return c;
    const end = toISO(addDays(c.start, NUM_WEEKS * DAYS_PER_WEEK - 1));
    return { ...c, absFrom: end < today ? "9999-12-31" : today };
  });
}

function RepGrid({ title, titleColor, done, goal, color, rgb, video, onToggle }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
        <span style={{ fontSize: 10, letterSpacing: 2, color: titleColor, textTransform: "uppercase" }}>{title}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <a href={video} target="_blank" rel="noopener noreferrer" style={{
            fontSize: 10, background: "rgba(255,60,60,0.15)", color: "#ff6b6b",
            border: "1px solid rgba(255,60,60,0.3)", borderRadius: 4, padding: "2px 7px",
            textDecoration: "none", fontWeight: 600,
          }}>▶ FORM</a>
          <span style={{ fontSize: 11, fontWeight: 700, color: done >= goal ? color : "#a09880" }}>{done}/{goal}</span>
        </div>
      </div>
      <div style={{
        background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 12, padding: "14px", display: "flex", flexWrap: "wrap", gap: 6,
      }}>
        {Array.from({ length: goal }).map((_, i) => {
          const filled = i < done;
          return (
            <button key={i} onClick={() => onToggle(i)} style={{
              width: 28, height: 28, borderRadius: "50%",
              border: filled ? "none" : `2px solid rgba(${rgb},0.4)`,
              background: filled ? color : "transparent",
              cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 10, color: filled ? "#0d1520" : `rgba(${rgb},0.6)`,
              fontWeight: 800, transition: "all 0.12s", flexShrink: 0, padding: 0,
              boxShadow: filled ? `0 0 6px rgba(${rgb},0.35)` : "none",
            }}>
              {filled ? "✓" : <span style={{ fontSize: 9, opacity: 0.6 }}>{i + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function PushUpTracker() {
  // cycles: [{ start: "YYYY-MM-DD", reps: {"w-d": n}, skipDays: {"skip-w-d": bool} }]
  const [cycles, setCyclesRaw] = useState([]);
  const [selectedCycle, setSelectedCycle] = useState(0);
  const [selectedWeek, setSelectedWeek] = useState(0);
  const [selectedDay, setSelectedDay] = useState(0);
  const [tab, setTab] = useState("tracker"); // tracker | history
  const [loaded, setLoaded] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [showLoad, setShowLoad] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [exportText, setExportText] = useState("");
  const [toast, setToast] = useState("");
  const saveTimer = useRef(null);

  // Rest timer
  const [restDuration, setRestDuration] = useState(60);
  const [restLeft, setRestLeft] = useState(0);
  const [restRunning, setRestRunning] = useState(false);
  const restInterval = useRef(null);

  useEffect(() => {
    if (restRunning && restLeft > 0) {
      restInterval.current = setInterval(() => {
        setRestLeft((s) => {
          if (s <= 1) { setRestRunning(false); return 0; }
          return s - 1;
        });
      }, 1000);
    }
    return () => clearInterval(restInterval.current);
  }, [restRunning, restLeft > 0]);

  function startRest() { setRestLeft(restDuration); setRestRunning(true); }
  function pauseRest() { setRestRunning(false); }
  function resumeRest() { if (restLeft > 0) setRestRunning(true); }
  function resetRest() { setRestRunning(false); setRestLeft(0); }
  function adjustDuration(delta) { setRestDuration((d) => Math.max(10, Math.min(300, d + delta))); }
  function fmt(s) { return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`; }

  // ── Jump to today's day within a cycle ──
  function jumpToToday(cycle) {
    const diff = daysBetween(cycle.start, new Date());
    if (diff >= 0 && diff < NUM_WEEKS * DAYS_PER_WEEK) {
      setSelectedWeek(Math.floor(diff / DAYS_PER_WEEK));
      setSelectedDay(diff % DAYS_PER_WEEK);
    } else {
      setSelectedWeek(0); setSelectedDay(0);
    }
  }

  // ── Load from storage on mount (with migration from old single-cycle keys) ──
  useEffect(() => {
    async function load() {
      let loadedCycles = null;
      try {
        const r = await window.storage.get("pushup100_cycles");
        if (r) loadedCycles = JSON.parse(r.value);
      } catch (_) {}

      if (!loadedCycles || !Array.isArray(loadedCycles) || loadedCycles.length === 0) {
        // Migrate old data if present
        let oldReps = {}, oldSkips = {};
        try { const r = await window.storage.get("pushup50_reps");  if (r) oldReps  = JSON.parse(r.value); } catch (_) {}
        try { const s = await window.storage.get("pushup50_skips"); if (s) oldSkips = JSON.parse(s.value); } catch (_) {}
        loadedCycles = [{ start: FIRST_CYCLE_START, reps: oldReps, skipDays: oldSkips }];
        window.storage.set("pushup100_cycles", JSON.stringify(loadedCycles)).catch(() => {});
      }

      const normalized = normalizeCycles(loadedCycles);
      if (normalized.some((c, i) => c !== loadedCycles[i])) {
        window.storage.set("pushup100_cycles", JSON.stringify(normalized)).catch(() => {});
      }
      loadedCycles = normalized;
      setCyclesRaw(loadedCycles);
      const last = loadedCycles.length - 1;
      setSelectedCycle(last);
      jumpToToday(loadedCycles[last]);
      setLoaded(true);
    }
    load();
  }, []);

  function setCycles(updater, immediate = false) {
    setCyclesRaw((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      clearTimeout(saveTimer.current);
      if (immediate) {
        window.storage.set("pushup100_cycles", JSON.stringify(next)).catch(() => {});
      } else {
        saveTimer.current = setTimeout(() => {
          window.storage.set("pushup100_cycles", JSON.stringify(next)).catch(() => {});
        }, 400);
      }
      return next;
    });
  }

  function showToast(msg) { setToast(msg); setTimeout(() => setToast(""), 2200); }

  // ── Save / Load ──
  function handleSave() {
    setExportText(JSON.stringify({ v: 2, cycles }));
    setShowSave(true);
  }
  function handleCopy() {
    navigator.clipboard.writeText(exportText).then(() => {
      showToast("Copied! Paste it into Notes or WhatsApp.");
      setShowSave(false);
    }).catch(() => showToast("Select all text above and copy manually"));
  }
  function handleLoad() {
    try {
      const data = JSON.parse(pasteText.trim());
      let next;
      if (data.v === 2 && Array.isArray(data.cycles)) {
        next = normalizeCycles(data.cycles);
      } else if (data.v === 1) {
        // old single-cycle format
        next = normalizeCycles([{ start: FIRST_CYCLE_START, reps: data.reps || {}, skipDays: data.skipDays || {} }]);
      } else throw new Error();
      setCycles(next, true);
      setSelectedCycle(next.length - 1);
      jumpToToday(next[next.length - 1]);
      setPasteText(""); setShowLoad(false);
      showToast("Progress loaded! ✅");
    } catch (_) { showToast("Invalid data — paste the full copied text"); }
  }

  // ── Cycle helpers ──
  const cycle = cycles[selectedCycle];
  const isCurrentCycle = selectedCycle === cycles.length - 1;

  const dayKey = (w, d) => `${w}-${d}`;
  const skipKey = (w, d) => `skip-${w}-${d}`;
  const getReps = (c, w, d) => (c?.reps?.[dayKey(w, d)]) || 0;
  const isSkipped = (c, w, d) => !!(c?.skipDays?.[skipKey(w, d)]);
  const dayDate = (c, w, d) => addDays(c.start, w * DAYS_PER_WEEK + d);
  const getExtra = (c, w, d, id) => (c?.extras?.[`${w}-${d}-${id}`]) || 0;
  const getLog = (c, w, d, id, i) =>
    c?.logs?.[`${w}-${d}-${id}-${i}`] || (i === 0 ? c?.logs?.[`${w}-${d}-${id}`] : null) || { weight: "", note: "" };
  const getAbs = (c, w, d) => (c?.abs?.[dayKey(w, d)]) || 0;
  const dayHasAbs = (c, w, d) => toISO(dayDate(c, w, d)) >= (c?.absFrom || "9999-12-31");
  const dayGoal = (c, w, d) => DAILY_GOAL + (dayHasAbs(c, w, d) ? ABS_GOAL : 0);
  const dayIsComplete = (c, w, d) =>
    !isSkipped(c, w, d) && getReps(c, w, d) >= DAILY_GOAL && (!dayHasAbs(c, w, d) || getAbs(c, w, d) >= ABS_GOAL);

  function updateCycle(idx, mutator, immediate = false) {
    setCycles((prev) => prev.map((c, i) => (i === idx ? mutator(c) : c)), immediate);
  }

  function toggleSkip(w, d) {
    updateCycle(selectedCycle, (c) => ({
      ...c, skipDays: { ...c.skipDays, [skipKey(w, d)]: !c.skipDays?.[skipKey(w, d)] },
    }), true);
  }

  function handleRepToggle(repIdx) {
    const key = dayKey(selectedWeek, selectedDay);
    updateCycle(selectedCycle, (c) => {
      const currentDone = c.reps?.[key] || 0;
      const next = (repIdx + 1 === currentDone) ? repIdx : repIdx + 1;
      return { ...c, reps: { ...c.reps, [key]: next } };
    });
  }

  function handleAbsToggle(repIdx) {
    const key = dayKey(selectedWeek, selectedDay);
    updateCycle(selectedCycle, (c) => {
      const currentDone = c.abs?.[key] || 0;
      const next = (repIdx + 1 === currentDone) ? repIdx : repIdx + 1;
      return { ...c, abs: { ...(c.abs || {}), [key]: next } };
    });
  }

  function handleExtraToggle(id, repIdx) {
    const key = `${selectedWeek}-${selectedDay}-${id}`;
    updateCycle(selectedCycle, (c) => {
      const currentDone = c.extras?.[key] || 0;
      const next = (repIdx + 1 === currentDone) ? repIdx : repIdx + 1;
      return { ...c, extras: { ...(c.extras || {}), [key]: next } };
    });
  }

  function updateLog(id, i, field, val) {
    const base = `${selectedWeek}-${selectedDay}-${id}`;
    const key = `${base}-${i}`;
    updateCycle(selectedCycle, (c) => {
      const cur = c.logs?.[key] || (i === 0 ? c.logs?.[base] : null) || { weight: "", note: "" };
      return { ...c, logs: { ...(c.logs || {}), [key]: { ...cur, [field]: val } } };
    });
  }

  function cycleStats(c) {
    let totalReps = 0, totalAbs = 0, daysDone = 0, daysSkipped = 0, maxReps = 0;
    for (let w = 0; w < NUM_WEEKS; w++) {
      for (let d = 0; d < DAYS_PER_WEEK; d++) {
        maxReps += dayGoal(c, w, d);
        if (isSkipped(c, w, d)) { daysSkipped++; continue; }
        totalReps += Math.min(getReps(c, w, d), DAILY_GOAL);
        totalAbs += Math.min(getAbs(c, w, d), ABS_GOAL);
        if (dayIsComplete(c, w, d)) daysDone++;
      }
    }
    return { totalReps, totalAbs, daysDone, daysSkipped, maxReps };
  }

  function weekProgress(c, w) {
    let done = 0, total = 0;
    for (let d = 0; d < DAYS_PER_WEEK; d++) {
      if (isSkipped(c, w, d)) { done += 1; total += 1; }
      else {
        done += Math.min(getReps(c, w, d), DAILY_GOAL) + (dayHasAbs(c, w, d) ? Math.min(getAbs(c, w, d), ABS_GOAL) : 0);
        total += dayGoal(c, w, d);
      }
    }
    return { done, total };
  }

  function cycleEndDate(c) { return addDays(c.start, NUM_WEEKS * DAYS_PER_WEEK - 1); }
  function cycleIsOver(c) {
    const daysIn = daysBetween(c.start, new Date());
    if (daysIn >= NUM_WEEKS * DAYS_PER_WEEK) return true;
    // or every day is done/skipped
    for (let w = 0; w < NUM_WEEKS; w++)
      for (let d = 0; d < DAYS_PER_WEEK; d++)
        if (!isSkipped(c, w, d) && !dayIsComplete(c, w, d)) return false;
    return true;
  }

  function startNewCycle() {
    const today = toISO(new Date());
    const next = [...cycles, { start: today, reps: {}, abs: {}, skipDays: {}, absFrom: today }];
    setCycles(next, true);
    setSelectedCycle(next.length - 1);
    setSelectedWeek(0); setSelectedDay(0);
    setTab("tracker");
    showToast(`Cycle ${next.length} started! 💪`);
  }

  if (!loaded || !cycle) return (
    <div style={{
      background: "linear-gradient(135deg, #0f1117 0%, #1a1f2e 50%, #0d1520 100%)",
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      flexDirection: "column", gap: 14,
    }}>
      <div style={{ fontSize: 32 }}>💪</div>
      <div style={{ fontSize: 14, color: "#7ec8a0", letterSpacing: 2, fontFamily: "Georgia, serif" }}>Loading your progress…</div>
    </div>
  );

  const todayDone = getReps(cycle, selectedWeek, selectedDay);
  const todayAbs = getAbs(cycle, selectedWeek, selectedDay);
  const hasAbsToday = dayHasAbs(cycle, selectedWeek, selectedDay);
  const skippedToday = isSkipped(cycle, selectedWeek, selectedDay);
  const currentCycle = cycles[cycles.length - 1];
  const currentOver = cycleIsOver(currentCycle);
  const selectedDate = dayDate(cycle, selectedWeek, selectedDay);
  const isActuallyToday = daysBetween(toISO(selectedDate), new Date()) === 0;

  const btnBase = { padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(245,197,66,0.3)", background: "transparent", color: "#f5c542", fontSize: 13, fontWeight: 700, cursor: "pointer" };

  return (
    <div style={{
      fontFamily: "'Georgia', 'Times New Roman', serif",
      background: "linear-gradient(135deg, #0f1117 0%, #1a1f2e 50%, #0d1520 100%)",
      minHeight: "100vh", color: "#f0ece4", paddingBottom: 40,
    }}>

      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)", background: "#1a1f2e", border: "1px solid #3a5c30", color: "#7ec8a0", padding: "8px 18px", borderRadius: 8, fontSize: 12, zIndex: 300, whiteSpace: "nowrap" }}>
          {toast}
        </div>
      )}

      {/* Save Modal */}
      {showSave && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.88)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#111827", borderRadius: 14, border: "1px solid #2a3a2a", padding: 20, width: "100%", maxWidth: 480, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#f0ece4", marginBottom: 3 }}>💾 Save Your Progress</div>
                <div style={{ fontSize: 11, color: "#a09880" }}>Includes all cycles. Copy and paste into Notes, WhatsApp, or any text app.</div>
              </div>
              <button onClick={() => setShowSave(false)} style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid #333", background: "transparent", color: "#a09880", fontSize: 11, cursor: "pointer" }}>Close</button>
            </div>
            <textarea readOnly value={exportText} onFocus={e => e.target.select()}
              style={{ minHeight: 140, padding: 10, background: "#0f1117", border: "1px solid #2a3a2a", borderRadius: 8, fontSize: 10, color: "#6b8060", fontFamily: "monospace", resize: "none", lineHeight: 1.4 }} />
            <button onClick={handleCopy}
              style={{ padding: 11, borderRadius: 8, border: "none", background: "#7ec8a0", color: "#0f1117", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              Copy to Clipboard
            </button>
          </div>
        </div>
      )}

      {/* Load Modal */}
      {showLoad && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.88)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ background: "#111827", borderRadius: 14, border: "1px solid #2a3a2a", padding: 20, width: "100%", maxWidth: 480, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#f0ece4", marginBottom: 3 }}>📂 Load Your Progress</div>
                <div style={{ fontSize: 11, color: "#a09880" }}>Paste your previously saved progress text below.</div>
              </div>
              <button onClick={() => { setShowLoad(false); setPasteText(""); }} style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid #333", background: "transparent", color: "#a09880", fontSize: 11, cursor: "pointer" }}>Close</button>
            </div>
            <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} placeholder="Paste your saved progress data here..."
              style={{ minHeight: 140, padding: 10, background: "#0f1117", border: "1px solid #2a3a2a", borderRadius: 8, fontSize: 10, color: "#f0ece4", fontFamily: "monospace", resize: "none", lineHeight: 1.4 }} />
            <button onClick={handleLoad} disabled={!pasteText.trim()}
              style={{ padding: 11, borderRadius: 8, border: "none", background: pasteText.trim() ? "#7ec8a0" : "#1a2a1a", color: pasteText.trim() ? "#0f1117" : "#3a5c30", fontSize: 13, fontWeight: 700, cursor: pasteText.trim() ? "pointer" : "default" }}>
              Load Progress
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{
        background: "linear-gradient(90deg, #1e2a1a 0%, #162030 100%)",
        borderBottom: "2px solid #3a5c30",
        padding: "20px 20px 16px",
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <div style={{ fontSize: 11, letterSpacing: 3, color: "#7ec8a0", textTransform: "uppercase", marginBottom: 2 }}>Daily Routine</div>
        <div style={{ fontSize: 22, fontWeight: 700, color: "#f0ece4" }}>Daily Workout</div>
        <div style={{ fontSize: 12, color: "#a09880", marginTop: 2 }}>
          Cycle {selectedCycle + 1} of {cycles.length} · {fmtShort(parseISO(cycle.start))} – {fmtShort(cycleEndDate(cycle))}
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button onClick={handleSave} style={{ flex: 1, padding: "7px 10px", borderRadius: 7, border: "1px solid #3a5c30", background: "rgba(126,200,160,0.08)", color: "#7ec8a0", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
            💾 Save Progress
          </button>
          <button onClick={() => setShowLoad(true)} style={{ flex: 1, padding: "7px 10px", borderRadius: 7, border: "1px solid #3a5c30", background: "rgba(126,200,160,0.08)", color: "#7ec8a0", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
            📂 Load Progress
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          {["tracker", "history"].map((t) => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: "6px 16px", borderRadius: 20,
              border: tab === t ? "1.5px solid #7ec8a0" : "1.5px solid rgba(255,255,255,0.12)",
              background: tab === t ? "rgba(126,200,160,0.15)" : "transparent",
              color: tab === t ? "#7ec8a0" : "#a09880",
              fontSize: 12, fontWeight: 600, cursor: "pointer",
            }}>{t === "tracker" ? "📋 Tracker" : "📊 History"}</button>
          ))}
        </div>
      </div>

      {/* ══ TRACKER TAB ══ */}
      {tab === "tracker" && (
        <div style={{ padding: "20px 16px 0" }}>

          {/* Cycle complete banner → start new */}
          {isCurrentCycle && currentOver && (
            <div style={{
              background: "linear-gradient(135deg, rgba(126,200,160,0.18), rgba(78,168,112,0.12))",
              border: "1.5px solid #7ec8a0", borderRadius: 14, padding: "18px 16px",
              textAlign: "center", marginBottom: 18,
            }}>
              <div style={{ fontSize: 30, marginBottom: 6 }}>🏁</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#7ec8a0" }}>Cycle {cycles.length} Complete!</div>
              <div style={{ fontSize: 12, color: "#a09880", marginTop: 4, lineHeight: 1.6 }}>
                {cycleStats(currentCycle).totalReps.toLocaleString()} push-ups · {cycleStats(currentCycle).totalAbs.toLocaleString()} abs · {cycleStats(currentCycle).daysDone} full days
              </div>
              <button onClick={startNewCycle} style={{
                marginTop: 14, padding: "11px 22px", borderRadius: 10, border: "none",
                background: "#7ec8a0", color: "#0f1117", fontSize: 13, fontWeight: 700, cursor: "pointer",
              }}>▶ Start New 4-Week Programme</button>
              <div style={{ fontSize: 10, color: "#6b8060", marginTop: 8 }}>Starts today · previous cycles stay in History</div>
            </div>
          )}

          {/* Viewing a past cycle notice */}
          {!isCurrentCycle && (
            <div style={{
              background: "rgba(160,152,128,0.08)", border: "1px solid rgba(160,152,128,0.25)",
              borderRadius: 10, padding: "10px 14px", marginBottom: 16,
              display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10,
            }}>
              <span style={{ fontSize: 11, color: "#a09880" }}>📜 Viewing past Cycle {selectedCycle + 1}</span>
              <button onClick={() => { setSelectedCycle(cycles.length - 1); jumpToToday(cycles[cycles.length - 1]); }}
                style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid rgba(126,200,160,0.4)", background: "rgba(126,200,160,0.1)", color: "#7ec8a0", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                Back to current
              </button>
            </div>
          )}

          {/* Week Selector */}
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: "#7ec8a0", textTransform: "uppercase", marginBottom: 8 }}>Select Week</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {Array.from({ length: NUM_WEEKS }).map((_, wi) => {
                const wp = weekProgress(cycle, wi);
                const pct = wp.total > 0 ? Math.round((wp.done / wp.total) * 100) : 0;
                return (
                  <button key={wi} onClick={() => { setSelectedWeek(wi); setSelectedDay(0); }} style={{
                    background: selectedWeek === wi ? "rgba(126,200,160,0.15)" : "rgba(255,255,255,0.04)",
                    border: selectedWeek === wi ? "1.5px solid #7ec8a0" : "1.5px solid rgba(255,255,255,0.08)",
                    borderRadius: 10, padding: "10px 6px", cursor: "pointer",
                    color: selectedWeek === wi ? "#7ec8a0" : "#a09880", textAlign: "center",
                  }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>Wk {wi + 1}</div>
                    <div style={{ fontSize: 10, marginTop: 3, color: pct === 100 ? "#7ec8a0" : "#a09880" }}>{pct}%</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Day Selector */}
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: "#7ec8a0", textTransform: "uppercase", marginBottom: 8 }}>Select Day</div>
            <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 4 }}>
              {Array.from({ length: DAYS_PER_WEEK }).map((_, di) => {
                const dt = dayDate(cycle, selectedWeek, di);
                const skipped = isSkipped(cycle, selectedWeek, di);
                const complete = dayIsComplete(cycle, selectedWeek, di);
                const isToday = daysBetween(toISO(dt), new Date()) === 0;
                return (
                  <button key={di} onClick={() => setSelectedDay(di)} style={{
                    flexShrink: 0,
                    background: selectedDay === di ? (skipped ? "rgba(160,152,128,0.15)" : "rgba(126,200,160,0.18)") : skipped ? "rgba(160,152,128,0.08)" : complete ? "rgba(126,200,160,0.08)" : "rgba(255,255,255,0.04)",
                    border: selectedDay === di ? (skipped ? "1.5px solid #a09880" : "1.5px solid #7ec8a0") : isToday ? "1.5px solid rgba(245,197,66,0.5)" : skipped ? "1.5px solid rgba(160,152,128,0.35)" : complete ? "1.5px solid rgba(126,200,160,0.4)" : "1.5px solid rgba(255,255,255,0.08)",
                    borderRadius: 10, padding: "8px 10px", cursor: "pointer", textAlign: "center", minWidth: 52,
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: selectedDay === di ? (skipped ? "#a09880" : "#7ec8a0") : isToday ? "#f5c542" : "#a09880" }}>{weekdayLabel(dt)}</div>
                    <div style={{ fontSize: 9, color: "#6b8060", marginTop: 1 }}>{fmtShort(dt)}</div>
                    {complete && <div style={{ fontSize: 10, marginTop: 2 }}>✅</div>}
                    {skipped && <div style={{ fontSize: 10, marginTop: 2 }}>🏖️</div>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Big Daily Counter */}
          {!skippedToday && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: "#a09880", textTransform: "uppercase", textAlign: "center", marginBottom: 8 }}>
                {isActuallyToday ? "Today" : "Viewing"} · {weekdayLabel(selectedDate)} {fmtShort(selectedDate)}
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {[
                  { label: "Push-ups", done: todayDone, goal: DAILY_GOAL, color: "#7ec8a0", rgb: "126,200,160", grad: "linear-gradient(90deg, #7ec8a0, #4da870)" },
                  ...(hasAbsToday ? [{ label: "Abs", done: todayAbs, goal: ABS_GOAL, color: "#6bb8f5", rgb: "107,184,245", grad: "linear-gradient(90deg, #6bb8f5, #4a90d9)" }] : []),
                ].map((m) => (
                  <div key={m.label} style={{
                    flex: 1, background: `rgba(${m.rgb},0.06)`, border: `1.5px solid rgba(${m.rgb},0.25)`,
                    borderRadius: 14, padding: "14px 10px", textAlign: "center",
                  }}>
                    <div style={{ fontSize: 34, fontWeight: 800, color: m.done >= m.goal ? m.color : "#f0ece4", lineHeight: 1 }}>
                      {m.done}<span style={{ fontSize: 16, color: "#6b8060" }}> / {m.goal}</span>
                    </div>
                    <div style={{ fontSize: 10, letterSpacing: 2, color: m.color, textTransform: "uppercase", marginTop: 6 }}>{m.label}</div>
                    <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 20, height: 6, marginTop: 10 }}>
                      <div style={{ background: m.grad, borderRadius: 20, height: 6, width: `${Math.min(100, (m.done / m.goal) * 100)}%`, transition: "width 0.3s ease" }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rest Timer */}
          {!skippedToday && (
            <div style={{
              background: "rgba(245,197,66,0.05)",
              border: restLeft > 0 ? "1.5px solid rgba(245,197,66,0.5)" : "1px solid rgba(245,197,66,0.18)",
              borderRadius: 14, padding: "14px 16px", marginBottom: 16,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span style={{ fontSize: 10, letterSpacing: 2, color: "#f5c542", textTransform: "uppercase" }}>⏱️ Rest Timer</span>
                {restLeft > 0 && (
                  <span style={{ fontSize: 11, color: restRunning ? "#f5c542" : "#a09880", fontWeight: 600 }}>
                    {restRunning ? "Resting…" : "Paused"}
                  </span>
                )}
              </div>
              <div style={{ textAlign: "center", marginBottom: 12 }}>
                <div style={{
                  fontSize: 44, fontWeight: 800, lineHeight: 1,
                  color: restLeft > 0 ? (restLeft <= 5 ? "#ff6b6b" : "#f5c542") : "#f0ece4",
                  fontVariantNumeric: "tabular-nums",
                }}>
                  {fmt(restLeft > 0 ? restLeft : restDuration)}
                </div>
                {restLeft === 0 && <div style={{ fontSize: 10, color: "#a09880", marginTop: 4 }}>rest duration</div>}
              </div>
              {restLeft > 0 && (
                <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 20, height: 6, marginBottom: 12 }}>
                  <div style={{
                    background: restLeft <= 5 ? "#ff6b6b" : "linear-gradient(90deg, #f5c542, #d4a017)",
                    borderRadius: 20, height: 6,
                    width: `${(restLeft / restDuration) * 100}%`,
                    transition: "width 1s linear",
                  }} />
                </div>
              )}
              {restLeft === 0 && (
                <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                  <button onClick={() => adjustDuration(-15)} style={btnBase}>−15s</button>
                  <button onClick={() => adjustDuration(-5)} style={btnBase}>−5s</button>
                  <button onClick={() => adjustDuration(5)} style={btnBase}>+5s</button>
                  <button onClick={() => adjustDuration(15)} style={btnBase}>+15s</button>
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                {restLeft === 0 && (
                  <button onClick={startRest} style={{ flex: 1, padding: "10px", borderRadius: 10, border: "none", background: "#f5c542", color: "#0f1117", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>▶ Start Rest</button>
                )}
                {restLeft > 0 && restRunning && (
                  <button onClick={pauseRest} style={{ flex: 1, padding: "10px", borderRadius: 10, border: "1px solid rgba(245,197,66,0.4)", background: "rgba(245,197,66,0.1)", color: "#f5c542", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>⏸ Pause</button>
                )}
                {restLeft > 0 && !restRunning && (
                  <button onClick={resumeRest} style={{ flex: 1, padding: "10px", borderRadius: 10, border: "none", background: "#f5c542", color: "#0f1117", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>▶ Resume</button>
                )}
                {restLeft > 0 && (
                  <button onClick={resetRest} style={{ flex: 1, padding: "10px", borderRadius: 10, border: "1px solid rgba(160,152,128,0.3)", background: "transparent", color: "#a09880", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>↺ Reset</button>
                )}
              </div>
            </div>
          )}

          {/* Skip Day Button */}
          <div style={{ marginBottom: 16, display: "flex", justifyContent: "flex-end" }}>
            <button
              onClick={() => toggleSkip(selectedWeek, selectedDay)}
              style={{
                padding: "7px 14px", borderRadius: 20,
                border: skippedToday ? "1.5px solid rgba(245,197,66,0.5)" : "1.5px solid rgba(160,152,128,0.3)",
                background: skippedToday ? "rgba(245,197,66,0.12)" : "rgba(255,255,255,0.04)",
                color: skippedToday ? "#f5c542" : "#a09880",
                fontSize: 12, fontWeight: 600, cursor: "pointer",
                display: "flex", alignItems: "center", gap: 6,
              }}
            >
              {skippedToday ? "↩️ Undo Skip Day" : "🏖️ Skip Day"}
            </button>
          </div>

          {/* Skipped Overlay */}
          {skippedToday && (
            <div style={{
              background: "rgba(160,152,128,0.07)", border: "1.5px solid rgba(160,152,128,0.25)",
              borderRadius: 14, padding: "28px 20px", textAlign: "center", marginBottom: 20,
            }}>
              <div style={{ fontSize: 36, marginBottom: 10 }}>🏖️</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: "#a09880" }}>Rest Day</div>
              <div style={{ fontSize: 12, color: "#6b7280", marginTop: 6, lineHeight: 1.6 }}>
                This day is marked as skipped.<br />Enjoy your break — you've earned it!
              </div>
              <button
                onClick={() => toggleSkip(selectedWeek, selectedDay)}
                style={{
                  marginTop: 16, padding: "8px 20px", borderRadius: 20,
                  border: "1.5px solid rgba(126,200,160,0.4)", background: "rgba(126,200,160,0.1)",
                  color: "#7ec8a0", fontSize: 12, fontWeight: 600, cursor: "pointer",
                }}
              >↩️ Undo — I'll do it!</button>
            </div>
          )}

          {/* Push-up Reps */}
          {!skippedToday && (
            <RepGrid title="💪 Push-ups · tap each rep" titleColor="#ff9a6c" done={todayDone} goal={DAILY_GOAL}
              color="#7ec8a0" rgb="126,200,160" video={VIDEO} onToggle={handleRepToggle} />
          )}

          {/* Abs Reps */}
          {!skippedToday && hasAbsToday && (
            <RepGrid title="🔥 Abs · tap each rep" titleColor="#6bb8f5" done={todayAbs} goal={ABS_GOAL}
              color="#6bb8f5" rgb="107,184,245" video={ABS_VIDEO} onToggle={handleAbsToggle} />
          )}

          {/* Arms Finisher */}
          {!skippedToday && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: "#c8a0e0", textTransform: "uppercase", marginBottom: 8 }}>
                💪 Arms Finisher · {EXTRA_REPS} reps each
              </div>
              {EXTRAS.map((ex) => {
                const done = getExtra(cycle, selectedWeek, selectedDay, ex.id);
                const allDone = done >= EXTRA_REPS;
                return (
                  <div key={ex.id} style={{
                    background: allDone ? "rgba(200,160,224,0.1)" : "rgba(255,255,255,0.04)",
                    border: `1px solid ${allDone ? "rgba(200,160,224,0.4)" : "rgba(255,255,255,0.08)"}`,
                    borderRadius: 12, padding: "12px 14px", marginBottom: 10, transition: "all 0.2s",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14, color: allDone ? "#c8a0e0" : "#f0ece4" }}>
                          {allDone && "✓ "}{ex.name}
                        </div>
                        <div style={{ fontSize: 11, color: "#a09880", marginTop: 1 }}>{ex.muscles}</div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#f5c542" }}>{done}/{EXTRA_REPS}</div>
                        <a href={ex.video} target="_blank" rel="noopener noreferrer" style={{
                          display: "inline-block", marginTop: 4, fontSize: 10,
                          background: "rgba(255,60,60,0.15)", color: "#ff6b6b",
                          border: "1px solid rgba(255,60,60,0.3)", borderRadius: 4, padding: "2px 7px",
                          textDecoration: "none", fontWeight: 600,
                        }}>▶ VIDEO</a>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      {Array.from({ length: EXTRA_REPS }).map((_, i) => {
                        const filled = i < done;
                        return (
                          <button key={i} onClick={() => handleExtraToggle(ex.id, i)} style={{
                            width: 34, height: 34, borderRadius: "50%",
                            border: filled ? "none" : "2px solid rgba(200,160,224,0.45)",
                            background: filled ? "#c8a0e0" : "transparent",
                            cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 12, fontWeight: 800, padding: 0, flexShrink: 0,
                            color: filled ? "#0d1520" : "rgba(200,160,224,0.7)",
                            boxShadow: filled ? "0 0 6px rgba(200,160,224,0.35)" : "none",
                            transition: "all 0.12s",
                          }}>
                            {filled ? "✓" : <span style={{ fontSize: 10, opacity: 0.7 }}>{i + 1}</span>}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <div style={{ fontSize: 9, color: "#6b7280", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 5 }}>Set Log</div>
                      {Array.from({ length: EXTRA_REPS }).map((_, i) => {
                        const lg = getLog(cycle, selectedWeek, selectedDay, ex.id, i);
                        const sDone = i < done;
                        const inputStyle = {
                          minWidth: 0, padding: "7px 9px", background: "#0f1117",
                          border: `1px solid ${sDone ? "rgba(200,160,224,0.5)" : "rgba(200,160,224,0.25)"}`,
                          borderRadius: 7, fontSize: 16, color: "#f0ece4",
                          fontFamily: "Georgia, serif", outline: "none",
                        };
                        return (
                          <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                            <div style={{
                              width: 22, height: 22, borderRadius: "50%", flexShrink: 0,
                              display: "flex", alignItems: "center", justifyContent: "center",
                              fontSize: 10, fontWeight: 800,
                              background: sDone ? "#c8a0e0" : "transparent",
                              border: `1.5px solid ${sDone ? "#c8a0e0" : "rgba(200,160,224,0.4)"}`,
                              color: sDone ? "#0d1520" : "rgba(200,160,224,0.7)",
                            }}>{i + 1}</div>
                            <input
                              type="text" inputMode="decimal" placeholder="Weight"
                              value={lg.weight}
                              onChange={(e) => updateLog(ex.id, i, "weight", e.target.value)}
                              style={{ ...inputStyle, flex: "0 0 96px" }}
                            />
                            <input
                              type="text" placeholder="Reps / notes"
                              value={lg.note}
                              onChange={(e) => updateLog(ex.id, i, "note", e.target.value)}
                              style={{ ...inputStyle, flex: 1 }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Completion Banner */}
          {dayIsComplete(cycle, selectedWeek, selectedDay) && (
            <div style={{
              background: "linear-gradient(135deg, rgba(126,200,160,0.2), rgba(78,168,112,0.15))",
              border: "1.5px solid #7ec8a0", borderRadius: 14, padding: "16px",
              textAlign: "center", marginBottom: 20,
            }}>
              <div style={{ fontSize: 28, marginBottom: 6 }}>🎉</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#7ec8a0" }}>{hasAbsToday ? "100 Push-Ups + 100 Abs Done!" : "100 Push-Ups Done!"}</div>
              <div style={{ fontSize: 12, color: "#a09880", marginTop: 4 }}>Great work — rest up and come back tomorrow.</div>
            </div>
          )}
        </div>
      )}

      {/* ══ HISTORY TAB ══ */}
      {tab === "history" && (
        <div style={{ padding: "20px 16px 0" }}>
          {/* All-time totals */}
          {(() => {
            const all = cycles.reduce((acc, c) => {
              const s = cycleStats(c);
              acc.reps += s.totalReps; acc.abs += s.totalAbs; acc.days += s.daysDone; return acc;
            }, { reps: 0, abs: 0, days: 0 });
            return (
              <div style={{
                background: "rgba(126,200,160,0.06)", border: "1.5px solid rgba(126,200,160,0.25)",
                borderRadius: 14, padding: "16px", marginBottom: 18, textAlign: "center",
              }}>
                <div style={{ fontSize: 10, letterSpacing: 2, color: "#7ec8a0", textTransform: "uppercase", marginBottom: 8 }}>All-Time</div>
                <div style={{ display: "flex", justifyContent: "center", gap: 32 }}>
                  <div>
                    <div style={{ fontSize: 32, fontWeight: 800, color: "#f0ece4", lineHeight: 1 }}>{all.reps.toLocaleString()}</div>
                    <div style={{ fontSize: 10, color: "#7ec8a0", marginTop: 4 }}>push-ups</div>
                  </div>
                  {all.abs > 0 && (
                    <div>
                      <div style={{ fontSize: 32, fontWeight: 800, color: "#f0ece4", lineHeight: 1 }}>{all.abs.toLocaleString()}</div>
                      <div style={{ fontSize: 10, color: "#6bb8f5", marginTop: 4 }}>abs</div>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 11, color: "#a09880", marginTop: 8 }}>{all.days} full days · {cycles.length} cycle{cycles.length !== 1 ? "s" : ""}</div>
              </div>
            );
          })()}

          <div style={{ fontSize: 10, letterSpacing: 2, color: "#7ec8a0", textTransform: "uppercase", marginBottom: 10 }}>Programmes</div>

          {[...cycles].map((c, i) => ({ c, i })).reverse().map(({ c, i }) => {
            const s = cycleStats(c);
            const pct = Math.round(((s.totalReps + s.totalAbs) / s.maxReps) * 100);
            const isCur = i === cycles.length - 1;
            const over = cycleIsOver(c);
            return (
              <div key={i} onClick={() => { setSelectedCycle(i); if (isCur) jumpToToday(c); else { setSelectedWeek(0); setSelectedDay(0); } setTab("tracker"); }} style={{
                background: isCur ? "rgba(126,200,160,0.08)" : "rgba(255,255,255,0.04)",
                border: isCur ? "1.5px solid rgba(126,200,160,0.4)" : "1px solid rgba(255,255,255,0.08)",
                borderRadius: 12, padding: "14px", marginBottom: 10, cursor: "pointer",
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: "#f0ece4" }}>
                      Cycle {i + 1}
                      {isCur && !over && <span style={{ marginLeft: 8, fontSize: 9, padding: "2px 7px", borderRadius: 20, background: "rgba(126,200,160,0.15)", color: "#7ec8a0", border: "1px solid rgba(126,200,160,0.3)", letterSpacing: 1 }}>ACTIVE</span>}
                      {over && <span style={{ marginLeft: 8, fontSize: 9, padding: "2px 7px", borderRadius: 20, background: "rgba(160,152,128,0.12)", color: "#a09880", border: "1px solid rgba(160,152,128,0.3)", letterSpacing: 1 }}>DONE</span>}
                    </div>
                    <div style={{ fontSize: 11, color: "#a09880", marginTop: 2 }}>{fmtShort(parseISO(c.start))} – {fmtShort(cycleEndDate(c))}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 18, fontWeight: 800, color: pct === 100 ? "#7ec8a0" : "#f5c542" }}>{s.totalReps.toLocaleString()}</div>
                    <div style={{ fontSize: 9, color: "#6b8060" }}>push-ups</div>
                    {s.totalAbs > 0 && <div style={{ fontSize: 12, fontWeight: 700, color: "#6bb8f5", marginTop: 3 }}>{s.totalAbs.toLocaleString()} <span style={{ fontSize: 9, color: "#6b8060", fontWeight: 400 }}>abs</span></div>}
                  </div>
                </div>
                <div style={{ background: "rgba(255,255,255,0.08)", borderRadius: 20, height: 6 }}>
                  <div style={{ background: "linear-gradient(90deg, #7ec8a0, #4da870)", borderRadius: 20, height: 6, width: `${pct}%` }} />
                </div>
                <div style={{ display: "flex", gap: 12, marginTop: 8, fontSize: 10, color: "#a09880" }}>
                  <span>✅ {s.daysDone} full days</span>
                  <span>🏖️ {s.daysSkipped} skipped</span>
                  <span>{pct}%</span>
                </div>
              </div>
            );
          })}

          <button onClick={startNewCycle} style={{
            width: "100%", marginTop: 6, padding: "12px", borderRadius: 10,
            border: currentOver ? "none" : "1.5px solid rgba(126,200,160,0.4)",
            background: currentOver ? "#7ec8a0" : "rgba(126,200,160,0.08)",
            color: currentOver ? "#0f1117" : "#7ec8a0", fontSize: 13, fontWeight: 700, cursor: "pointer",
          }}>▶ Start New 4-Week Programme</button>
          <div style={{ fontSize: 10, color: "#6b8060", textAlign: "center", marginTop: 8 }}>
            Starts today. Your current cycle is kept here in History.
          </div>
        </div>
      )}
    </div>
  );
}