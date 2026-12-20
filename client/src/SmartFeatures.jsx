import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

const API = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "smartlib_access_token";
const SEMESTER_START = (() => {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth() < 6 ? 0 : 6, 1);
})();

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = window.sessionStorage.getItem(TOKEN_KEY);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API}${path}`, { ...options, headers, credentials: "omit" });
}

function Cover({ book, small = false }) {
  return (
    <div className={small ? "smart-cover smart-cover-small" : "smart-cover"}>
      {book.cover_image ? (
        <img src={book.cover_image} alt={`${book.title} cover`} loading="lazy" />
      ) : (
        <span aria-hidden="true">📚</span>
      )}
    </div>
  );
}

export function LiveBookSearch({ books, onSelect }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [liveResults, setLiveResults] = useState([]);
  const input = useRef(null);

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    const searchTerm = query.trim();
    if (!open || !searchTerm) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await request(`/books?search=${encodeURIComponent(searchTerm)}`);
        const data = await response.json();
        if (!cancelled && response.ok && data.success) setLiveResults({ query: searchTerm, books: data.books || [] });
      } catch { if (!cancelled) setLiveResults({ query: searchTerm, books: [] }); }
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [open, query]);

  const searchTerm = query.trim();
  const matches = searchTerm
    ? (liveResults.query === searchTerm ? liveResults.books.slice(0, 8) : [])
    : books.slice(0, 6);
  const close = () => { setQuery(""); setOpen(false); };

  return (
    <>
      <button className="smart-search-trigger" onClick={() => { setQuery(""); setOpen(true); }} aria-label="Search books">
        <span>⌕</span> Search books <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <div className="smart-search-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
          <section className="smart-search-panel" role="dialog" aria-modal="true" aria-label="Search the catalogue">
            <label htmlFor="smart-live-search">Find a book</label>
            <input ref={input} id="smart-live-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Title, author, category or ISBN…" />
            <div className="smart-search-results">
              {matches.map(book => {
                const available = Number(book.available_copies) > 0 || ["digital", "both"].includes(book.book_type);
                return (
                  <button key={book.id} className="smart-search-result" onClick={() => { onSelect(book); close(); }}>
                    <Cover book={book} small />
                    <span className="smart-search-copy"><strong>{book.title}</strong><small>{book.author}</small></span>
                    <span className={`availability-pill ${available ? "is-available" : "is-checked-out"}`}>{available ? "Available" : "Checked out"}</span>
                  </button>
                );
              })}
              {matches.length === 0 && <p className="smart-feature-empty">No matching books. Try a title or author.</p>}
            </div>
            <p className="smart-search-hint">Press Esc to close</p>
          </section>
        </div>
      )}
    </>
  );
}

export function FeaturedShelves({ onSelect }) {
  const [featured, setFeatured] = useState({ trending: [], justAdded: [] });
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    request("/books/featured").then(response => response.json().then(data => {
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load shelves.");
      if (!cancelled) setFeatured(data);
    })).catch(reason => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);

  function shelf(title, books, label) {
    if (!books.length) return null;
    return (
      <section className="smart-shelf">
        <div className="smart-shelf-heading"><div><span>{label}</span><h2>{title}</h2></div><p>Explore the collection →</p></div>
        <div className="smart-shelf-row">
          {books.map(book => (
            <button key={book.id} className="smart-shelf-book" onClick={() => onSelect(book)}>
              <Cover book={book} />
              <strong>{book.title}</strong><small>{book.author}</small>
              <span className={`availability-pill ${Number(book.available_copies) > 0 ? "is-available" : "is-checked-out"}`}>{Number(book.available_copies) > 0 ? "Available" : "Checked out"}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (error) return <p className="smart-feature-note">Book shelves are unavailable right now.</p>;
  return <div className="smart-feature-shelves">{shelf("Trending Now", featured.trending || [], "THIS MONTH")}{shelf("Just Added", featured.justAdded || [], "FRESH ON THE SHELVES")}</div>;
}

export function ReadingGoal({ loans }) {
  const completed = loans.filter(loan => loan.status === "returned" && new Date(loan.return_date || loan.issue_date) >= SEMESTER_START);
  const goal = 10;
  const progress = Math.min(100, Math.round(completed.length / goal * 100));
  const earlyReturns = completed.filter(loan => loan.due_date && loan.return_date && new Date(loan.return_date) <= new Date(loan.due_date)).length;
  const badges = [
    { title: "First Chapter", description: "Return your first book", earned: completed.length >= 1 },
    { title: "Early Bird", description: "Return a book on time", earned: earlyReturns >= 1 },
    { title: "Bookworm", description: "Read 10 books this semester", earned: completed.length >= 10 }
  ];
  return (
    <section className="reading-goal-card">
      <div className="goal-ring" style={{ "--goal-progress": `${progress}%` }}><span>{completed.length}<small> / {goal}</small></span></div>
      <div className="goal-copy"><span>YOUR SEMESTER GOAL</span><h2>{completed.length} of {goal} books read</h2><p>Returned books count toward this semester’s goal.</p></div>
      <div className="goal-badges">{badges.map(badge => <span key={badge.title} className={badge.earned ? "goal-badge earned" : "goal-badge"} title={badge.description}>{badge.earned ? "✦" : "◇"} {badge.title}</span>)}</div>
    </section>
  );
}

const NATURAL_HINTS = {
  "sci-fi": ["science fiction", "sci-fi", "space", "dystopia", "fantasy"],
  "sci fi": ["science fiction", "sci-fi", "space", "dystopia", "fantasy"],
  "productivity": ["productivity", "habits", "self help", "business"],
  "habits": ["habits", "productivity", "self help", "business"],
  "beginner": ["beginner", "introduction", "basics", "guide"]
};

export function NaturalBookFinder({ books, onSelect }) {
  const [prompt, setPrompt] = useState("");
  const [results, setResults] = useState([]);
  function findBooks(event) {
    event.preventDefault();
    const query = prompt.toLowerCase();
    const expanded = new Set(query.split(/[^a-z0-9-]+/).filter(word => word.length > 2));
    for (const [hint, terms] of Object.entries(NATURAL_HINTS)) if (query.includes(hint)) terms.forEach(term => expanded.add(term));
    const ranked = books.map(book => {
      const text = `${book.title} ${book.author} ${book.category || ""} ${book.description || ""}`.toLowerCase();
      let score = 0;
      for (const word of expanded) if (text.includes(word)) score += text.includes(book.title.toLowerCase()) ? 2 : 1;
      if (/short|quick|brief/.test(query) && Number(book.page_count) > 0 && Number(book.page_count) <= 250) score += 2;
      if (/short|quick|brief/.test(query) && Number(book.page_count) > 250) score -= 1;
      return { book, score };
    }).filter(result => result.score > 0).sort((a, b) => b.score - a.score || Number(b.book.available_copies) - Number(a.book.available_copies)).slice(0, 4).map(result => result.book);
    setResults(ranked);
  }
  return (
    <section className="natural-finder">
      <div><span>NEED A PLACE TO START?</span><h2>Tell us what you feel like reading</h2><p>Describe a topic, mood, or reading level.</p></div>
      <form onSubmit={findBooks}><input value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="A short sci-fi book for beginners…" required /><button type="submit">Find books</button></form>
      {results.length > 0 && <div className="finder-results">{results.map(book => <button key={book.id} onClick={() => onSelect(book)}><Cover book={book} small /><span><strong>{book.title}</strong><small>{book.author}</small></span></button>)}</div>}
      {prompt && results.length === 0 && <p className="smart-feature-note">Describe a topic or title from the current catalogue to get suggestions.</p>}
      <p className="smart-feature-footnote">Suggestions use the library catalogue and book descriptions.</p>
    </section>
  );
}

export function ThemeButton({ theme, onToggle }) {
  return <button className="theme-toggle" onClick={onToggle} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>{theme === "dark" ? "☀ Light" : "☾ Dark"}</button>;
}

export function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const unread = notifications.filter(item => !item.is_read).length;

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      request("/notifications")
        .then(response => response.json().then(data => ({ response, data })))
        .then(({ response, data }) => {
          if (!cancelled && response.ok && data.success) setNotifications(data.notifications || []);
        })
        .catch(() => { /* The next refresh can retry. */ });
    };
    load();
    const timer = window.setInterval(load, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  async function markRead(item) {
    if (Number(item.id) > 0 && !item.is_read) {
      await request(`/notifications/${item.id}/read`, { method: "PATCH" });
      setNotifications(previous => previous.map(note => note.id === item.id ? { ...note, is_read: true } : note));
    }
  }

  return (
    <div className="notification-wrap">
      <button className="notification-bell" aria-label={`Notifications, ${unread} unread`} onClick={() => setOpen(value => !value)}>♢{unread > 0 && <span>{unread > 9 ? "9+" : unread}</span>}</button>
      {open && <div className="notification-popover"><div className="notification-heading"><strong>Notifications</strong><button onClick={load}>Refresh</button></div>
        {notifications.length ? notifications.map(item => <button key={item.id} className={`notification-item ${item.is_read ? "read" : ""}`} onClick={() => markRead(item)}><strong>{item.title}</strong><span>{item.message}</span><small>{new Date(item.created_at).toLocaleString("en-IN")}</small></button>) : <p className="smart-feature-empty">You’re all caught up.</p>}
      </div>}
    </div>
  );
}

export function BookPreviewDrawer({ book, books, existingLoan, busy, feedback, onClose, onRequest, onWaitlist, onSelect }) {
  const recommendations = books
    .filter(item => String(item.id) !== String(book.id) && item.category && item.category === book.category)
    .slice(0, 4);
  const canBorrow = ["physical", "both"].includes(book.book_type) && Number(book.available_copies) > 0;
  return (
    <div className="modal-overlay drawer-overlay" onClick={onClose}>
      <section className="book-modal book-preview-drawer" role="dialog" aria-modal="true" aria-labelledby="book-modal-title" onClick={event => event.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close book preview">×</button>
        <Cover book={book} />
        <span className="book-category">{book.category || "General"}</span>
        <h2 id="book-modal-title">{book.title}</h2>
        <p>Written by {book.author}</p>
        <div className="drawer-book-facts">
          <span><small>Pages</small><strong>{book.page_count || "Not listed"}</strong></span>
          <span><small>Shelf</small><strong>{book.shelf_location || "Ask at the desk"}</strong></span>
          <span><small>Available</small><strong>{book.available_copies ?? 0} / {book.total_copies ?? 0}</strong></span>
        </div>
        <div className="modal-description"><h3>About this book</h3><p>{book.description || "No description available yet."}</p></div>
        {existingLoan ? <button className="modal-done" disabled>{existingLoan.status === "requested" ? "Request pending" : existingLoan.status === "approved" ? "Ready to issue" : existingLoan.status === "overdue" ? "Overdue" : "Currently borrowed"}</button> : canBorrow ? <button className="modal-done" onClick={() => onRequest(book)} disabled={busy}>{busy ? "Sending request…" : "Request this book"}</button> : ["physical", "both"].includes(book.book_type) ? <button className="modal-done" onClick={() => onWaitlist(book)} disabled={busy}>{busy ? "Joining waitlist…" : "Join the waitlist"}</button> : <button className="modal-done" disabled>Available as digital access</button>}
        {feedback && <p className={feedback.type === "success" ? "payment-success" : "request-error"}>{feedback.message}</p>}
        {recommendations.length > 0 && <div className="drawer-recommendations"><span>READERS ALSO BORROW</span><div>{recommendations.map(item => <button key={item.id} onClick={() => onSelect(item)}><Cover book={item} small /><strong>{item.title}</strong><small>{item.author}</small></button>)}</div></div>}
      </section>
    </div>
  );
}

export function DigitalLibraryCard() {
  const [card, setCard] = useState(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    request("/auth/library-card").then(response => response.json().then(data => {
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load your library card.");
      if (!cancelled) setCard(data.card);
      return QRCode.toDataURL(data.card.token, { width: 200, margin: 1, color: { dark: "#173a31", light: "#fffefa" } });
    })).then(url => { if (!cancelled) setQr(url); }).catch(reason => { if (!cancelled) setError(reason.message); });
    return () => { cancelled = true; };
  }, []);
  return (
    <section className="digital-library-card">
      <div className="library-card-top"><span>SMARTLIB · STUDENT ID</span><span>▣</span></div>
      <div className="library-card-body"><div><p>MEMBER</p><h3>{card?.fullName || "Loading card…"}</h3><span>{card?.email || ""}</span><small>Library member · {card?.id ? `ID ${card.id}` : ""}</small></div>{qr ? <img src={qr} alt="Your secure SmartLib library card QR code" /> : <div className="library-card-qr-placeholder">{error ? "Card unavailable" : "Preparing QR…"}</div>}</div>
      <p className="library-card-note">Show this card at the desk for book issue and return.</p>
    </section>
  );
}

export function FinePaymentPanel({ fineBalance, onSubmitted }) {
  const [config, setConfig] = useState(null);
  const [qrState, setQrState] = useState({ key: "", value: "" });
  const [transactionId, setTransactionId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [payments, setPayments] = useState([]);
  const qrKey = `${config?.upiId || ""}:${Number(fineBalance) || 0}`;
  const qr = qrState.key === qrKey ? qrState.value : "";

  useEffect(() => {
    request("/payments/config").then(response => response.json()).then(setConfig).catch(() => setConfig({ configured: false }));
    request("/payments/mine").then(response => response.json()).then(data => { if (data.success) setPayments(data.payments || []); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!config?.upiId || !fineBalance || fineBalance <= 0) return;
    const intent = new URLSearchParams({ pa: config.upiId, pn: "SmartLib Library", am: Number(fineBalance).toFixed(2), cu: "INR", tn: "Library fine" });
    let cancelled = false;
    QRCode.toDataURL(`upi://pay?${intent}`, { width: 220, margin: 1, color: { dark: "#173a31", light: "#fffefa" } })
      .then(value => { if (!cancelled) setQrState({ key: qrKey, value }); })
      .catch(() => { if (!cancelled) setQrState({ key: qrKey, value: "" }); });
    return () => { cancelled = true; };
  }, [config, fineBalance, qrKey]);

  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const response = await request("/payments/fine-submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not submit the transaction reference.");
      setMessage(data.message); setTransactionId(""); setPayments(previous => [data.payment, ...previous]); onSubmitted?.();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="fine-payment-card"><div><span>FINE PAYMENT</span><h2>₹{Number(fineBalance || 0).toFixed(2)} outstanding</h2><p>Pay by UPI, then send the transaction reference for library staff to verify.</p></div>
      {fineBalance > 0 && (config?.configured && qr ? <div className="fine-payment-flow"><img src={qr} alt="UPI payment QR code" /><div><strong>Pay to {config.upiId}</strong><form onSubmit={submit}><label htmlFor="fine-transaction-ref">UPI transaction reference</label><input id="fine-transaction-ref" value={transactionId} onChange={event => setTransactionId(event.target.value)} placeholder="e.g. 123456789012" required /><button disabled={busy}>{busy ? "Sending…" : "Submit for verification"}</button></form></div></div> : <p className="payment-setup-note">UPI payments are waiting for the library’s receiving UPI ID to be configured.</p>)}
      {message && <p className="payment-success">{message}</p>}{error && <p className="request-error">{error}</p>}
      {payments.length > 0 && <div className="payment-history"><strong>Recent submissions</strong>{payments.slice(0, 3).map(payment => <p key={payment.id}>₹{Number(payment.amount).toFixed(2)} · {payment.status} · {payment.transaction_id}</p>)}</div>}
    </section>
  );
}

