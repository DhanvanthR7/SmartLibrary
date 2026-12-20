const apiBase = import.meta.env.VITE_API_URL || "/api";
const cards = [...document.querySelectorAll("[data-check]")];
const container = document.querySelector(".status-checks");
const updated = document.querySelector("#status-time");
const refreshButton = document.querySelector("#status-refresh");

async function check(name, endpoint, successMessage) {
  const card = cards.find(item => item.dataset.check === name);
  if (!card) return;
  const message = card.querySelector("p");
  card.classList.remove("is-online", "is-offline");
  message.textContent = "Checking…";
  try {
    const response = await fetch(`${apiBase}${endpoint}`, { credentials: "omit", signal: AbortSignal.timeout(8000) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error("Service unavailable");
    card.classList.add("is-online");
    message.textContent = successMessage;
  } catch {
    card.classList.add("is-offline");
    message.textContent = "Could not connect. Please try again later.";
  }
}

async function refresh() {
  container?.setAttribute("aria-busy", "true");
  refreshButton?.setAttribute("disabled", "");
  await Promise.all([
    check("app", "/health", "The website API is responding."),
    check("database", "/db-health", "The library database is connected.")
  ]);
  if (updated) {
    const now = new Date();
    updated.dateTime = now.toISOString();
    updated.textContent = now.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  }
  container?.setAttribute("aria-busy", "false");
  refreshButton?.removeAttribute("disabled");
}

refreshButton?.addEventListener("click", refresh);
refresh();
