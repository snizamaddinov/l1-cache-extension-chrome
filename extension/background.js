const BRIDGE = "http://localhost:9999";
const ALARM_NAME = "hourly-prompt";

chrome.runtime.onInstalled.addListener(() => {
    console.log("[L1 Cache] Extension installed, setting up alarm");
    chrome.alarms.create(ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: 60
    });
});

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== ALARM_NAME) return;
    const now = new Date();
    console.log(`[L1 Cache] Alarm fired at ${now.toISOString()}`);
    chrome.notifications.create("hourly-prompt", {
        type: "basic",
        iconUrl: "icons/icon48.png",
        title: "L1 Cache — Log Your Hour",
        message: `What did you accomplish between ${now.getHours() - 1}:00 and ${now.getHours()}:00?`,
        priority: 2,
        requireInteraction: true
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