export function BookCardScanner({ onLoanAction }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [scanning, setScanning] = useState(false);
  const [student, setStudent] = useState(null);
  const [loans, setLoans] = useState([]);
  const [message, setMessage] = useState("");

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setScanning(false);
  }

  useEffect(() => () => streamRef.current?.getTracks().forEach(track => track.stop()), []);

  async function scan() {
    setMessage(""); setStudent(null); setLoans([]);
    if (!("BarcodeDetector" in window)) { setMessage("QR scanning is not supported in this browser. Open SmartLib in Chrome or Edge."); return; }
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      videoRef.current.srcObject = streamRef.current;
      await videoRef.current.play();
      setScanning(true);
      const look = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length) {
            stopCamera();
            const response = await request("/loans/scan-card", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cardToken: codes[0].rawValue }) });
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Could not read this library card.");
            setStudent(data.student); setLoans(data.loans || []); return;
          }
        } catch (reason) { stopCamera(); setMessage(reason.message || "Camera scan failed."); return; }
        window.requestAnimationFrame(look);
      };
      window.requestAnimationFrame(look);
    } catch (reason) {
      stopCamera();
      setMessage(reason.name === "NotAllowedError" ? "Allow camera access to scan a student card." : "Could not start the camera. Check that a camera is available.");
    }
  }

  return (
    <section className="card-scanner">
      <div className="scanner-heading"><div><span>DESK TOOLS</span><h2>Issue or return by student card</h2><p>Scan the student’s SmartLib card to find ready requests and active loans.</p></div><button onClick={scan} disabled={scanning}>{scanning ? "Scanning…" : "Open camera scanner"}</button></div>
      <video ref={videoRef} className={scanning ? "scanner-video visible" : "scanner-video"} playsInline muted />
      {scanning && <button className="scanner-stop" onClick={stopCamera}>Stop camera</button>}
      {message && <p className="request-error">{message}</p>}
      {student && <div className="scanned-student"><h3>{student.full_name}</h3><p>{student.email}</p>{loans.length ? loans.map(loan => <div className="scanned-loan" key={loan.loan_id}><div><strong>{loan.book_title}</strong><small>{loan.copy_code} · due {loan.due_date ? new Date(loan.due_date).toLocaleDateString("en-IN") : "not issued"}</small></div><button onClick={() => { setStudent(null); setLoans([]); onLoanAction(loan.loan_id, loan.status === "approved" ? "issue" : "return"); }}>{loan.status === "approved" ? "Issue book" : "Mark returned"}</button></div>) : <p>No approved request or issued book for this student at this branch.</p>}</div>}
    </section>
  );
}

