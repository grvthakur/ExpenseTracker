// ─── CONFIG ───────────────────────────────────────────────────────────────────
const API_BASE =
  "https://script.google.com/macros/s/AKfycbw5kzoea2ZIWWnTHl0yHvQhDhd5zttFAKCCfWJvY3kUd79Na6RGVNwjG9FePExPDgs2/exec";
// Cache-buster: Apps Script CDN caches identical GET URLs.
function apiUrl(params) {
  return `${API_BASE}?${params}&_=${Date.now()}`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

let expenses = [];
let salaries = {};
let currentChart = null;

// ─── MONTH KEY ───────────────────────────────────────── ──────────────────────
function monthKey() {
  const m = parseInt(document.getElementById("monthSelect").value);
  const y = document.getElementById("yearSelect").value;
  return `${MONTHS[m]}-${String(y).slice(-2)}`;
}

// ─── TOAST ───────────────────────────────────────────────────────────────────
function toast(msg, err = false, duration = 3000) {
  const el = document.getElementById("toastMsg");
  el.textContent = msg;
  el.style.background = err ? "#f87171" : "#34d399";
  el.style.color = err ? "#fff" : "#0b0b10";
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), duration);
}

// ─── LOCAL STORAGE ───────────────────────────────────────────────────────────
function saveLocal() {
  try {
    localStorage.setItem("exp_v3", JSON.stringify(expenses));
    localStorage.setItem("sal_v3", JSON.stringify(salaries));
  } catch (e) {
    console.warn("localStorage write failed:", e);
  }
}
function loadLocal() {
  try {
    const e = localStorage.getItem("exp_v3");
    const s = localStorage.getItem("sal_v3");
    if (e) expenses = JSON.parse(e);
    if (s) salaries = JSON.parse(s);
  } catch (e) {
    expenses = [];
    salaries = {};
  }
}

// ─── STATUS BANNER ───────────────────────────────────────────────────────────
// Shows a persistent top banner when sheet writes are failing.
function setStatus(msg, type = "ok") {
  let banner = document.getElementById("statusBanner");
  if (!banner) return;
  if (!msg) {
    banner.style.display = "none";
    return;
  }
  banner.style.display = "block";
  banner.style.background =
    type === "error" ? "#f87171" : type === "warn" ? "#fbbf24" : "#34d399";
  banner.style.color = type === "error" ? "#fff" : "#0b0b10";
  banner.textContent = msg;
}

// ─── LOADING OVERLAY ─────────────────────────────────────────────────────────
function showLoading(msg = "Syncing…") {
  document.getElementById("loadingOverlay").style.display = "flex";
  document.getElementById("loadingMsg").textContent = msg;
}
function hideLoading() {
  document.getElementById("loadingOverlay").style.display = "none";
}

// ─── DATE PICKER ─────────────────────────────────────────────────────────────
// Format a JS Date as "YYYY-MM-DD" using LOCAL time (not UTC).
// toISOString() uses UTC — in India (UTC+5:30) June 1 local becomes
// May 31 UTC, causing the calendar to open one month behind.
function localDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

function lockDatePicker() {
  const m = parseInt(document.getElementById("monthSelect").value);
  const y = parseInt(document.getElementById("yearSelect").value);
  const inp = document.getElementById("expenseDate");
  const min = localDateStr(new Date(y, m, 1));
  const max = localDateStr(new Date(y, m + 1, 0));
  inp.min = min;
  inp.max = max;
  const today = localDateStr(new Date());
  // Always update: use today if in selected month, else first of month
  inp.value = today >= min && today <= max ? today : min;
}

