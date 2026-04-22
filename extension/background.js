const BRIDGE = "http://localhost:9999";
const ALARM_NAME = "hourly-prompt";
// Notify at the top of each hour from 9:00 to 17:00 (covers 8–9 AM through 4–5 PM slots)
const ALARM_START_HOUR = 9;
const ALARM_END_HOUR = 17;

function minutesUntilNextHour() {
    const now = new Date();
    return 60 - now.getMinutes();
}

async function ensureAlarm() {
    const existing = await chrome.alarms.get(ALARM_NAME);
    if (!existing) {
        console.log("[L1 Cache] Alarm missing — creating it");
        chrome.alarms.create(ALARM_NAME, { delayInMinutes: minutesUntilNextHour(), periodInMinutes: 60 });
    } else {
        console.log(`[L1 Cache] Alarm exists, next fire: ${new Date(existing.scheduledTime).toISOString()}`);
    }
}

chrome.runtime.onInstalled.addListener(() => {
    console.log("[L1 Cache] Extension installed/updated — resetting alarm");
    chrome.alarms.clear(ALARM_NAME, () => {
        chrome.alarms.create(ALARM_NAME, { delayInMinutes: minutesUntilNextHour(), periodInMinutes: 60 });
    });
});

chrome.runtime.onStartup.addListener(() => {
    console.log("[L1 Cache] Browser started — ensuring alarm exists");
    ensureAlarm();
});

// Runs on every service worker startup (covers mid-session SW restarts)
ensureAlarm();

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== ALARM_NAME) return;
    const now = new Date();
    const hour = now.getHours();
    console.log(`[L1 Cache] Alarm fired at ${now.toISOString()}, hour=${hour}`);
    if (hour < ALARM_START_HOUR || hour > ALARM_END_HOUR) {
        console.log("[L1 Cache] Outside working hours — skipping notification");
        return;
    }
    chrome.notifications.create("hourly-prompt", {
        type: "basic",
        iconUrl: "icons/icon48.png",
        title: "L1 Cache — Log Your Hour",
        message: `What did you accomplish between ${hour - 1}:00 and ${hour}:00?`,
        priority: 2,
        requireInteraction: true
    }, (notifId) => {
        if (chrome.runtime.lastError) {
            console.error(`[L1 Cache] Notification failed: ${chrome.runtime.lastError.message}`);
        } else {
            console.log(`[L1 Cache] Notification created: ${notifId}`);
        }
    });
});

chrome.notifications.onClicked.addListener((notifId) => {
    if (notifId !== "hourly-prompt") return;
    console.log("[L1 Cache] Notification clicked, opening popup");
    chrome.action.openPopup();
    chrome.notifications.clear(notifId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "FETCH_LOGS") {
        const url = `${BRIDGE}/logs?date=${msg.date}`;
        console.log(`[L1 Cache] Fetching logs for ${msg.date}`);
        fetch(url)
            .then(r => r.json())
            .then(data => {
                console.log(`[L1 Cache] Fetched ${data.logs.length} entries for ${msg.date}`);
                sendResponse({ ok: true, data });
            })
            .catch(err => {
                console.error(`[L1 Cache] Bridge unreachable: ${err.message}`);
                sendResponse({ ok: false, error: err.message });
            });
        return true;
    }

    if (msg.type === "SAVE_LOG") {
        console.log(`[L1 Cache] Saving log for ${msg.date} [${msg.hour}:00]`);
        fetch(`${BRIDGE}/logs`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ date: msg.date, hour: msg.hour, activity: msg.activity })
        })
            .then(r => r.json())
            .then(data => {
                console.log(`[L1 Cache] Saved: ${JSON.stringify(data)}`);
                sendResponse({ ok: true, data });
            })
            .catch(err => {
                console.error(`[L1 Cache] Save failed: ${err.message}`);
                sendResponse({ ok: false, error: err.message });
            });
        return true;
    }

    if (msg.type === "UPDATE_LOG") {
        console.log(`[L1 Cache] Updating log id=${msg.id}`);
        fetch(`${BRIDGE}/logs/${msg.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activity: msg.activity })
        })
            .then(r => r.json())
            .then(data => {
                console.log(`[L1 Cache] Updated: ${JSON.stringify(data)}`);
                sendResponse({ ok: true, data });
            })
            .catch(err => {
                console.error(`[L1 Cache] Update failed: ${err.message}`);
                sendResponse({ ok: false, error: err.message });
            });
        return true;
    }

    if (msg.type === "DELETE_LOG") {
        console.log(`[L1 Cache] Deleting log id=${msg.id}`);
        fetch(`${BRIDGE}/logs/${msg.id}`, { method: "DELETE" })
            .then(r => r.json())
            .then(data => {
                console.log(`[L1 Cache] Deleted: ${JSON.stringify(data)}`);
                sendResponse({ ok: true, data });
            })
            .catch(err => {
                console.error(`[L1 Cache] Delete failed: ${err.message}`);
                sendResponse({ ok: false, error: err.message });
            });
        return true;
    }

    if (msg.type === "CHECK_BRIDGE") {
        fetch(`${BRIDGE}/health`)
            .then(r => r.json())
            .then(() => {
                console.log("[L1 Cache] Bridge is healthy");
                sendResponse({ ok: true });
            })
            .catch(err => {
                console.error(`[L1 Cache] Bridge down: ${err.message}`);
                sendResponse({ ok: false, error: err.message });
            });
        return true;
    }
});
