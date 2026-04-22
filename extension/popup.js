const $ = id => document.getElementById(id);

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

let currentDate = todayStr();
let logs = [];
let editingId = null;

function formatHour(h) {
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:00 ${ampm}`;
}

function buildHourOptions() {
    const sel = $("hour-select");
    sel.innerHTML = "";
    for (let h = 0; h < 24; h++) {
        const opt = document.createElement("option");
        opt.value = h;
        opt.textContent = formatHour(h);
        sel.appendChild(opt);
    }
    sel.value = new Date().getHours();
}

function renderLogs() {
    const list = $("log-list");
    const currentHour = new Date().getHours();
    const isToday = currentDate === todayStr();

    if (logs.length === 0) {
        list.innerHTML = `<div class="empty-state">No entries for this day yet.<br>Log your first hour above.</div>`;
        $("entry-count").textContent = "0 entries";
        return;
    }

    list.innerHTML = logs.map(entry => {
        const isCurrent = isToday && entry.hour === currentHour;
        const isEditing = entry.id === editingId;
        return `
            <div class="log-entry${isCurrent ? " log-entry--current" : ""}${isEditing ? " log-entry--editing" : ""}" data-id="${entry.id}">
                <span class="log-hour">${formatHour(entry.hour)}</span>
                <span class="log-text">${escapeHtml(entry.activity)}</span>
                <div class="log-actions">
                    <button class="action-btn edit-btn" data-id="${entry.id}" title="Edit">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                        </svg>
                    </button>
                    <button class="action-btn delete-btn" data-id="${entry.id}" title="Delete">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                            <path d="M10 11v6"></path>
                            <path d="M14 11v6"></path>
                            <path d="M9 6V4h6v2"></path>
                        </svg>
                    </button>
                </div>
            </div>
        `;
    }).join("");

    $("entry-count").textContent = `${logs.length} ${logs.length === 1 ? "entry" : "entries"}`;

    list.querySelectorAll(".edit-btn").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            startEdit(parseInt(btn.dataset.id, 10));
        });
    });

    list.querySelectorAll(".delete-btn").forEach(btn => {
        btn.addEventListener("click", e => {
            e.stopPropagation();
            deleteEntry(parseInt(btn.dataset.id, 10));
        });
    });

    const editingEntry = list.querySelector(".log-entry--editing");
    if (editingEntry) {
        editingEntry.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else {
        const currentEntry = list.querySelector(".log-entry--current");
        if (currentEntry) {
            currentEntry.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else {
            list.scrollTop = list.scrollHeight;
        }
    }
}

function startEdit(id) {
    const entry = logs.find(e => e.id === id);
    if (!entry) return;

    console.log(`[popup] Starting edit for id=${id}`);
    editingId = id;

    $("activity-input").value = entry.activity;
    $("hour-select").value = entry.hour;
    $("hour-select").disabled = true;
    $("activity-input").focus();
    $("send-btn").title = "Update (Enter)";
    $("cancel-btn").style.display = "flex";

    renderLogs();
}

function cancelEdit() {
    console.log("[popup] Edit cancelled");
    editingId = null;
    $("activity-input").value = "";
    $("hour-select").value = new Date().getHours();
    $("hour-select").disabled = false;
    $("send-btn").title = "Save (Enter)";
    $("cancel-btn").style.display = "none";
    renderLogs();
}

function deleteEntry(id) {
    console.log(`[popup] Deleting id=${id}`);
    chrome.runtime.sendMessage({ type: "DELETE_LOG", id }, resp => {
        if (resp && resp.ok) {
            console.log(`[popup] Deleted id=${id}`);
            if (editingId === id) cancelEdit();
            fetchLogs(currentDate);
            showToast("Deleted");
        } else {
            console.error(`[popup] Delete failed: ${resp?.error}`);
            showToast("Delete failed — bridge unreachable");
            setBridgeStatus("error");
        }
    });
}

function escapeHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function showToast(msg) {
    const toast = $("toast");
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2200);
}

function setBridgeStatus(state) {
    const dot = $("bridge-status");
    dot.className = `dot dot--${state}`;
    dot.title = state === "ok" ? "Bridge connected" : state === "error" ? "Bridge unreachable — run bridge.py" : "Checking bridge...";
}

function fetchLogs(date) {
    console.log(`[popup] Fetching logs for ${date}`);
    chrome.runtime.sendMessage({ type: "FETCH_LOGS", date }, resp => {
        if (resp && resp.ok) {
            logs = resp.data.logs;
            console.log(`[popup] Received ${logs.length} logs`);
            renderLogs();
            setBridgeStatus("ok");
        } else {
            console.error(`[popup] Fetch failed: ${resp?.error}`);
            setBridgeStatus("error");
            showToast("Bridge unreachable — is bridge.py running?");
        }
    });
}

function submitEntry() {
    const activity = $("activity-input").value.trim();
    const hour = parseInt($("hour-select").value, 10);

    if (!activity) {
        $("activity-input").focus();
        return;
    }

    const btn = $("send-btn");
    btn.disabled = true;

    if (editingId !== null) {
        const id = editingId;
        console.log(`[popup] Updating id=${id}: ${activity.slice(0, 40)}`);
        chrome.runtime.sendMessage({ type: "UPDATE_LOG", id, activity }, resp => {
            btn.disabled = false;
            if (resp && resp.ok) {
                console.log(`[popup] Update successful for id=${id}`);
                cancelEdit();
                fetchLogs(currentDate);
                showToast("Updated");
            } else {
                console.error(`[popup] Update failed: ${resp?.error}`);
                showToast("Update failed — bridge unreachable");
                setBridgeStatus("error");
            }
        });
    } else {
        console.log(`[popup] Saving log for ${currentDate} [${hour}:00]: ${activity.slice(0, 40)}`);
        chrome.runtime.sendMessage({ type: "SAVE_LOG", date: currentDate, hour, activity }, resp => {
            btn.disabled = false;
            if (resp && resp.ok) {
                console.log("[popup] Save successful");
                $("activity-input").value = "";
                fetchLogs(currentDate);
                showToast("Saved");
            } else {
                console.error(`[popup] Save failed: ${resp?.error}`);
                showToast("Save failed — bridge unreachable");
                setBridgeStatus("error");
            }
        });
    }
}

function copyDay() {
    if (logs.length === 0) {
        showToast("Nothing to copy");
        return;
    }
    const lines = [`Activity log — ${currentDate}`, ""];
    logs.forEach(e => {
        lines.push(`[${formatHour(e.hour)}]  ${e.activity}`);
    });
    lines.push("");
    lines.push(`${logs.length} ${logs.length === 1 ? "entry" : "entries"}`);
    const text = lines.join("\n");
    console.log(`[popup] Copying ${logs.length} entries to clipboard`);
    navigator.clipboard.writeText(text).then(() => {
        showToast("Copied to clipboard");
    }).catch(err => {
        console.error(`[popup] Clipboard write failed: ${err.message}`);
        showToast("Clipboard write failed");
    });
}

function init() {
    buildHourOptions();

    const picker = $("date-picker");
    picker.value = currentDate;
    picker.max = todayStr();

    setBridgeStatus("checking");
    chrome.runtime.sendMessage({ type: "CHECK_BRIDGE" }, resp => {
        setBridgeStatus(resp?.ok ? "ok" : "error");
        console.log(`[popup] Bridge check: ${resp?.ok ? "ok" : "error"}`);
    });

    fetchLogs(currentDate);

    picker.addEventListener("change", () => {
        if (editingId !== null) cancelEdit();
        currentDate = picker.value;
        console.log(`[popup] Date changed to ${currentDate}`);
        fetchLogs(currentDate);
    });

    $("send-btn").addEventListener("click", submitEntry);

    $("cancel-btn").addEventListener("click", cancelEdit);

    $("activity-input").addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submitEntry();
        }
        if (e.key === "Escape" && editingId !== null) {
            cancelEdit();
        }
    });

    $("copy-btn").addEventListener("click", copyDay);

    $("activity-input").focus();
}

document.addEventListener("DOMContentLoaded", init);
