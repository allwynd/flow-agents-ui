import { useState, useEffect, useRef, useCallback } from "react";

// ── MCP Agent definitions ──────────────────────────────────────────────────
const MCP_AGENTS = {
  planner: {
    name: "Planner Agent",
    icon: "🧠",
    color: "#7C3AED",
    role: "Breaks goals into structured tasks with priorities and time estimates",
  },
  scheduler: {
    name: "Scheduler Agent",
    icon: "📅",
    color: "#0891B2",
    role: "Assigns tasks to time slots and creates daily/weekly schedules",
  },
  reminder: {
    name: "Reminder Agent",
    icon: "🔔",
    color: "#D97706",
    role: "Sets reminders and follow-up alerts for deadlines",
  },
  analyzer: {
    name: "Analyzer Agent",
    icon: "📊",
    color: "#059669",
    role: "Tracks progress and suggests optimizations",
  },
};

// ── Utilities ──────────────────────────────────────────────────────────────
function formatTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}
function todayStr() {
  return new Date().toISOString().split("T")[0];
}
function priorityColor(p) {
  return p === "high" ? "#EF4444" : p === "medium" ? "#F59E0B" : "#6B7280";
}
function priorityBg(p) {
  return p === "high" ? "#FEF2F2" : p === "medium" ? "#FFFBEB" : "#F9FAFB";
}
function statusColor(s) {
  return s === "done" ? "#059669" : s === "in-progress" ? "#7C3AED" : "#6B7280";
}

const BACKEND_BASE = "http://localhost:3001";

async function runPipeline(goal) {
  const res = await fetch(`${BACKEND_BASE}/api/pipeline`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ goal, maxTasks: 6 }),
  });
  const { ok, data, error } = await res.json();
  if (!ok) throw new Error(error.message);
  return data; // { tasks, schedule, reminders, insights }
}



