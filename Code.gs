// ─── MAIN ENTRY POINT ────────────────────────────────────────────────────────
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const expSheet = ss.getSheetByName("Expenses");
    const salSheet = ss.getSheetByName("Salary");
    const action = e.parameter.action || "";

    // ── Get all expenses ──────────────────────────────────────────────────
    if (action === "get") {
      return jsonOut(expSheet.getDataRange().getValues());
    }

    // ── Get expenses for one month only ───────────────────────────────────
    if (action === "getByMonth") {
      const month = String(e.parameter.month || "").trim();
      const allRows = expSheet.getDataRange().getValues();
      const headers = allRows[0];
      const filtered = allRows
        .slice(1)
        .filter((row) => String(row[2]).trim() === month);
      return jsonOut(filtered);
    }

    // ── Get all salary rows ───────────────────────────────────────────────
    if (action === "getSalary") {
      return jsonOut(salSheet.getDataRange().getValues());
    }

    // ── Set salary ────────────────────────────────────────────────────────
    if (action === "setSalary") {
      const month = String(e.parameter.month || "").trim();
      const salary = parseFloat(e.parameter.salary || "0");
      if (!month || isNaN(salary))
        return textOut("ERROR: missing month or salary");
      upsertSalary(salSheet, month, salary);
      recalcMonth(expSheet, salSheet, ss.getSheetByName("Summary"), month);
      return textOut("OK");
    }

    // ── Delete an expense ─────────────────────────────────────────────────
    if (action === "delete") {
      const id = String(e.parameter.id || "").trim();
      if (!id) return textOut("ERROR: missing id");
      const data = expSheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]).trim() === id) {
          const month = String(data[i][2]).trim();
          expSheet.deleteRow(i + 1);
          recalcMonth(expSheet, salSheet, ss.getSheetByName("Summary"), month);
          return textOut("Deleted");
        }
      }
      return textOut("NotFound");
    }

    // ── Add an expense (only when action === "add") ───────────────────────
    if (action === "add") {
      const id = String(e.parameter.id || Date.now()).trim();
      const date = String(e.parameter.date || "").trim();
      const month = String(e.parameter.month || "").trim();
      const category = String(e.parameter.category || "").trim();
      const description = String(e.parameter.description || "").trim();
      const amount = parseFloat(e.parameter.amount || "0");

      if (!date || !month || !category || isNaN(amount)) {
        return textOut("ERROR: missing fields");
      }

      expSheet.appendRow([id, date, month, category, description, amount]);
      recalcMonth(expSheet, salSheet, ss.getSheetByName("Summary"), month);
      return textOut("Added");
    }

    return textOut("ERROR: unknown action");
  } catch (err) {
    return textOut("ERROR: " + err.message);
  }
}

// ─── HELPERS ────────────────────────────────────────────────────────────────
function jsonOut(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function textOut(msg) {
  return ContentService.createTextOutput(msg).setMimeType(
    ContentService.MimeType.TEXT,
  );
}

function upsertSalary(salSheet, month, salary) {
  const data = salSheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === month) {
      salSheet.getRange(i + 1, 2).setValue(salary);
      return;
    }
  }
  salSheet.appendRow([month, salary]);
}

// ─── RECALC SUMMARY ─────────────────────────────────────────────────────────
// Mirrors JS dashboard logic exactly:
//   Received       → ignored
//   Sweetie Saving → counts as expense + adds to sweetieSave
//   Sweetie Borrow → NOT an expense, subtracts from sweetieSave for balance
//   everything else → counts as expense
function recalcMonth(expSheet, salSheet, sumSheet, month) {
  const allData = expSheet.getDataRange().getValues();
  let totalExp = 0,
    sweetSave = 0,
    sweetBorrow = 0;

  for (let i = 1; i < allData.length; i++) {
    if (String(allData[i][2]).trim() !== month) continue;
    const cat = String(allData[i][3]).trim();
    const amt = parseFloat(allData[i][5]) || 0;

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
  }

  const sweetBal = sweetSave - sweetBorrow;

  let salary = 0;
  const salData = salSheet.getDataRange().getValues();
  for (let i = 1; i < salData.length; i++) {
    if (String(salData[i][0]).trim() === month) {
      salary = parseFloat(salData[i][1]) || 0;
      break;
    }
  }

  const remaining = salary - totalExp;

  // Remove all existing rows for this month in summary (bottom-up)
  const sumData = sumSheet.getDataRange().getValues();
  const toDelete = [];
  for (let i = 1; i < sumData.length; i++) {
    if (String(sumData[i][0]).trim() === month) toDelete.push(i + 1);
  }
  for (let i = toDelete.length - 1; i >= 0; i--) {
    sumSheet.deleteRow(toDelete[i]);
  }

  // Write one clean row: Month | Total Expenses | Remaining | Sweetie Balance | Salary
  sumSheet.appendRow([month, totalExp, remaining, sweetBal, salary]);
}