export function PendingFinePayments() {
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = () => request("/payments/pending")
    .then(response => response.json().then(data => ({ response, data })))
    .then(({ response, data }) => {
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load payments.");
      setPayments(data.payments || []);
      setError("");
    })
    .catch(reason => setError(reason.message));

  useEffect(() => { load(); }, []);

  async function review(id, action) {
    setBusyId(id);
    try {
      const response = await request(`/payments/${id}/review`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Could not review payment.");
      setPayments(previous => previous.filter(payment => payment.id !== id));
    } catch (reason) { setError(reason.message); }
    finally { setBusyId(null); }
  }

  return <section className="pending-payments"><div className="smart-shelf-heading"><div><span>LIBRARIAN DESK</span><h2>Fine payment checks</h2></div><button onClick={load}>Refresh</button></div>{error && <p className="request-error">{error}</p>}{payments.length ? payments.map(payment => <article key={payment.id}><div><strong>{payment.student_name}</strong><small>{payment.student_email} · ₹{Number(payment.amount).toFixed(2)} · Ref {payment.transaction_id}</small></div><div><button disabled={busyId === payment.id} onClick={() => review(payment.id, "approve")}>Verify</button><button className="payment-reject" disabled={busyId === payment.id} onClick={() => review(payment.id, "reject")}>Reject</button></div></article>) : !error && <p>No fine payments are waiting for review.</p>}</section>;
}