// ── Main App ───────────────────────────────────────────────────────────────
export default function App() {
  const [goal, setGoal] = useState("");
  const [phase, setPhase] = useState("idle"); // idle | running | done
  const [tasks, setTasks] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [insights, setInsights] = useState(null);
  const [agentLog, setAgentLog] = useState([]);
  const [activeTab, setActiveTab] = useState("today");
  const [activeAgents, setActiveAgents] = useState({});
  const [taskFilter, setTaskFilter] = useState("all");
  const [editingTask, setEditingTask] = useState(null);
  const logRef = useRef(null);

  const log = useCallback((agent, message, type = "info") => {
    const entry = { agent, message, type, time: new Date().toISOString() };
    setAgentLog((prev) => [...prev, entry]);
    setActiveAgents((prev) => ({ ...prev, [agent]: true }));
    setTimeout(() => setActiveAgents((prev) => ({ ...prev, [agent]: false })), 1500);
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [agentLog]);

  const isRunning = phase === "running";

  async function callAgent(agentKey, endpoint, payload) {
    setPhase("running");
    log(agentKey, `Running ${MCP_AGENTS[agentKey].name}…`, "start");

    const res = await fetch(`${BACKEND_BASE}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const { ok, data, error } = await res.json();
    if (!ok) {
      const message = error?.message || "Unknown error";
      log(agentKey, `Error: ${message}`, "error");
      setPhase("idle");
      throw new Error(message);
    }

    return data;
  }

  async function executeRunPipeline() {
    if (!goal.trim()) return;
    setPhase("running");
    setTasks([]);
    setSchedule([]);
    setReminders([]);
    setInsights(null);
    setAgentLog([]);

    try {
      // Call the backend pipeline that handles all agents
      log("planner", "Processing your goal with the planning agent…", "start");
      const result = await runPipeline(goal);
      
      // 1. Planner results
      const rawTasks = result.tasks?.map((t) => ({ ...t, status: "todo" })) || [];
      setTasks(rawTasks);
      log("planner", `Created ${rawTasks.length} tasks`, "success");

      // 2. Scheduler results
      log("scheduler", "Scheduling tasks for your day…", "start");
      setSchedule(result.schedule || []);
      log("scheduler", `Scheduled ${result.schedule?.length || 0} time blocks`, "success");

      // 3. Reminder results
      log("reminder", "Setting up reminders for your tasks…", "start");
      setReminders(result.reminders || []);
      log("reminder", `Created ${result.reminders?.length || 0} reminders`, "success");

      // 4. Analyzer results
      log("analyzer", "Analyzing your workload and schedule…", "start");
      setInsights(result.insights);
      log("analyzer", result.insights?.suggestion || "Analysis complete", "success");

      setPhase("done");
      setActiveTab("today");
    } catch (err) {
      log("planner", `Error: ${err.message}`, "error");
      setPhase("idle");
    }
  }

  async function executePlanner() {
    if (!goal.trim()) {
      log("planner", "Enter a goal first to generate tasks.", "error");
      return;
    }
    setAgentLog([]);
    setTasks([]);
    setSchedule([]);
    setReminders([]);
    setInsights(null);

    try {
      const result = await callAgent("planner", "/api/agents/planner", { goal, maxTasks: 6 });
      const rawTasks = result.tasks?.map((t) => ({ ...t, status: "todo" })) || [];
      setTasks(rawTasks);
      log("planner", `Created ${rawTasks.length} tasks`, "success");
      setPhase("done");
      setActiveTab("tasks");
    } catch (err) {
      // Error logged by callAgent
    }
  }

  async function executeScheduler() {
    if (!tasks.length) {
      log("scheduler", "Generate tasks first with Planner.", "error");
      return;
    }
    setSchedule([]);
    try {
      const result = await callAgent("scheduler", "/api/agents/scheduler", { tasks });
      setSchedule(result.schedule || []);
      log("scheduler", `Scheduled ${result.schedule?.length || 0} time blocks`, "success");
      setPhase("done");
      setActiveTab("today");
    } catch (err) {}
  }

  async function executeReminder() {
    if (!tasks.length) {
      log("reminder", "Generate tasks first with Planner.", "error");
      return;
    }
    setReminders([]);
    try {
      const result = await callAgent("reminder", "/api/agents/reminder", { tasks, schedule });
      setReminders(result.reminders || []);
      log("reminder", `Created ${result.reminders?.length || 0} reminders`, "success");
      setPhase("done");
      setActiveTab("reminders");
    } catch (err) {}
  }

  async function executeAnalyzer() {
    if (!tasks.length) {
      log("analyzer", "Generate tasks first with Planner.", "error");
      return;
    }
    try {
      const result = await callAgent("analyzer", "/api/agents/analyzer", { tasks, schedule, reminders });
      setInsights(result.insights || null);
      log("analyzer", result.insights?.suggestion || "Analysis complete", "success");
      setPhase("done");
      setActiveTab("insights");
    } catch (err) {}
  }

  function toggleStatus(id) {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const next = t.status === "todo" ? "in-progress" : t.status === "in-progress" ? "done" : "todo";
        return { ...t, status: next };
      })
    );
  }

  const today = todayStr();
  const todaySchedule = schedule.filter((s) => s.startTime?.includes(today));
  const todayReminders = reminders.filter((r) => r.triggerTime?.includes(today));
  const filteredTasks =
    taskFilter === "all" ? tasks : tasks.filter((t) => t.status === taskFilter);
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const progress = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", minHeight: "100vh", background: "#0F0F12", color: "#E8E8F0" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet" />

      {/* Header */}
      <header style={{ borderBottom: "1px solid #1E1E2A", padding: "1rem 1.5rem", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0A0A0E" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg, #7C3AED, #0891B2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>⚡</div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#F0F0F8" }}>FlowAgent</div>
            <div style={{ fontSize: 11, color: "#6B6B80", letterSpacing: "0.05em" }}>MULTI-AGENT TASK PLANNER</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {Object.entries(MCP_AGENTS).map(([key, ag]) => (
            <div
              key={key}
              title={`Click to run ${ag.name}`}
              role="button"
              onClick={() => {
                if (isRunning) return;
                if (key === "planner") return executePlanner();
                if (key === "scheduler") return executeScheduler();
                if (key === "reminder") return executeReminder();
                if (key === "analyzer") return executeAnalyzer();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "4px 10px",
                borderRadius: 20,
                border: `1px solid ${activeAgents[key] ? ag.color : "#2A2A38"}`,
                background: activeAgents[key] ? `${ag.color}20` : "transparent",
                transition: "all 0.3s",
                fontSize: 12,
                color: activeAgents[key] ? ag.color : "#6B6B80",
                cursor: isRunning ? "not-allowed" : "pointer",
                opacity: isRunning ? 0.7 : 1,
              }}
            >
              <span style={{ fontSize: 14 }}>{ag.icon}</span>
              <span style={{ display: "none", "@media(min-width:600px)": { display: "inline" } }}>{ag.name.split(" ")[0]}</span>
              {activeAgents[key] && <span style={{ width: 6, height: 6, borderRadius: "50%", background: ag.color, animation: "pulse 1s infinite" }} />}
            </div>
          ))}
        </div>
      </header>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes spin { to{transform:rotate(360deg)} }
        @keyframes slideIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
        .task-card:hover { border-color: #3A3A50 !important; }
        .tab-btn { background: none; border: none; cursor: pointer; padding: 8px 16px; border-radius: 8px; font-size: 13px; font-family: inherit; transition: all 0.2s; }
        .tab-btn.active { background: #1E1E2E; color: #A78BFA; }
        .tab-btn:not(.active) { color: #6B6B80; }
        .tab-btn:not(.active):hover { color: #9090A8; }
        .filter-btn { background: none; border: 1px solid transparent; cursor: pointer; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-family: inherit; transition: all 0.15s; }
        .filter-btn.active { border-color: #7C3AED; color: #A78BFA; background: #7C3AED15; }
        .filter-btn:not(.active) { color: #6B6B80; border-color: #2A2A38; }
        .filter-btn:not(.active):hover { border-color: #3A3A50; color: #9090A8; }
        .run-btn { background: linear-gradient(135deg, #7C3AED, #0891B2); border: none; color: white; padding: 12px 28px; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; font-family: inherit; transition: opacity 0.2s; }
        .run-btn:hover { opacity: 0.9; }
        .run-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .status-cycle { background: none; border: none; cursor: pointer; padding: 4px 8px; border-radius: 6px; font-size: 11px; font-family: inherit; font-weight: 500; transition: all 0.15s; }
        textarea { background: #1A1A24; border: 1px solid #2A2A38; color: #E8E8F0; border-radius: 10px; padding: 12px 14px; font-family: inherit; font-size: 14px; resize: vertical; outline: none; width: 100%; box-sizing: border-box; transition: border-color 0.2s; }
        textarea:focus { border-color: #7C3AED; }
        textarea::placeholder { color: #4B4B60; }
        .insight-card { animation: slideIn 0.3s ease both; }
      `}</style>

      <div style={{ maxWidth: 900, margin: "0 auto", padding: "1.5rem" }}>

        {/* Goal input */}
        <div style={{ background: "#14141C", border: "1px solid #1E1E2A", borderRadius: 14, padding: "1.25rem", marginBottom: "1.25rem" }}>
          <div style={{ fontSize: 13, color: "#9090A8", marginBottom: 10, fontWeight: 500 }}>🎯 What's your work goal today?</div>
          <textarea
            rows={3}
            placeholder="e.g. Launch the new product landing page by end of week, including content, design review, and developer handoff…"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            disabled={phase === "running"}
          />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <div style={{ fontSize: 12, color: "#4B4B60", flex: 1 }}>Click an agent icon in the header to run it individually, or use the full pipeline button.</div>
            <button className="run-btn" onClick={executeRunPipeline} disabled={isRunning || !goal.trim()}>
              {isRunning ? (
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 14, height: 14, border: "2px solid white", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.7s linear infinite", display: "inline-block" }} />
                  Agents working…
                </span>
              ) : "⚡ Run Agents"}
            </button>
          </div>
        </div>

        {/* Agent activity log */}
        {agentLog.length > 0 && (
          <div style={{ background: "#0A0A10", border: "1px solid #1E1E2A", borderRadius: 10, padding: "10px 14px", marginBottom: "1.25rem", maxHeight: 120, overflowY: "auto" }} ref={logRef}>
            {agentLog.map((entry, i) => {
              const ag = MCP_AGENTS[entry.agent];
              return (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 4, animation: "slideIn 0.2s ease both" }}>
                  <span style={{ fontSize: 12, color: "#4B4B60", minWidth: 60, fontFamily: "DM Mono, monospace" }}>{formatTime(entry.time)}</span>
                  <span style={{ fontSize: 12 }}>{ag?.icon}</span>
                  <span style={{ fontSize: 12, color: ag?.color || "#9090A8" }}>{ag?.name}</span>
                  <span style={{ fontSize: 12, color: entry.type === "error" ? "#EF4444" : entry.type === "success" ? "#10B981" : "#6B6B80" }}>→ {entry.message}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Main content — only show when done */}
        {phase === "done" && tasks.length > 0 && (
          <>
            {/* Progress bar */}
            <div style={{ background: "#14141C", border: "1px solid #1E1E2A", borderRadius: 10, padding: "12px 16px", marginBottom: "1.25rem", display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: "#9090A8" }}>Overall Progress</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#A78BFA" }}>{progress}%</span>
                </div>
                <div style={{ height: 4, background: "#1E1E2A", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${progress}%`, background: "linear-gradient(90deg, #7C3AED, #0891B2)", borderRadius: 2, transition: "width 0.5s ease" }} />
                </div>
              </div>
              <div style={{ display: "flex", gap: 16, fontSize: 13 }}>
                <span style={{ color: "#6B7280" }}>{tasks.filter(t=>t.status==="todo").length} todo</span>
                <span style={{ color: "#7C3AED" }}>{tasks.filter(t=>t.status==="in-progress").length} active</span>
                <span style={{ color: "#059669" }}>{doneCount} done</span>
              </div>
            </div>

            {/* Tabs */}
            <div style={{ display: "flex", gap: 4, marginBottom: "1.25rem", borderBottom: "1px solid #1E1E2A", paddingBottom: 8 }}>
              {[["today", "📅 Today's Schedule"], ["tasks", "✅ All Tasks"], ["reminders", "🔔 Reminders"], ["insights", "📊 Insights"]].map(([key, label]) => (
                <button key={key} className={`tab-btn ${activeTab === key ? "active" : ""}`} onClick={() => setActiveTab(key)}>{label}</button>
              ))}
            </div>

            {/* TODAY'S SCHEDULE */}
            {activeTab === "today" && (
              <div>
                <div style={{ fontSize: 12, color: "#6B6B80", marginBottom: 14 }}>
                  {new Date().toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
                  {insights && <span style={{ marginLeft: 12, color: "#A78BFA" }}>· {insights.suggestion}</span>}
                </div>
                {todaySchedule.length === 0 ? (
                  <div style={{ color: "#4B4B60", fontSize: 14, textAlign: "center", padding: "2rem 0" }}>No schedule generated</div>
                ) : (
                  <div style={{ position: "relative" }}>
                    <div style={{ position: "absolute", left: 48, top: 0, bottom: 0, width: 1, background: "#1E1E2A" }} />
                    {todaySchedule.map((slot, i) => {
                      const task = tasks.find((t) => t.id === slot.taskId);
                      if (!task) return null;
                      const reminder = reminders.find((r) => r.taskId === slot.taskId);
                      return (
                        <div key={i} style={{ display: "flex", gap: 16, marginBottom: 16, animation: `slideIn 0.3s ease ${i * 0.05}s both` }}>
                          <div style={{ minWidth: 42, textAlign: "right" }}>
                            <div style={{ fontSize: 11, color: "#6B6B80", fontFamily: "DM Mono, monospace" }}>{formatTime(slot.startTime)}</div>
                            <div style={{ fontSize: 10, color: "#4B4B60", fontFamily: "DM Mono, monospace" }}>{formatTime(slot.endTime)}</div>
                          </div>
                          <div style={{ width: 10, height: 10, borderRadius: "50%", background: priorityColor(task.priority), marginTop: 4, position: "relative", zIndex: 1, flexShrink: 0 }} />
                          <div className="task-card" onClick={() => toggleStatus(task.id)} style={{ flex: 1, background: "#14141C", border: `1px solid ${task.status === "done" ? "#1A3A2A" : "#1E1E2A"}`, borderRadius: 10, padding: "12px 14px", cursor: "pointer", transition: "all 0.2s", opacity: task.status === "done" ? 0.6 : 1 }}>
                            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                              <div>
                                <div style={{ fontSize: 14, fontWeight: 500, color: task.status === "done" ? "#4B4B60" : "#E8E8F0", textDecoration: task.status === "done" ? "line-through" : "none", marginBottom: 4 }}>{task.title}</div>
                                <div style={{ fontSize: 12, color: "#6B6B80" }}>{task.description}</div>
                              </div>
                              <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center" }}>
                                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 12, background: priorityBg(task.priority) + "20", color: priorityColor(task.priority), border: `1px solid ${priorityColor(task.priority)}40` }}>{task.priority}</span>
                                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 12, color: statusColor(task.status), border: `1px solid ${statusColor(task.status)}40`, background: `${statusColor(task.status)}15` }}>{task.status}</span>
                              </div>
                            </div>
                            {reminder && (
                              <div style={{ marginTop: 8, fontSize: 11, color: "#D97706", display: "flex", alignItems: "center", gap: 4 }}>
                                🔔 {reminder.message}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ALL TASKS */}
            {activeTab === "tasks" && (
              <div>
                <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
                  {["all", "todo", "in-progress", "done"].map((f) => (
                    <button key={f} className={`filter-btn ${taskFilter === f ? "active" : ""}`} onClick={() => setTaskFilter(f)}>
                      {f === "all" ? `All (${tasks.length})` : f === "in-progress" ? "In progress" : f.charAt(0).toUpperCase() + f.slice(1)}
                    </button>
                  ))}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {filteredTasks.map((task, i) => (
                    <div key={task.id} className="task-card" style={{ background: "#14141C", border: `1px solid ${task.status === "done" ? "#1A3A2A" : "#1E1E2A"}`, borderRadius: 10, padding: "12px 16px", transition: "all 0.2s", animation: `slideIn 0.25s ease ${i * 0.04}s both`, opacity: task.status === "done" ? 0.65 : 1 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                            <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 20, background: "#1E1E2A", color: "#9090A8" }}>{task.category}</span>
                            <span style={{ fontSize: 11, color: "#6B6B80" }}>~{task.estimatedMinutes}min</span>
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 500, color: task.status === "done" ? "#4B4B60" : "#E8E8F0", textDecoration: task.status === "done" ? "line-through" : "none", marginBottom: 4 }}>{task.title}</div>
                          <div style={{ fontSize: 12, color: "#6B6B80" }}>{task.description}</div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
                          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 12, color: priorityColor(task.priority), border: `1px solid ${priorityColor(task.priority)}40`, background: `${priorityColor(task.priority)}15` }}>{task.priority}</span>
                          <button className="status-cycle" onClick={() => toggleStatus(task.id)} style={{ color: statusColor(task.status), border: `1px solid ${statusColor(task.status)}40`, background: `${statusColor(task.status)}15` }}>
                            {task.status === "todo" ? "▷ Start" : task.status === "in-progress" ? "✓ Done" : "↺ Reset"}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* REMINDERS */}
            {activeTab === "reminders" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {todayReminders.length === 0 ? (
                  <div style={{ color: "#4B4B60", fontSize: 14, textAlign: "center", padding: "2rem 0" }}>No reminders for today</div>
                ) : todayReminders.map((r, i) => {
                  const task = tasks.find((t) => t.id === r.taskId);
                  const typeColors = { start: "#7C3AED", deadline: "#EF4444", followup: "#D97706" };
                  const col = typeColors[r.type] || "#9090A8";
                  return (
                    <div key={i} className="insight-card" style={{ background: "#14141C", border: `1px solid ${col}30`, borderLeft: `3px solid ${col}`, borderRadius: 10, padding: "12px 16px", animationDelay: `${i * 0.06}s` }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 16 }}>🔔</span>
                          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 12, background: `${col}20`, color: col }}>{r.type}</span>
                        </div>
                        <span style={{ fontSize: 12, fontFamily: "DM Mono, monospace", color: "#6B6B80" }}>{formatTime(r.triggerTime)}</span>
                      </div>
                      <div style={{ fontSize: 13, color: "#C0C0D0", marginBottom: 4 }}>{r.message}</div>
                      {task && <div style={{ fontSize: 11, color: "#6B6B80" }}>→ {task.title}</div>}
                    </div>
                  );
                })}
              </div>
            )}

            {/* INSIGHTS */}
            {activeTab === "insights" && insights && (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 16 }}>
                  {[
                    ["Total Time", `${insights.totalMinutes || tasks.reduce((s,t)=>s+t.estimatedMinutes,0)}min`, "#7C3AED"],
                    ["Focus Score", `${insights.focusScore}/100`, "#0891B2"],
                    ["Tasks", `${tasks.length} planned`, "#059669"],
                  ].map(([label, value, color]) => (
                    <div key={label} style={{ background: "#14141C", border: `1px solid #1E1E2A`, borderRadius: 10, padding: "12px 14px" }}>
                      <div style={{ fontSize: 11, color: "#6B6B80", marginBottom: 4 }}>{label}</div>
                      <div style={{ fontSize: 22, fontWeight: 600, color }}>{value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 12, color: "#A78BFA", background: "#7C3AED15", border: "1px solid #7C3AED30", borderRadius: 8, padding: "10px 14px", marginBottom: 14 }}>
                  🧠 {insights.suggestion}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {(insights.insights || []).map((ins, i) => {
                    const typeStyle = { tip: { icon: "💡", color: "#0891B2" }, warning: { icon: "⚠️", color: "#D97706" }, optimization: { icon: "⚡", color: "#7C3AED" } };
                    const s = typeStyle[ins.type] || typeStyle.tip;
                    return (
                      <div key={i} className="insight-card" style={{ background: "#14141C", border: `1px solid ${s.color}25`, borderRadius: 10, padding: "12px 14px", display: "flex", gap: 10, alignItems: "flex-start", animationDelay: `${i * 0.07}s` }}>
                        <span style={{ fontSize: 16, flexShrink: 0 }}>{s.icon}</span>
                        <div>
                          <div style={{ fontSize: 11, color: s.color, marginBottom: 3, textTransform: "capitalize" }}>{ins.type}</div>
                          <div style={{ fontSize: 13, color: "#C0C0D0" }}>{ins.message}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* Agent descriptions when idle */}
        {phase === "idle" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
            {Object.entries(MCP_AGENTS).map(([key, ag]) => (
              <div key={key} style={{ background: "#14141C", border: "1px solid #1E1E2A", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 20 }}>{ag.icon}</span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: ag.color }}>{ag.name}</div>
                    <div style={{ fontSize: 10, color: "#4B4B60" }}>MCP Server · {key}</div>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: "#6B6B80", lineHeight: 1.5 }}>{ag.role}</div>
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