// ─── RENDER ──────────────────────────────────────────────────────────────────
function render() {
  const key = monthKey();
  const rows = expenses.filter((e) => e.month === key);

  let totalExp = 0,
    sweetSave = 0,
    sweetBorrow = 0;
  rows.forEach(({ category: cat, amount: amt }) => {
    if (cat === "Received") {
      /* ignore */
    } else if (cat === "Sweetie Saving") {
      sweetSave += amt;
      totalExp += amt;
    } else if (cat === "Sweetie Borrow") {
      sweetBorrow += amt;
    } else {
      totalExp += amt;
    }
  });

  const salary = salaries[key] || 0;
  const remaining = salary - totalExp;
  const sweetBal = sweetSave - sweetBorrow;

  document.getElementById("statTotalExpenses").textContent =
    `₹${totalExp.toFixed(2)}`;
  document.getElementById("statSalary").textContent = salary
    ? `₹${salary.toFixed(2)}`
    : "—";
  document.getElementById("statRemaining").textContent =
    `₹${remaining.toFixed(2)}`;
  document.getElementById("statSweetie").textContent =
    `₹${sweetBal.toFixed(2)}`;

  const salDisplay = document.getElementById("salaryDisplay");
  const salGroup = document.getElementById("salaryEditGroup");
  const editBtn = document.getElementById("editSalaryBtn");
  if (salary) {
    salDisplay.textContent = `₹${salary.toFixed(2)}`;
    salGroup.style.display = "none";
    editBtn.style.display = "inline-flex";
  } else {
    salDisplay.textContent = "Not set";
    salGroup.style.display = "flex";
    editBtn.style.display = "none";
  }

  const tbody = document.getElementById("tableBody");
  const emptyEl = document.getElementById("emptyMessage");
  tbody.innerHTML = "";

  if (rows.length === 0) {
    emptyEl.style.display = "block";
    document.getElementById("rowCount").textContent = "0 entries";
    return;
  }
  emptyEl.style.display = "none";
  document.getElementById("rowCount").textContent = `${rows.length} entries`;

  [...rows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .forEach((exp) => {
      const tr = tbody.insertRow();
      tr.insertCell(0).textContent = exp.date;
      tr.insertCell(1).innerHTML =
        `<span style="background:#1c1c28;padding:2px 8px;border-radius:20px;font-size:0.7rem">${exp.category}</span>`;
      tr.insertCell(2).textContent = exp.description || "—";
      tr.insertCell(3).textContent = `₹${exp.amount.toFixed(2)}`;
      const btn = document.createElement("button");
      btn.textContent = "✕";
      btn.className = "delete-btn";
      btn.onclick = () => deleteEntry(exp.id);
      tr.insertCell(4).appendChild(btn);
    });
}

// ─── SHEET WRITE HELPER ──────────────────────────────────────────────────────
// Fire-and-forget: sends the write to Apps Script without waiting for or
// reading the response. Reasons:
//   1. Apps Script sometimes omits CORS headers → fetch() throws even when
//      the write succeeded — giving a false "cannot reach" error.
//   2. localStorage is the immediate source of truth; sync catches real failures.
// Errors are logged to console only — the sticky red banner is reserved for
// sync failures where you might be looking at wrong data.
function sheetWrite(url) {
  fetch(url, { mode: "no-cors" }).catch((err) => {
    console.warn("Sheet write fire-and-forget error (data likely saved):", err);
  });
}

// ─── ADD ENTRY ───────────────────────────────────────────────────────────────
function addEntry() {
  const date = document.getElementById("expenseDate").value;
  const cat = document.getElementById("expenseCategory").value;
  const desc = document.getElementById("expenseDesc").value.trim();
  const rawAmt = document.getElementById("expenseAmount").value;

  if (!date || !rawAmt) return toast("Date & amount required", true);
  const amount = parseFloat(rawAmt);
  if (isNaN(amount) || amount <= 0) return toast("Enter a valid amount", true);

  const entry = {
    id: Date.now().toString(),
    date,
    month: monthKey(),
    category: cat,
    description: desc,
    amount,
  };

  expenses.push(entry);
  saveLocal();
  render();
  toast("Entry added ✓");

  document.getElementById("expenseDesc").value = "";
  document.getElementById("expenseAmount").value = "";

  const url = apiUrl(
    `action=add&id=${entry.id}&date=${entry.date}&month=${enc(entry.month)}&category=${enc(entry.category)}&description=${enc(entry.description)}&amount=${entry.amount}`,
  );
  sheetWrite(url);
}

// ─── DELETE ENTRY ────────────────────────────────────────────────────────────
function deleteEntry(id) {
  expenses = expenses.filter((e) => e.id !== id);
  saveLocal();
  render();
  toast("Deleted ✓");
  sheetWrite(apiUrl(`action=delete&id=${id}`));
}

// ─── SALARY ──────────────────────────────────────────────────────────────────
function saveSalaryEntry() {
  const raw = document.getElementById("salaryInput").value;
  if (!raw) return toast("Enter salary amount", true);
  const amount = parseFloat(raw);
  if (isNaN(amount) || amount <= 0) return toast("Invalid amount", true);

  const key = monthKey();
  salaries[key] = amount;
  saveLocal();
  render();
  document.getElementById("salaryInput").value = "";
  toast("Salary saved ✓");

  sheetWrite(apiUrl(`action=setSalary&month=${enc(key)}&salary=${amount}`));
}

// ─── SYNC FROM SHEET ─────────────────────────────────────────────────────────
async function syncFromSheet(isManual = false, isInitial = false) {
  const key = monthKey();
  const btn = document.getElementById("syncBtn");

  if (isManual) {
    btn.textContent = "⏳ Syncing…";
    btn.disabled = true;
  }
  if (isInitial) showLoading("Loading your data from Google Sheet…");

  try {
    const [expRes, salRes] = await Promise.all([
      fetch(apiUrl(`action=getByMonth&month=${enc(key)}`)).then((r) =>
        r.json(),
      ),
      fetch(apiUrl(`action=getSalary`)).then((r) => r.json()),
    ]);

    // ── Validate expense response ─────────────────────────────────────────
    if (!Array.isArray(expRes)) {
      const msg = `Sync failed — sheet returned: ${JSON.stringify(expRes).slice(0, 100)}`;
      console.error(msg);
      setStatus("⚠️ " + msg, "error");
      if (isManual) toast("Sync failed — see red banner above", true);
      return; // KEEP local data intact
    }

    const fromSheet = expRes
      .map((row) => ({
        id: String(row[0] || ""),
        date: String(row[1] || ""),
        month: String(row[2] || ""),
        category: String(row[3] || ""),
        description: String(row[4] || ""),
        amount: parseFloat(row[5]) || 0,
      }))
      .filter((e) => e.id && e.date);

    // ── SAFETY GUARD: never silently wipe local data ──────────────────────
    // If the sheet returns 0 entries but we have local entries for this month,
    // it almost certainly means sheet writes are failing — NOT that the sheet
    // is genuinely empty. Show an error and keep local data.
    const localCount = expenses.filter((e) => e.month === key).length;
    if (fromSheet.length === 0 && localCount > 0) {
      const msg = `Sheet returned 0 entries for ${key} but local has ${localCount}. Sheet writes may be failing — check the red banner.`;
      console.warn(msg);
      setStatus(
        `⚠️ Sheet has no data for ${key} but UI has ${localCount} entries. Your entries are NOT saved to the sheet yet. Fix deployment settings, then sync again.`,
        "error",
      );
      if (isManual)
        toast(`⚠️ Sheet empty — kept ${localCount} local entries`, true, 5000);
      return; // KEEP local data, do NOT replace
    }

    // Sheet has data — it's the source of truth, replace this month
    expenses = [...expenses.filter((e) => e.month !== key), ...fromSheet];

    // Parse salaries
    if (Array.isArray(salRes) && salRes.length > 1) {
      salRes.slice(1).forEach((row) => {
        if (row[0]) salaries[String(row[0]).trim()] = parseFloat(row[1]) || 0;
      });
    }

    saveLocal();
    render();
    setStatus(""); // clear any prior error banner
    if (isManual) toast(`Synced ✓ — ${fromSheet.length} entries for ${key}`);
  } catch (err) {
    // Network-level failure (fetch threw — no response at all)
    console.error("Sync network error:", err);
    // Network errors are often transient — use a dismissing toast, not the sticky banner
    if (isManual) toast("⚠️ Sync failed — showing local data", true);
    if (isInitial)
      toast("⚠️ Could not reach sheet — showing cached data", true);
    render(); // Show whatever we have locally
  } finally {
    if (isManual) {
      btn.textContent = "🔄 Sync from Sheet";
      btn.disabled = false;
    }
    if (isInitial) hideLoading();
  }
}

// ─── SUMMARY MODAL ───────────────────────────────────────────────────────────
function showSummary() {
  const key = monthKey();
  const rows = expenses.filter((e) => e.month === key);
  const map = new Map();
  let totalExp = 0,
    sweetSave = 0,
    sweetBorrow = 0;

  rows.forEach(({ category: cat, amount: amt }) => {
    if (cat === "Received") {
      return;
    } else if (cat === "Sweetie Saving") {
      sweetSave += amt;
      totalExp += amt;
    } else if (cat === "Sweetie Borrow") {
      sweetBorrow += amt;
      return;
    } else {
      totalExp += amt;
    }
    map.set(cat, (map.get(cat) || 0) + amt);
  });

  const labels = [],
    data = [];
  map.forEach((v, k) => {
    if (v > 0) {
      labels.push(k);
      data.push(v);
    }
  });

  if (labels.length === 0) {
    toast("No expense data for this month", true);
    return;
  }

  const ctx = document.getElementById("summaryChart").getContext("2d");
  if (currentChart) currentChart.destroy();
  currentChart = new Chart(ctx, {
    type: "pie",
    data: {
      labels,
      datasets: [
        {
          data,
          backgroundColor: [
            "#a78bfa",
            "#34d399",
            "#f472b6",
            "#fbbf24",
            "#fb923c",
            "#60a5fa",
            "#c084fc",
            "#f87171",
            "#2dd4bf",
            "#818cf8",
          ],
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { position: "bottom" } },
    },
  });

  const sal = salaries[key] || 0;
  document.getElementById("modalLegend").innerHTML =
    `Total: <b>₹${totalExp.toFixed(2)}</b> &nbsp;|&nbsp; ` +
    `Remaining: <b>₹${(sal - totalExp).toFixed(2)}</b> &nbsp;|&nbsp; ` +
    `Sweetie: <b>₹${(sweetSave - sweetBorrow).toFixed(2)}</b>`;

  document.getElementById("summaryModal").style.display = "flex";
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function enc(v) {
  return encodeURIComponent(String(v));
}

// ─── INIT SELECTORS ──────────────────────────────────────────────────────────
function initSelectors() {
  const ms = document.getElementById("monthSelect");
  const ys = document.getElementById("yearSelect");
  MONTHS.forEach((m, i) => {
    const o = document.createElement("option");
    o.value = i;
    o.text = m;
    ms.appendChild(o);
  });
  for (let y = 2024; y <= 2035; y++) {
    const o = document.createElement("option");
    o.value = y;
    o.text = y;
    ys.appendChild(o);
  }
  const now = new Date();
  ms.value = now.getMonth();
  ys.value = now.getFullYear();
}

// ─── BOOT ────────────────────────────────────────────────────────────────────
window.addEventListener("DOMContentLoaded", async () => {
  initSelectors();
  lockDatePicker();
  loadLocal();
  render();

  document.getElementById("addBtn").addEventListener("click", addEntry);
  document
    .getElementById("saveSalaryBtn")
    .addEventListener("click", saveSalaryEntry);
  document.getElementById("editSalaryBtn").addEventListener("click", () => {
    document.getElementById("salaryEditGroup").style.display = "flex";
    document.getElementById("editSalaryBtn").style.display = "none";
  });
  document
    .getElementById("syncBtn")
    .addEventListener("click", () => syncFromSheet(true));
  document.getElementById("summaryBtn").addEventListener("click", showSummary);
  document.getElementById("closeModalBtn").addEventListener("click", () => {
    document.getElementById("summaryModal").style.display = "none";
  });
  window.addEventListener("click", (e) => {
    if (e.target === document.getElementById("summaryModal"))
      document.getElementById("summaryModal").style.display = "none";
  });
  document.getElementById("monthSelect").addEventListener("change", () => {
    lockDatePicker();
    render();
    syncFromSheet(false);
  });
  document.getElementById("yearSelect").addEventListener("change", () => {
    lockDatePicker();
    render();
    syncFromSheet(false);
  });

  await syncFromSheet(false, true);
  setInterval(() => syncFromSheet(false), 60000);
});
