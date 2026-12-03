// Change this URL to http://127.0.0.1:8000 when testing against local FastAPI.
const LEADERBOARD_API = "https://webwork-extension.onrender.com/leaderboard";
const MEMBER_KEY = "wwLeaderboardMember";
const QUEUE_PREFIX = "wwLeaderboardPending:";
const SYNC_ALARM = "wwLeaderboardSync";
let pendingOperation = Promise.resolve();


function serialized(operation) {
    const result = pendingOperation.then(operation);
    pendingOperation = result.catch(() => {});
    return result;
}

async function request(path, { method = "GET", body, token } = {}) {
    const headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(LEADERBOARD_API + path, {
        method, headers, body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const error = new Error(typeof data.detail === "string"
            ? data.detail : `Leaderboard request failed (${response.status}).`);
        error.status = response.status;
        throw error;
    }
    return response.status === 204 ? null : response.json();
}

function webworkPath(value) {
    const url = new URL(value || "about:blank");
    const parts = url.pathname.split("/").filter(Boolean);
    return url.origin === "https://webwork.elearning.ubc.ca" &&
        parts[0] === "webwork2" && parts.length >= 3 ? parts : null;
}

async function hashPath(parts) {
    const bytes = new TextEncoder().encode(JSON.stringify(parts.map(decodeURIComponent)));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function member() {
    return (await chrome.storage.local.get(MEMBER_KEY))[MEMBER_KEY];
}

async function syncActivity(current) {
    if (!current) return;
    const queued = await chrome.storage.local.get(null);
    const keys = Object.keys(queued).filter(key => key.startsWith(QUEUE_PREFIX));
    // Keep the latest snapshot on disk until the server acknowledges it.
    for (const key of keys) {
        await request("/activity", { method: "PUT", token: current.token, body: queued[key] });
        await chrome.storage.local.remove(key);
    }
}

async function handle(message, sender) {
    const current = await member();
    const extensionPage = sender.url === chrome.runtime.getURL("popup.html");
    const dockedPanel = sender.frameId === 0 &&
        sender.url?.startsWith("https://webwork.elearning.ubc.ca/webwork2/");
    if (message.type === "leaderboard:activity") {
        const path = webworkPath(sender.url);
        if (!current || current.id !== message.memberId ||
            sender.frameId !== 0 || path?.length !== 4 || !/^\d+$/.test(path[3])) return;
        const { session, milliseconds, attempts, completed } = message;
        if (typeof session !== "string" || !/^[0-9a-f-]{36}$/.test(session) ||
            !Number.isSafeInteger(milliseconds) || milliseconds < 0 || milliseconds > 2147483647 ||
            !Number.isSafeInteger(attempts) || attempts < 0 || attempts > 100000 ||
            typeof completed !== "boolean") return;

        const assignment = await hashPath(path.slice(1, 3));
        const question = await hashPath(path.slice(1, 4));
        const key = QUEUE_PREFIX + session;
        const previous = (await chrome.storage.local.get(key))[key];
        await chrome.storage.local.set({
            [key]: {
                assignment, question, session,
                milliseconds: Math.max(milliseconds, previous?.milliseconds ?? 0),
                attempts: Math.max(attempts, previous?.attempts ?? 0),
                completed: completed || Boolean(previous?.completed)
            }
        });
        if (!await chrome.alarms.get(SYNC_ALARM)) {
            await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 1 });
        }
        return;
    }

    // Only the toolbar popup and the top-level WeBWorK content script host leaderboard controls.
    if (!extensionPage && !dockedPanel) return;
    if (message.type === "leaderboard:status") return current?.username ?? null;
    if (message.type === "leaderboard:join") {
        if (current) return current.username;
        const registration = await request("/members", {
            method: "POST", body: { username: message.username }
        });
        await chrome.storage.local.set({
            [MEMBER_KEY]: { ...registration, id: crypto.randomUUID(), joinedAt: Date.now() }
        });
        return registration.username;
    }
    if (message.type === "leaderboard:leave" && current) {
        await request("/members/me", { method: "DELETE", token: current.token });
        const storage = await chrome.storage.local.get(null);
        const keys = Object.keys(storage).filter(key => key.startsWith(QUEUE_PREFIX));
        await chrome.storage.local.remove([MEMBER_KEY, ...keys]);
        await chrome.alarms.clear(SYNC_ALARM);
    }
    if (message.type === "leaderboard:standings" && current) {
        const path = webworkPath(dockedPanel ? sender.url : message.url);
        if (!path) return null;
        await syncActivity(current);
        const assignment = await hashPath(path.slice(1, 3));
        const data = await request(`/assignments/${assignment}`, { token: current.token });
        return { rows: data.rows, assignment: decodeURIComponent(path[2]) };
    }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (typeof message?.type !== "string" || !message.type.startsWith("leaderboard:")) return;
    serialized(() => handle(message, sender)).then(
        data => respond({ data }),
        error => respond({ error: error.message })
    );
    return true;
});

chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === SYNC_ALARM) {
        serialized(async () => syncActivity(await member())).catch(() => {
            // An offline server can be retried on the next alarm.
        });
    }
});
