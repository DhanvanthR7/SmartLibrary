const tokenKey = "smartlib_access_token";
const apiBase = import.meta.env.VITE_API_URL || "/api";
const page = document.body.dataset.page;
const publicInformationPages = new Set(["visit", "privacy", "terms", "status"]);
const publicInformationLinks = new Set(["/visit.html", "/privacy.html", "/terms.html", "/status.html"]);

async function hasValidSession() {
  const token = sessionStorage.getItem(tokenKey);
  if (!token) return false;

  try {
    const response = await fetch(`${apiBase}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "omit",
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) sessionStorage.removeItem(tokenKey);
    return response.ok;
  } catch {
    sessionStorage.removeItem(tokenKey);
    return false;
  }
}

if (page !== "home") document.documentElement.classList.add("checking-session");

const loggedIn = await hasValidSession();

if (page !== "home" && !loggedIn && !publicInformationPages.has(page) && page !== "404") {
  window.location.replace("/");
} else {
  document.documentElement.classList.remove("checking-session");
}

if (page === "home" && !loggedIn) {
  document.querySelectorAll('a[href^="/"]').forEach(link => {
    const path = new URL(link.href, window.location.href).pathname;
    if (path !== "/portal.html" && path !== "/" && !publicInformationLinks.has(path)) link.hidden = true;
  });

  let activeTime = 0;
  let activeSince = 0;
  let timer;

  function leaveSite() {
    window.location.replace("about:blank");
  }

  function showLoginPrompt() {
    activeSince = 0;
    const dialog = document.createElement("dialog");
    dialog.className = "login-prompt";
    dialog.setAttribute("aria-labelledby", "login-prompt-title");
    dialog.innerHTML = `
      <h2 id="login-prompt-title">Sign in to continue</h2>
      <p>Sign in to browse books and use your library account.</p>
      <a class="button button-dark" href="/portal.html">Go to sign in <span aria-hidden="true">→</span></a>
      <button class="leave-site" type="button">Leave site</button>
    `;
    document.body.append(dialog);
    dialog.querySelector(".leave-site").addEventListener("click", leaveSite);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      leaveSite();
    });
    dialog.showModal();
  }

  function pauseTimer() {
    if (!activeSince) return;
    activeTime += Date.now() - activeSince;
    activeSince = 0;
    clearTimeout(timer);
  }

  function resumeTimer() {
    if (activeSince || document.hidden || !document.hasFocus()) return;
    activeSince = Date.now();
    timer = setTimeout(showLoginPrompt, Math.max(0, 10000 - activeTime));
  }

  window.addEventListener("focus", resumeTimer);
  window.addEventListener("blur", pauseTimer);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseTimer();
    else resumeTimer();
  });
  resumeTimer();
}

const menuButton = document.querySelector(".menu-toggle");
const primaryNav = document.querySelector(".primary-nav");

if (menuButton && primaryNav) {
  menuButton.addEventListener("click", () => {
    const isOpen = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
    primaryNav.classList.toggle("is-open", !isOpen);
  });

  primaryNav.addEventListener("click", event => {
    if (event.target.closest("a")) {
      menuButton.setAttribute("aria-expanded", "false");
      primaryNav.classList.remove("is-open");
    }
  });
}

document.querySelectorAll("[data-year]").forEach(node => {
  node.textContent = String(new Date().getFullYear());
});

document.querySelectorAll(".primary-nav a").forEach(link => {
  const destination = new URL(link.href, window.location.href).pathname;
  const current = {
    home: "/",
    collection: "/collection.html",
    services: "/services.html",
    about: "/about.html",
    visit: "/visit.html"
  }[page];
  if (destination === current) link.setAttribute("aria-current", "page");
});

const searchInput = document.querySelector("#book-search");
const categorySelect = document.querySelector("#book-category");
const resultCount = document.querySelector("#result-count");
const noResults = document.querySelector("#no-results");
const collectionCards = [...document.querySelectorAll(".collection-book")];

function filterCollection() {
  if (!searchInput || !categorySelect || !resultCount) return;
  const query = searchInput.value.trim().toLocaleLowerCase();
  const category = categorySelect.value;
  let visible = 0;

  collectionCards.forEach(card => {
    const matchesText = card.dataset.title.toLocaleLowerCase().includes(query);
    const matchesCategory = category === "all" || card.dataset.category === category;
    const show = matchesText && matchesCategory;
    card.hidden = !show;
    if (show) visible += 1;
  });

  resultCount.textContent = `Showing ${visible} ${visible === 1 ? "book" : "books"}`;
  if (noResults) noResults.hidden = visible !== 0;
}

searchInput?.addEventListener("input", filterCollection);
categorySelect?.addEventListener("change", filterCollection);

document.querySelectorAll(".collection-cover img, .book img").forEach(image => {
  image.addEventListener("error", () => {
    image.closest(".collection-cover, .book")?.classList.add("image-unavailable");
  }, { once: true });
});
