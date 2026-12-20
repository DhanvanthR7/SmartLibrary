
import React, { useEffect, useState } from "react";
import "./App.css";
import AdminPanel from "./AdminPanel.jsx";
import {
  BookCardScanner,
  BookPreviewDrawer,
  DigitalLibraryCard,
  FeaturedShelves,
  FinePaymentPanel,
  LiveBookSearch,
  NaturalBookFinder,
  NotificationBell,
  PendingFinePayments,
  ReadingGoal,
  ThemeButton
} from "./SmartFeatures.jsx";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const TOKEN_KEY = "smartlib_access_token";
const LIBRARIAN_ROLES = ["librarian", "admin", "super_admin"];
const STUDENT_PAGE_FILES = {
  dashboard: "/dashboard.html",
  catalogue: "/catalogue.html",
  borrow: "/borrowings.html",
  profile: "/profile.html"
};
const STUDENT_PAGES = Object.keys(STUDENT_PAGE_FILES);

function getStudentPage() {
  const currentFile = window.location.pathname;
  return Object.entries(STUDENT_PAGE_FILES).find(([, file]) => file === currentFile)?.[0]
    || "dashboard";
}

function hasLibrarianAccess(user) {
  return Boolean(user && LIBRARIAN_ROLES.includes(user.role));
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = window.sessionStorage.getItem(TOKEN_KEY);

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "omit"
  });

  if (response.status === 401 && token) {
    window.sessionStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new Event("smartlib:unauthorized"));
  }

  return response;
}

// Safely read API responses
async function readResponse(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function BookCover({ book, variant = "" }) {
  const [failedImage, setFailedImage] = useState("");
  const image = book.cover_image;

  return (
    <div className={`book-cover ${variant}`.trim()} aria-label={`Cover for ${book.title}`}>
      {image && failedImage !== image ? (
        <img
          src={image}
          alt={`${book.title} book cover`}
          loading="lazy"
          decoding="async"
          onError={() => setFailedImage(image)}
        />
      ) : (
        <div className="cover-fallback" aria-hidden="true">
          <span className="cover-fallback-mark">S</span>
          <span className="cover-fallback-title">{book.title}</span>
          <span className="cover-fallback-author">{book.author}</span>
        </div>
      )}
    </div>
  );
}

function App() {
  // ==========================================
  // AUTHENTICATION
  // ==========================================

  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authStep, setAuthStep] = useState("login");
  const [accountType, setAccountType] = useState("student");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [otp, setOtp] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // ==========================================
  // BOOKS
  // ==========================================

  const [books, setBooks] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [availability, setAvailability] = useState("All");

  const [selectedBook, setSelectedBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ==========================================
  // STUDENT BORROWING
  // ==========================================

  const [loans, setLoans] = useState([]);
  const [loansLoading, setLoansLoading] = useState(false);
  const [loansError, setLoansError] = useState("");

  const [requestingBookId, setRequestingBookId] = useState(null);
  const [requestFeedback, setRequestFeedback] = useState({});

  const [refreshBooks, setRefreshBooks] = useState(0);
  const [refreshLoans, setRefreshLoans] = useState(0);
  const [fineBalance, setFineBalance] = useState(null);
  const [fineError, setFineError] = useState("");
  const [studentPage, setStudentPage] = useState(getStudentPage);
  const [waitlist, setWaitlist] = useState([]);
  const [waitlistBusyId, setWaitlistBusyId] = useState(null);
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    setStudentPage(getStudentPage());
  }, []);

  useEffect(() => {
    if (!user) return;
    const savedTheme = window.localStorage.getItem(`smartlib_theme_${user.id}`) || "light";
    setTheme(savedTheme);
  }, [user]);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    if (user) window.localStorage.setItem(`smartlib_theme_${user.id}`, nextTheme);
  }

  // ==========================================
  // LIBRARIAN BORROW REQUESTS
  // ==========================================

  const [pendingRequests, setPendingRequests] = useState([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState("");

  const [reviewingLoanId, setReviewingLoanId] = useState(null);
  const [reviewMessage, setReviewMessage] = useState("");

  const [refreshPending, setRefreshPending] = useState(0);
  const [managedBooks, setManagedBooks] = useState([]);
  const [managedBooksLoading, setManagedBooksLoading] = useState(false);
  const [managedBooksError, setManagedBooksError] = useState("");
  const [bookMessage, setBookMessage] = useState("");
  const [bookSaving, setBookSaving] = useState(false);
  const [editingBookId, setEditingBookId] = useState(null);
  const [refreshManagedBooks, setRefreshManagedBooks] = useState(0);
  const [bookForm, setBookForm] = useState({
    title: "", author: "", publisher: "", isbn: "", category: "",
    edition: "", publicationYear: "", description: "", coverImage: "",
    pageCount: "", shelfNumber: "", rackNumber: "", bookType: "physical", copies: 1
  });
  const [branchLoans, setBranchLoans] = useState([]);
  const [branchLoansLoading, setBranchLoansLoading] = useState(false);
  const [branchLoansError, setBranchLoansError] = useState("");
  const [branchLoanMessage, setBranchLoanMessage] = useState("");
  const [branchLoanBusyId, setBranchLoanBusyId] = useState(null);
  const [refreshBranchLoans, setRefreshBranchLoans] = useState(0);

  useEffect(() => {
    function handleUnauthorized() {
      setUser(null);
      setAuthStep("login");
      setAuthError("Your session expired or was signed out. Please log in again.");
    }

    window.addEventListener("smartlib:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("smartlib:unauthorized", handleUnauthorized);
  }, []);

  // ==========================================
  // COMMON FUNCTIONS
  // ==========================================

  function formatDate(date) {
    if (!date) return "Not issued yet";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Date unavailable";
    }

    return parsedDate.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  function showLogin() {
    setAuthStep("login");
    setPassword("");
    setOtp("");
    setResetOtp("");
    setNewPassword("");
    setInviteCode("");
    setAuthError("");
    setAuthMessage("");
  }

  function openStudentPage(page) {
    if (!STUDENT_PAGES.includes(page)) return;

    window.location.assign(STUDENT_PAGE_FILES[page]);
  }

  // ==========================================
  // CHECK EXISTING LOGIN SESSION
  // ==========================================

  useEffect(() => {
    async function checkSession() {
      try {
        if (!window.sessionStorage.getItem(TOKEN_KEY)) return;

        const response = await apiFetch(`${API}/auth/me`);

        const data = await readResponse(response);

        if (response.ok && data.success) {
          setUser(data.user);
        }
      } catch {
        setAuthError("Cannot connect to SmartLib server.");
      } finally {
        setAuthChecking(false);
      }
    }

    checkSession();
  }, []);

  // ==========================================
  // STUDENT / LIBRARIAN REGISTRATION
  // ==========================================

  async function handleRegister(e) {
    e.preventDefault();

    setAuthError("");
    setAuthMessage("");
    setAuthBusy(true);

    try {
      const endpoint =
        accountType === "librarian"
          ? "/auth/register-librarian"
          : "/auth/register";

      const body = {
        fullName,
        email,
        phone,
        password
      };

      if (accountType === "librarian") {
        body.inviteCode = inviteCode;
      }

      const response = await apiFetch(`${API}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      const data = await readResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Registration failed.");
      }

      setAuthStep("registrationOtp");
      setPassword("");
      setInviteCode("");

      setAuthMessage(
        "Registration started. Check your email for the verification code."
      );

    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  // ==========================================
  // VERIFY REGISTRATION OTP
  // ==========================================

  async function handleRegistrationOtp(e) {
    e.preventDefault();

    setAuthError("");
    setAuthMessage("");
    setAuthBusy(true);

    try {
      const response = await apiFetch(
        `${API}/auth/verify-registration`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ email, otp })
        }
      );

      const data = await readResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(data.message || "OTP verification failed.");
      }

      setAuthStep("login");
      setOtp("");
      setPassword("");

      setAuthMessage(
        "Your email has been verified! You can now log in."
      );

    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  // ==========================================
  // LOGIN
  // ==========================================

  async function handleLogin(e) {
    e.preventDefault();

    setAuthError("");
    setAuthMessage("");
    setAuthBusy(true);

    try {
      const response = await apiFetch(`${API}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ email, password })
      });

      const data = await readResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Login failed.");
      }

      if (!data.token) {
        throw new Error("The server did not return a login token.");
      }

      window.sessionStorage.setItem(TOKEN_KEY, data.token);
      setUser(data.user);
      setPassword("");
      setOtp("");
      setAuthMessage("");

    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function requestPasswordReset(e) {
    e.preventDefault();
    setAuthError(""); setAuthMessage(""); setAuthBusy(true);
    try {
      const response = await apiFetch(`${API}/auth/password-reset/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await readResponse(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Could not request a reset code.");
      setAuthStep("passwordReset");
      setAuthMessage(data.message);
    } catch (err) { setAuthError(err.message); }
    finally { setAuthBusy(false); }
  }

  async function completePasswordReset(e) {
    e.preventDefault();
    setAuthError(""); setAuthMessage(""); setAuthBusy(true);
    try {
      const response = await apiFetch(`${API}/auth/password-reset/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: resetOtp, newPassword })
      });
      const data = await readResponse(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Password reset failed.");
      setAuthStep("login"); setResetOtp(""); setNewPassword(""); setPassword("");
      setAuthMessage(data.message);
    } catch (err) { setAuthError(err.message); }
    finally { setAuthBusy(false); }
  }

  // ==========================================
  // LOGOUT
  // ==========================================

  async function handleLogout() {
    try {
      const response = await apiFetch(`${API}/auth/logout`, { method: "POST" });

      const data = await readResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Logout failed.");
      }

      window.sessionStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setAuthStep("login");
      setAccountType("student");

      setEmail("");
      setPassword("");
      setOtp("");
      setFullName("");
      setPhone("");
      setInviteCode("");

      setPendingRequests([]);
      setLoans([]);
      setFineBalance(null);
      setFineError("");
      setBooks([]);

      setAuthError("");
      setAuthMessage("You have logged out successfully.");

    } catch (err) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setAuthStep("login");
      setAccountType("student");
      setPendingRequests([]);
      setBranchLoans([]);
      setManagedBooks([]);
      setLoans([]);
      setBooks([]);
      setAuthError(`This tab was signed out, but the server could not confirm revocation: ${err.message}`);
    }
  }

  // ==========================================
  // LOAD APPROVED BOOKS FOR STUDENTS
  // ==========================================

  useEffect(() => {
    if (!user || user.role !== "student") return;

    let cancelled = false;

    async function loadBooks() {
      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams();

        if (search.trim()) {
          params.set("search", search.trim());
        }

        if (category !== "All") {
          params.set("category", category);
        }

        if (availability !== "All") {
          params.set("availability", availability);
        }

        const response = await apiFetch(
          `${API}/books?${params.toString()}`
        );

        const data = await readResponse(response);

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load books.");
        }

        if (!cancelled) {
          setBooks(data.books || []);
        }

      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadBooks();

    return () => {
      cancelled = true;
    };
  }, [
    user,
    search,
    category,
    availability,
    refreshBooks
  ]);

  // ==========================================
  // LOAD STUDENT BORROWING HISTORY
  // ==========================================

  useEffect(() => {
    if (!user || user.role !== "student") return;

    let cancelled = false;

    async function loadLoans() {
      try {
        setLoansLoading(true);
        setLoansError("");

        const response = await apiFetch(`${API}/loans/my-loans`);

        const data = await readResponse(response);

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load borrowing history."
          );
        }

        if (!cancelled) {
          setLoans(data.loans || []);
        }

      } catch (err) {
        if (!cancelled) {
          setLoansError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoansLoading(false);
        }
      }
    }

    loadLoans();

    return () => {
      cancelled = true;
    };
  }, [user, refreshLoans]);

  useEffect(() => {
    if (!user || user.role !== "student") return;
    let cancelled = false;
    apiFetch(`${API}/loans/my-waitlist`).then(response => response.json().then(data => {
      if (!response.ok || !data.success) throw new Error(data.message || "Could not load the waitlist.");
      if (!cancelled) setWaitlist(data.reservations || []);
    })).catch(() => { if (!cancelled) setWaitlist([]); });
    return () => { cancelled = true; };
  }, [user, refreshLoans]);

  useEffect(() => {
    if (!user || user.role !== "student") return;
    let cancelled = false;
    async function loadFines() {
      setFineError("");
      try {
        const response = await apiFetch(`${API}/loans/my-fines`);
        const data = await readResponse(response);
        if (!response.ok || !data.success) throw new Error(data.message || "Could not load fines.");
        if (!cancelled) setFineBalance(Number(data.outstanding || 0));
      } catch (error) {
        if (!cancelled) {
          setFineBalance(null);
          setFineError(error.message);
        }
      }
    }
    loadFines();
    return () => { cancelled = true; };
  }, [user, refreshLoans]);

  // ==========================================
  // LOAD PENDING REQUESTS FOR LIBRARIAN
  // ==========================================

  useEffect(() => {
    if (!hasLibrarianAccess(user)) return;

    let cancelled = false;

    async function loadPendingRequests() {
      try {
        setPendingLoading(true);
        setPendingError("");

        const response = await apiFetch(`${API}/loans/pending-requests`);

        const data = await readResponse(response);

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load pending requests."
          );
        }

        if (!cancelled) {
          setPendingRequests(data.requests || []);
        }

      } catch (err) {
        if (!cancelled) {
          setPendingError(err.message);
        }
      } finally {
        if (!cancelled) {
          setPendingLoading(false);
        }
      }
    }

    loadPendingRequests();

    return () => {
      cancelled = true;
    };
  }, [user, refreshPending]);

  useEffect(() => {
    if (!hasLibrarianAccess(user)) return;
    let cancelled = false;
    async function loadManagedBooks() {
      setManagedBooksLoading(true);
      setManagedBooksError("");
      try {
        const response = await apiFetch(`${API}/books/manage`);
        const data = await readResponse(response);
        if (!response.ok || !data.success) throw new Error(data.message || "Unable to load books.");
        if (!cancelled) setManagedBooks(data.books || []);
      } catch (err) {
        if (!cancelled) setManagedBooksError(err.message);
      } finally {
        if (!cancelled) setManagedBooksLoading(false);
      }
    }
    loadManagedBooks();
    return () => { cancelled = true; };
  }, [user, refreshManagedBooks]);

  useEffect(() => {
    if (!hasLibrarianAccess(user)) return;
    let cancelled = false;
    async function loadBranchLoans() {
      setBranchLoansLoading(true);
      setBranchLoansError("");
      try {
        const response = await apiFetch(`${API}/loans/records`);
        const data = await readResponse(response);
        if (!response.ok || !data.success) throw new Error(data.message || "Unable to load borrowing records.");
        if (!cancelled) setBranchLoans(data.loans || []);
      } catch (err) {
        if (!cancelled) setBranchLoansError(err.message);
      } finally {
        if (!cancelled) setBranchLoansLoading(false);
      }
    }
    loadBranchLoans();
    return () => { cancelled = true; };
  }, [user, refreshBranchLoans]);

  async function handleBookSubmit(event) {
    event.preventDefault();
    setBookSaving(true);
    setBookMessage("");
    setManagedBooksError("");
    try {
      const isEditing = editingBookId !== null;
      const response = await apiFetch(
        isEditing ? `${API}/books/${editingBookId}` : `${API}/books`,
        {
          method: isEditing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bookForm)
        }
      );
      const data = await readResponse(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to save book.");
      setBookMessage(data.message);
      setEditingBookId(null);
      setBookForm({ title: "", author: "", publisher: "", isbn: "", category: "", edition: "", publicationYear: "", description: "", coverImage: "", pageCount: "", shelfNumber: "", rackNumber: "", bookType: "physical", copies: 1 });
      setRefreshManagedBooks(value => value + 1);
      setRefreshBooks(value => value + 1);
    } catch (err) {
      setManagedBooksError(err.message);
    } finally {
      setBookSaving(false);
    }
  }

  function beginBookEdit(book) {
    setEditingBookId(book.id);
    setBookMessage("");
    setBookForm({
      title: book.title || "", author: book.author || "", publisher: book.publisher || "",
      isbn: book.isbn || "", category: book.category || "", edition: book.edition || "",
      publicationYear: book.publication_year || "", description: book.description || "",
      coverImage: book.cover_image || "", pageCount: book.page_count || "",
      shelfNumber: book.shelf_number || "", rackNumber: book.rack_number || "",
      bookType: book.book_type || "physical", copies: 1
    });
    document.getElementById("librarian-books")?.scrollIntoView({ behavior: "smooth" });
  }

  async function handleBookVisibility(book) {
    const approvalStatus = book.approval_status === "approved" ? "rejected" : "approved";
    setManagedBooksError("");
    setBookMessage("");
    try {
      const response = await apiFetch(`${API}/books/${book.id}/approval`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalStatus })
      });
      const data = await readResponse(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to change catalogue visibility.");
      setBookMessage(data.message);
      setRefreshManagedBooks(value => value + 1);
      setRefreshBooks(value => value + 1);
    } catch (err) {
      setManagedBooksError(err.message);
    }
  }

  async function handleBranchLoanAction(loanId, action) {
    setBranchLoanBusyId(loanId);
    setBranchLoanError("");
    setBranchLoanMessage("");
    try {
      const response = await apiFetch(`${API}/loans/${loanId}/${action}`, { method: "PATCH" });
      const data = await readResponse(response);
      if (!response.ok || !data.success) throw new Error(data.message || `Unable to ${action} this book.`);
      setBranchLoanMessage(data.message);
      setRefreshBranchLoans(value => value + 1);
      if (action === "issue") setRefreshPending(value => value + 1);
    } catch (err) {
      setBranchLoansError(err.message);
    } finally {
      setBranchLoanBusyId(null);
    }
  }

  // ==========================================
  // STUDENT REQUESTS TO BORROW A BOOK
  // ==========================================

  async function handleBorrowRequest(book) {
    if (!user || user.role !== "student") return;

    setRequestingBookId(book.id);

    setRequestFeedback(previous => ({
      ...previous,
      [book.id]: null
    }));

    try {
      const response = await apiFetch(
        `${API}/loans/request`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            bookId: book.id
          })
        }
      );

      const data = await readResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Borrow request failed."
        );
      }

      setRequestFeedback(previous => ({
        ...previous,
        [book.id]: {
          type: "success",
          message: data.message
        }
      }));

      setRefreshBooks(value => value + 1);
      setRefreshLoans(value => value + 1);

    } catch (err) {
      setRequestFeedback(previous => ({
        ...previous,
        [book.id]: {
          type: "error",
          message: err.message
        }
      }));
    } finally {
      setRequestingBookId(null);
    }
  }

  async function handleJoinWaitlist(book) {
    setWaitlistBusyId(book.id);
    setRequestFeedback(previous => ({ ...previous, [book.id]: null }));
    try {
      const response = await apiFetch(`${API}/loans/waitlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id })
      });
      const data = await readResponse(response);
      if (!response.ok || !data.success) throw new Error(data.message || "Could not join the waitlist.");
      setRequestFeedback(previous => ({ ...previous, [book.id]: { type: "success", message: data.message } }));
      setRefreshLoans(value => value + 1);
    } catch (reason) {
      setRequestFeedback(previous => ({ ...previous, [book.id]: { type: "error", message: reason.message } }));
    } finally {
      setWaitlistBusyId(null);
    }
  }

  // ==========================================
  // LIBRARIAN APPROVES OR REJECTS REQUEST
  // ==========================================

  async function handleReviewRequest(loanId, action) {
    if (!hasLibrarianAccess(user)) return;

    setReviewingLoanId(loanId);
    setReviewMessage("");
    setPendingError("");

    try {
      const response = await apiFetch(
        `${API}/loans/${loanId}/review`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ action })
        }
      );

      const data = await readResponse(response);

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to process this request."
        );
      }

      setReviewMessage(data.message);

      setPendingRequests(previous =>
        previous.filter(
          request =>
            String(request.loan_id) !== String(loanId)
        )
      );

      setRefreshPending(value => value + 1);
      setRefreshBranchLoans(value => value + 1);

    } catch (err) {
      setPendingError(err.message);
    } finally {
      setReviewingLoanId(null);
    }
  }

  // ==========================================
  // AUTHENTICATION LOADING
  // ==========================================

  if (authChecking) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h2>📚 SmartLib</h2>
          <p>Checking your account...</p>
        </div>
      </div>
    );
  }

  // ==========================================
  // LOGIN AND REGISTRATION SCREENS
  // ==========================================

  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-card">

          <div className="auth-logo">📚</div>

          <p className="welcome">WELCOME TO SMARTLIB</p>

          {authStep === "login" && (
            <>
              <h1>Welcome back!</h1>

              <p className="auth-subtitle">
                Sign in to access your SmartLib account.
              </p>

              {authMessage && (
                <div className="auth-success" role="status">
                  {authMessage}
                </div>
              )}

              {authError && (
                <div className="auth-error" role="alert">
                  {authError}
                </div>
              )}

              <form onSubmit={handleLogin}>
                <label htmlFor="login-email">Email Address</label>

                <input
                  type="email"
                  id="login-email"
                  autoComplete="email"
                  placeholder="Enter your registered email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />

                <label htmlFor="login-password">Password</label>

                <input
                  type="password"
                  id="login-password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />

                <button
                  className="auth-button"
                  type="submit"
                  disabled={authBusy}
                >
                  {authBusy ? "Please wait..." : "Sign In →"}
                </button>
              </form>

              <button className="auth-back-button" type="button" onClick={() => { setAuthStep("passwordResetRequest"); setAuthError(""); setAuthMessage(""); }}>
                Forgot password?
              </button>

              <div className="auth-switch">
                Don't have an account?

                <button
                  type="button"
                  onClick={() => {
                    setAuthStep("register");
                    setAuthError("");
                    setAuthMessage("");
                  }}
                >
                  Create Account
                </button>
              </div>
            </>
          )}

          {authStep === "register" && (
            <>
              <h1>Create your account</h1>

              <p className="auth-subtitle">
                Join SmartLib and access your library.
              </p>

              {authError && (
                <div className="auth-error">
                  {authError}
                </div>
              )}

              <div className="role-selector">
                <button
                  type="button"
                  className={
                    accountType === "student"
                      ? "role-option selected"
                      : "role-option"
                  }
                  onClick={() => {
                    setAccountType("student");
                    setAuthError("");
                  }}
                >
                  🎓 Student
                </button>

                <button
                  type="button"
                  className={
                    accountType === "librarian"
                      ? "role-option selected"
                      : "role-option"
                  }
                  onClick={() => {
                    setAccountType("librarian");
                    setAuthError("");
                  }}
                >
                  📚 Librarian
                </button>
              </div>

              <form onSubmit={handleRegister}>
                <label htmlFor="register-name">Full Name</label>

                <input
                  type="text"
                  id="register-name"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  required
                />

                <label htmlFor="register-email">Email Address</label>

                <input
                  type="email"
                  id="register-email"
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                />

                <label htmlFor="register-phone">Phone Number</label>

                <input
                  type="tel"
                  id="register-phone"
                  autoComplete="tel"
                  placeholder="Enter your phone number"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                />

                <label htmlFor="register-password">Password</label>

                <input
                  type="password"
                  id="register-password"
                  autoComplete="new-password"
                  placeholder="Create a password (minimum 8 characters)"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  minLength={8}
                  required
                />

                {accountType === "librarian" && (
                  <>
                    <label htmlFor="register-invite">Private Invitation Code</label>

                    <input
                      type="password"
                      id="register-invite"
                      placeholder="Enter librarian invitation code"
                      value={inviteCode}
                      onChange={e => setInviteCode(e.target.value)}
                      required
                    />

                    <p className="form-hint">
                      Librarian registration requires an
                      authorised invitation code.
                    </p>
                  </>
                )}

                <button
                  className="auth-button"
                  type="submit"
                  disabled={authBusy}
                >
                  {authBusy
                    ? "Creating account..."
                    : "Create Account →"}
                </button>
              </form>

              <div className="auth-switch">
                Already registered?

                <button
                  type="button"
                  onClick={showLogin}
                >
                  Sign In
                </button>
              </div>
            </>
          )}

          {authStep === "registrationOtp" && (
            <>
              <h1>Verify your email</h1>

              <p className="auth-subtitle">
                We sent a six-digit verification code to {email}.
              </p>

              {authMessage && (
                <div className="auth-success">
                  {authMessage}
                </div>
              )}

              {authError && (
                <div className="auth-error">
                  {authError}
                </div>
              )}

              <form onSubmit={handleRegistrationOtp}>
                <label htmlFor="registration-otp">Verification Code</label>

                <input
                  type="text"
                  id="registration-otp"
                  placeholder="Enter your 6-digit OTP"
                  value={otp}
                  onChange={e =>
                    setOtp(
                      e.target.value.replace(/\D/g, "").slice(0, 6)
                    )
                  }
                  maxLength={6}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                />

                <button
                  className="auth-button"
                  type="submit"
                  disabled={authBusy || otp.length !== 6}
                >
                  {authBusy ? "Verifying..." : "Verify Email"}
                </button>

                <button
                  className="auth-back-button"
                  type="button"
                  onClick={() => {
                    setAuthStep("register");
                    setOtp("");
                    setAuthError("");
                    setAuthMessage("");
                  }}
                >
                  ← Back to registration
                </button>
              </form>
            </>
          )}

          {authStep === "passwordResetRequest" && (
            <>
              <h1>Reset your password</h1>
              <p className="auth-subtitle">We’ll email a short-lived reset code if this address has an active account.</p>
              {authError && <div className="auth-error" role="alert">{authError}</div>}
              {authMessage && <div className="auth-success" role="status">{authMessage}</div>}
              <form onSubmit={requestPasswordReset}>
                <label htmlFor="reset-email">Email address</label>
                <input id="reset-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={255} />
                <button className="auth-button" type="submit" disabled={authBusy}>{authBusy ? "Sending…" : "Email reset code"}</button>
                <button className="auth-back-button" type="button" onClick={showLogin}>← Back to sign in</button>
              </form>
            </>
          )}

          {authStep === "passwordReset" && (
            <>
              <h1>Choose a new password</h1>
              <p className="auth-subtitle">Enter the six-digit code sent to {email}. It expires after five minutes.</p>
              {authError && <div className="auth-error" role="alert">{authError}</div>}
              {authMessage && <div className="auth-success" role="status">{authMessage}</div>}
              <form onSubmit={completePasswordReset}>
                <label htmlFor="reset-code">Email reset code</label>
                <input id="reset-code" type="text" inputMode="numeric" autoComplete="one-time-code" value={resetOtp} onChange={event => setResetOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} maxLength={6} required />
                <label htmlFor="new-password">New password</label>
                <input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} minLength={8} maxLength={128} required />
                <button className="auth-button" type="submit" disabled={authBusy || resetOtp.length !== 6}>{authBusy ? "Updating…" : "Update password"}</button>
                <button className="auth-back-button" type="button" onClick={() => { setAuthStep("passwordResetRequest"); setResetOtp(""); setNewPassword(""); setAuthError(""); setAuthMessage(""); }}>Request another code</button>
              </form>
            </>
          )}

          <div className="auth-footer">
            SmartLib Library Management System
            <a className="auth-site-link" href="/">← Back to SmartLib home</a>
          </div>

        </div>
      </div>
    );
  }

  // ==========================================
  // LIBRARIAN DASHBOARD
  // ==========================================

  if (hasLibrarianAccess(user)) {
    return (
      <div className="app" data-theme={theme}>

        <aside className="sidebar">
          <h2>📚 SmartLib</h2>

          <nav>
            <a href="#librarian-dashboard" className="active">
              Dashboard
            </a>

            <a href="#librarian-requests">
              Borrow Requests
            </a>

            <a href="#librarian-books">
              Book Management
            </a>

            <a href="#librarian-issues">
              Ready to Issue
            </a>

            <a href="#librarian-returns">
              Returns
            </a>
          </nav>

          <div className="sidebar-bottom">
            <p>SmartLib Library System</p>
            <small>{user.role === "librarian" ? "Librarian Portal" : "Library Administration"}</small>
          </div>
        </aside>

        <main className="main" id="librarian-dashboard">

          <header className="topbar">
            <div>
              <p className="welcome">
                SMARTLIB LIBRARIAN PORTAL
              </p>

              <h1>Welcome, {user.fullName}!</h1>
            </div>

            <div className="topbar-user">
              <NotificationBell />
              <ThemeButton theme={theme} onToggle={toggleTheme} />
              <div className="profile">
                {user.fullName?.charAt(0).toUpperCase()}
              </div>

              <button
                className="logout-btn"
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          </header>

          <BookCardScanner onLoanAction={handleBranchLoanAction} />

          <section className="librarian-hero">
            <div>
              <p className="hero-label">
                LIBRARY MANAGEMENT
              </p>

              <h2>Your library operations start here.</h2>

              <p>
                Manage book collections, borrowing requests,
                issued books and student activity.
              </p>
            </div>

            <div className="hero-icon">📚</div>
          </section>

          {/* LIBRARIAN STATISTICS */}

          <section className="stats">

            <div className="stat-card">
              <span>Pending Requests</span>
              <h2>{pendingRequests.length}</h2>
              <p>Waiting for your review</p>
            </div>

            <div className="stat-card">
              <span>Books in Catalogue</span>
              <h2>{managedBooks.length}</h2>
              <p>Records at your branch</p>
            </div>

            <div className="stat-card">
              <span>Approved Requests</span>
              <h2>{branchLoans.filter(loan => loan.status === "approved").length}</h2>
              <p>Ready to issue</p>
            </div>

            <div className="stat-card">
              <span>Issued Books</span>
              <h2>{branchLoans.filter(loan => ["issued", "overdue"].includes(loan.status)).length}</h2>
              <p>Currently with students</p>
            </div>

          </section>

          <PendingFinePayments />

          {user.role === "super_admin" && <AdminPanel />}

          {/* LIBRARIAN NAVIGATION CARDS */}

          <section className="librarian-tools">

            <div className="librarian-tool-card">
              <span>📥</span>
              <h3>Borrow Requests</h3>
              <p>
                Review student requests and approve or reject them.
              </p>
              <a href="#librarian-requests">
                Open Requests →
              </a>
            </div>

            <div className="librarian-tool-card">
              <span>📖</span>
              <h3>Book Management</h3>
              <p>
                Manage the library's book collection and physical copies.
              </p>
              <a href="#librarian-books">
                Manage Books →
              </a>
            </div>

            <div className="librarian-tool-card">
              <span>📦</span>
              <h3>Ready to Issue</h3>
              <p>
                Hand over approved copies and start the loan period.
              </p>
              <a href="#librarian-issues">
                View Approved Requests →
              </a>
            </div>

            <div className="librarian-tool-card">
              <span>↩️</span>
              <h3>Book Returns</h3>
              <p>
                Manage returned books and update copy availability.
              </p>
              <a href="#librarian-returns">
                Manage Returns →
              </a>
            </div>

          </section>

          {/* ======================================
              ACTUAL BORROW REQUEST MANAGEMENT
          ====================================== */}

          <section
            className="librarian-notice"
            id="librarian-requests"
          >

            <div className="catalogue-heading">
              <div>
                <p className="welcome">
                  STUDENT ACTIVITY
                </p>

                <h2>Borrow Requests</h2>

                <p className="muted">
                  Review and manage student borrowing requests.
                </p>
              </div>

              <button
                className="refresh-btn"
                disabled={pendingLoading}
                onClick={() => {
                  setReviewMessage("");
                  setRefreshPending(value => value + 1);
                }}
              >
                {pendingLoading ? "Refreshing..." : "↻ Refresh"}
              </button>
            </div>

            {reviewMessage && (
              <div className="request-success" role="status">
                {reviewMessage}
              </div>
            )}

            {pendingLoading && (
              <div className="empty-state">
                <h3>Loading requests...</h3>
                <p>
                  Retrieving pending requests from PostgreSQL.
                </p>
              </div>
            )}

            {pendingError && (
              <div className="request-error" role="alert">
                <strong>Unable to load or process requests.</strong>
                <p>{pendingError}</p>

                <button
                  className="refresh-btn"
                  onClick={() => setRefreshPending(value => value + 1)}
                >
                  Try Again
                </button>
              </div>
            )}

            {!pendingLoading &&
              !pendingError &&
              pendingRequests.length === 0 && (
                <div className="empty-state">
                  <span>📚</span>
                  <h3>No pending requests</h3>
                  <p>
                    Student borrowing requests will appear here
                    after they are submitted.
                  </p>
                </div>
              )}

            {!pendingLoading &&
              !pendingError &&
              pendingRequests.length > 0 && (
                <>
                  <p className="book-count">
                    {pendingRequests.length} pending request(s)
                  </p>

                  <div className="librarian-request-list">

                    {pendingRequests.map(request => (
                      <div
                        className="librarian-request-card"
                        key={request.loan_id}
                      >

                        <div className="request-card-top">

                          <div>
                            <span className="book-category">
                              BORROW REQUEST #{request.loan_id}
                            </span>

                            <h3>{request.book_title}</h3>

                            <p>
                              by {request.author || "Unknown author"}
                            </p>
                          </div>

                          <span className="loan-status status-requested">
                            PENDING
                          </span>

                        </div>

                        <div className="request-details-grid">

                          <div>
                            <small>Student</small>
                            <strong>{request.student_name}</strong>
                          </div>

                          <div>
                            <small>Student email</small>
                            <strong>{request.student_email}</strong>
                          </div>

                          <div>
                            <small>Book copy</small>
                            <strong>{request.copy_code}</strong>
                          </div>

                          <div>
                            <small>Branch</small>
                            <strong>{request.branch_name}</strong>
                          </div>

                          <div>
                            <small>Shelf / Rack</small>
                            <strong>
                              {request.shelf_number || "—"} /{" "}
                              {request.rack_number || "—"}
                            </strong>
                          </div>

                          <div>
                            <small>Requested on</small>
                            <strong>
                              {formatDate(request.request_date)}
                            </strong>
                          </div>

                        </div>

                        <div className="request-actions">

                          <button
                            className="approve-request-btn"
                            disabled={reviewingLoanId !== null}
                            onClick={() =>
                              handleReviewRequest(
                                request.loan_id,
                                "approve"
                              )
                            }
                          >
                            {reviewingLoanId === request.loan_id
                              ? "Processing..."
                              : "✓ Approve"}
                          </button>

                          <button
                            className="reject-request-btn"
                            disabled={reviewingLoanId !== null}
                            onClick={() =>
                              handleReviewRequest(
                                request.loan_id,
                                "reject"
                              )
                            }
                          >
                            {reviewingLoanId === request.loan_id
                              ? "Processing..."
                              : "✕ Reject"}
                          </button>

                        </div>

                      </div>
                    ))}

                  </div>
                </>
              )}

          </section>

          <section
            className="librarian-notice"
            id="librarian-books"
          >
            <div className="catalogue-heading">
              <div>
                <p className="welcome">COLLECTION</p>
                <h2>Book Management</h2>
                <p className="muted">Add and update books assigned to your branch.</p>
              </div>
              <button className="refresh-btn" disabled={managedBooksLoading} onClick={() => setRefreshManagedBooks(value => value + 1)}>
                {managedBooksLoading ? "Refreshing..." : "↻ Refresh"}
              </button>
            </div>

            {bookMessage && <p className="request-success" role="status">{bookMessage}</p>}
            {managedBooksError && <p className="request-error" role="alert">{managedBooksError}</p>}

            <form className="book-management-form" onSubmit={handleBookSubmit}>
              <h3>{editingBookId ? "Edit book details" : "Add a book"}</h3>
              <div className="book-form-grid">
                <label>Title<input required maxLength="250" value={bookForm.title} onChange={e => setBookForm({ ...bookForm, title: e.target.value })} /></label>
                <label>Author<input required maxLength="200" value={bookForm.author} onChange={e => setBookForm({ ...bookForm, author: e.target.value })} /></label>
                <label>Publisher<input value={bookForm.publisher} onChange={e => setBookForm({ ...bookForm, publisher: e.target.value })} /></label>
                <label>ISBN<input value={bookForm.isbn} onChange={e => setBookForm({ ...bookForm, isbn: e.target.value })} /></label>
                <label>Category<input value={bookForm.category} onChange={e => setBookForm({ ...bookForm, category: e.target.value })} /></label>
                <label>Edition<input value={bookForm.edition} onChange={e => setBookForm({ ...bookForm, edition: e.target.value })} /></label>
                <label>Publication year<input type="number" min="1000" max={new Date().getFullYear() + 1} value={bookForm.publicationYear} onChange={e => setBookForm({ ...bookForm, publicationYear: e.target.value })} /></label>
                <label>Page count<input type="number" min="1" max="100000" value={bookForm.pageCount} onChange={e => setBookForm({ ...bookForm, pageCount: e.target.value })} /></label>
                <label>Shelf number<input maxLength="50" value={bookForm.shelfNumber} onChange={e => setBookForm({ ...bookForm, shelfNumber: e.target.value })} /></label>
                <label>Rack number<input maxLength="50" value={bookForm.rackNumber} onChange={e => setBookForm({ ...bookForm, rackNumber: e.target.value })} /></label>
                <label>{editingBookId ? "Additional copies" : "Copies to add"}<input type="number" required min={editingBookId ? "0" : "1"} max="250" value={editingBookId ? (bookForm.additionalCopies ?? 0) : bookForm.copies} onChange={e => setBookForm({ ...bookForm, [editingBookId ? "additionalCopies" : "copies"]: e.target.value })} /></label>
                {!editingBookId && <label>Format<select value={bookForm.bookType} onChange={e => setBookForm({ ...bookForm, bookType: e.target.value })}><option value="physical">Physical</option><option value="both">Physical and digital</option></select></label>}
                <label className="book-form-wide">Cover image URL<input type="url" value={bookForm.coverImage} onChange={e => setBookForm({ ...bookForm, coverImage: e.target.value })} /></label>
                <label className="book-form-wide">Description<textarea rows="3" value={bookForm.description} onChange={e => setBookForm({ ...bookForm, description: e.target.value })} /></label>
              </div>
              <div className="request-actions">
                <button className="approve-request-btn" type="submit" disabled={bookSaving}>{bookSaving ? "Saving..." : editingBookId ? "Save changes" : "Add book and copies"}</button>
                {editingBookId && <button className="refresh-btn" type="button" onClick={() => { setEditingBookId(null); setBookForm({ title: "", author: "", publisher: "", isbn: "", category: "", edition: "", publicationYear: "", description: "", coverImage: "", pageCount: "", shelfNumber: "", rackNumber: "", bookType: "physical", copies: 1 }); }}>Cancel edit</button>}
              </div>
            </form>

            {managedBooksLoading && <p>Loading branch books...</p>}
            {!managedBooksLoading && !managedBooksError && managedBooks.length === 0 && <div className="empty-state"><h3>No books in this branch yet</h3><p>Add the first title with its physical copies above.</p></div>}
            <div className="managed-book-list">
              {managedBooks.map(book => <article className="managed-book-row" key={book.id}>
                <div><span className="book-category">{book.book_code} · {book.approval_status}</span><h3>{book.title}</h3><p>by {book.author} · {book.book_type}</p></div>
                <div className="managed-book-count"><strong>{book.available_copies}/{book.total_copies}</strong><small>available</small></div>
                <div className="managed-book-actions">
                  <button className="refresh-btn" onClick={() => beginBookEdit(book)}>Edit</button>
                  <button className={book.approval_status === "approved" ? "reject-request-btn" : "approve-request-btn"} onClick={() => handleBookVisibility(book)}>
                    {book.approval_status === "approved" ? "Hide" : "Show in catalogue"}
                  </button>
                </div>
              </article>)}
            </div>
          </section>

          <section
            className="librarian-notice"
            id="librarian-issues"
          >
            <div className="catalogue-heading">
              <div><p className="welcome">HANDOVER</p><h2>Approved for Issue</h2><p className="muted">Confirm the copy handover to start its loan period.</p></div>
              <button className="refresh-btn" onClick={() => setRefreshBranchLoans(value => value + 1)}>↻ Refresh</button>
            </div>
            {branchLoanMessage && <p className="request-success" role="status">{branchLoanMessage}</p>}
            {branchLoansError && <p className="request-error" role="alert">{branchLoansError}</p>}
            {branchLoansLoading ? <p>Loading approved requests...</p> : branchLoans.filter(loan => loan.status === "approved").length === 0 ? <div className="empty-state"><h3>No approved books waiting for handover</h3></div> : <div className="librarian-request-list">{branchLoans.filter(loan => loan.status === "approved").map(loan => <article className="librarian-request-card" key={loan.loan_id}>
              <div className="request-card-top"><div><span className="book-category">LOAN #{loan.loan_id}</span><h3>{loan.book_title}</h3><p>{loan.student_name} · {loan.student_email}</p></div><span className="loan-status status-approved">APPROVED</span></div>
              <div className="request-details-grid"><div><small>Copy</small><strong>{loan.copy_code}</strong></div><div><small>Requested</small><strong>{formatDate(loan.request_date)}</strong></div></div>
              <div className="request-actions"><button className="approve-request-btn" disabled={branchLoanBusyId !== null} onClick={() => handleBranchLoanAction(loan.loan_id, "issue")}>{branchLoanBusyId === loan.loan_id ? "Processing..." : "Issue book"}</button></div>
            </article>)}</div>}
          </section>

          <section
            className="librarian-notice"
            id="librarian-returns"
          >
            <div className="catalogue-heading"><div><p className="welcome">LOAN TRACKING</p><h2>Active Loans and Returns</h2><p className="muted">Review due dates and mark checked-in books as returned.</p></div><button className="refresh-btn" onClick={() => setRefreshBranchLoans(value => value + 1)}>↻ Refresh</button></div>
            {branchLoanMessage && <p className="request-success" role="status">{branchLoanMessage}</p>}
            {branchLoansError && <p className="request-error" role="alert">{branchLoansError}</p>}
            {branchLoansLoading ? <p>Loading branch loans...</p> : branchLoans.filter(loan => ["issued", "overdue"].includes(loan.status)).length === 0 ? <div className="empty-state"><h3>No books currently on loan</h3></div> : <div className="librarian-request-list">{branchLoans.filter(loan => ["issued", "overdue"].includes(loan.status)).map(loan => <article className="librarian-request-card" key={loan.loan_id}>
              <div className="request-card-top"><div><span className="book-category">LOAN #{loan.loan_id} · {loan.copy_code}</span><h3>{loan.book_title}</h3><p>{loan.student_name} · {loan.student_email}</p></div><span className={`loan-status status-${loan.status}`}>{loan.status.toUpperCase()}</span></div>
              <div className="request-details-grid"><div><small>Issued</small><strong>{formatDate(loan.issue_date)}</strong></div><div><small>Due date</small><strong>{formatDate(loan.due_date)}</strong></div></div>
              <div className="request-actions"><button className="approve-request-btn" disabled={branchLoanBusyId !== null} onClick={() => handleBranchLoanAction(loan.loan_id, "return")}>{branchLoanBusyId === loan.loan_id ? "Processing..." : "Mark returned"}</button></div>
            </article>)}</div>}
          </section>

        </main>
      </div>
    );
  }

  // ==========================================
  // STUDENT DASHBOARD
  // ==========================================

  const availableBooks = books.filter(
    book =>
      ["physical", "both"].includes(book.book_type) &&
      Number(book.available_copies) > 0
  ).length;

  const activeLoans = loans.filter(
    loan =>
      ["requested", "approved", "issued", "overdue"].includes(
        loan.status
      )
  );

  return (
    <div className="app" data-theme={theme}>

      <aside className="sidebar">
        <h2>📚 SmartLib</h2>

        <nav>
          <a
            href={STUDENT_PAGE_FILES.dashboard}
            className={studentPage === "dashboard" ? "active" : ""}
            aria-current={studentPage === "dashboard" ? "page" : undefined}
          >
            Dashboard
          </a>

          <a
            href={STUDENT_PAGE_FILES.catalogue}
            className={studentPage === "catalogue" ? "active" : ""}
            aria-current={studentPage === "catalogue" ? "page" : undefined}
          >
            Book Catalogue
          </a>

          <a
            href={STUDENT_PAGE_FILES.borrow}
            className={studentPage === "borrow" ? "active" : ""}
            aria-current={studentPage === "borrow" ? "page" : undefined}
          >
            My Borrowings
          </a>

          <a
            href={STUDENT_PAGE_FILES.profile}
            className={studentPage === "profile" ? "active" : ""}
            aria-current={studentPage === "profile" ? "page" : undefined}
          >
            My Profile
          </a>
        </nav>

        <div className="sidebar-bottom">
          <p>SmartLib Library System</p>
          <small>Student Portal</small>
        </div>
      </aside>

      <main className="main" id="dashboard" data-page={studentPage}>

        <header className="topbar">
          <div>
            <p className="welcome">
              {studentPage === "dashboard" ? "WELCOME TO SMARTLIB" : "YOUR SMARTLIB ACCOUNT"}
            </p>

            <h1>
              {studentPage === "dashboard"
                ? `Hello, ${user.fullName}!`
                : {
                    catalogue: "Book Catalogue",
                    borrow: "My Borrowings",
                    profile: "My Profile"
                  }[studentPage]}
            </h1>
          </div>

          <div className="topbar-user">
            <LiveBookSearch books={books} onSelect={setSelectedBook} />
            <NotificationBell />
            <ThemeButton theme={theme} onToggle={toggleTheme} />
            <div className="profile">
              {user.fullName?.charAt(0).toUpperCase()}
            </div>

            <button
              className="logout-btn"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </header>

        {/* STUDENT HERO */}

        <section className="hero">
          <div>
            <p className="hero-label">
              YOUR DIGITAL LIBRARY
            </p>

            <h2>Discover. Borrow. Learn.</h2>

            <p>
              Explore books, manage your borrowings and discover
              your next favourite read.
            </p>

            <button
              onClick={() =>
                openStudentPage("catalogue")
              }
            >
              Explore Books →
            </button>
          </div>

          <div className="hero-icon">📖</div>
        </section>

        {/* STUDENT STATISTICS */}

        <section className="stats">

          <div className="stat-card">
            <span>Active Borrowings</span>
            <h2>{activeLoans.length}</h2>
            <p>Your requests and active loans</p>
          </div>

          <div className="stat-card">
            <span>Pending Requests</span>

            <h2>
              {loans.filter(
                loan => loan.status === "requested"
              ).length}
            </h2>

            <p>Waiting for librarian approval</p>
          </div>

          <div className="stat-card">
            <span>Available Books</span>
            <h2>{availableBooks}</h2>
            <p>Currently in search results</p>
          </div>

          <div className="stat-card">
            <span>Outstanding Fines</span>
            <h2>{fineBalance === null ? "—" : `₹${fineBalance.toFixed(2)}`}</h2>
            <p>{fineError ? "Fine balance unavailable" : "Outstanding recorded fines"}</p>
          </div>

        </section>

        {studentPage === "dashboard" && (
          <>
            <FeaturedShelves onSelect={setSelectedBook} />
            <ReadingGoal loans={loans} />
            <NaturalBookFinder books={books} onSelect={setSelectedBook} />
          </>
        )}

        {/* BOOK CATALOGUE */}

        <section className="catalogue" id="catalogue">

          <div className="catalogue-heading">
            <div>
              <p className="welcome">
                EXPLORE THE COLLECTION
              </p>

              <h2>Book Catalogue</h2>

              <p className="muted">
                Search and discover books in your library.
              </p>
            </div>

            <div className="catalogue-heading-side">
              <span className="book-count">
                {books.length} books found
              </span>
              <a className="cover-credit" href="https://openlibrary.org/" target="_blank" rel="noreferrer">Cover images via Open Library ↗</a>
            </div>
          </div>

          {/* SEARCH AND FILTERS */}

          <div className="catalogue-filters">

            <input
              type="text"
              placeholder="Search by title, author or ISBN..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
            >
              <option value="All">All Categories</option>
              <option value="Technology">Technology</option>
              <option value="Fiction">Fiction</option>
              <option value="Finance">Finance</option>
              <option value="Self Help">Self Help</option>
            </select>

            <select
              value={availability}
              onChange={e => setAvailability(e.target.value)}
            >
              <option value="All">All Availability</option>
              <option value="Available">Available</option>
              <option value="Unavailable">Unavailable</option>
            </select>

          </div>

          {loading && (
            <div className="empty-state">
              <h3>Loading books...</h3>
              <p>Connecting to PostgreSQL.</p>
            </div>
          )}

          {!loading && error && (
            <div className="empty-state">
              <h3>Unable to load books</h3>
              <p>{error}</p>

              <button
                onClick={() => setRefreshBooks(value => value + 1)}
              >
                Try Again
              </button>
            </div>
          )}

          {!loading && !error && (
            <>
              <div className="book-grid">

                {books.map(book => {
                  const canBorrow =
                    ["physical", "both"].includes(book.book_type) &&
                    Number(book.available_copies) > 0;

                  const existingLoan = loans.find(
                    loan =>
                      String(loan.book_id) === String(book.id) &&
                      [
                        "requested",
                        "approved",
                        "issued",
                        "overdue"
                      ].includes(loan.status)
                  );

                  const feedback = requestFeedback[book.id];

                  return (
                    <div
                      className="book-card"
                      key={book.id}
                    >

                      <BookCover book={book} />

                      <div className="book-info">

                        <span className="book-category">
                          {book.category || "General"}
                        </span>

                        <h3>{book.title}</h3>

                        <p>by {book.author}</p>

                        <small>
                          ISBN: {book.isbn || "Not provided"}
                        </small>

                        <div className="book-bottom">

                          <span
                            className={
                              canBorrow ? "available" : "unavailable"
                            }
                          >
                            {canBorrow
                              ? "● Available"
                              : "● Unavailable"}
                          </span>

                          <small>
                            {book.book_type === "digital"
                              ? "Digital book"
                              : `${book.available_copies} available`}
                          </small>

                        </div>

                        <button
                          className="details-btn"
                          onClick={() => setSelectedBook(book)}
                        >
                          View Details →
                        </button>

                        {existingLoan ? (
                          <button
                            className="requested-btn"
                            disabled
                          >
                            {existingLoan.status === "requested"
                              ? "Request Pending"
                              : existingLoan.status === "approved"
                              ? "Approved"
                              : existingLoan.status === "issued"
                              ? "Currently Borrowed"
                              : "Overdue"}
                          </button>
                        ) : (
                          <button
                            className="borrow-action-btn"
                            disabled={
                              !canBorrow ||
                              requestingBookId === book.id
                            }
                            onClick={() => handleBorrowRequest(book)}
                          >
                            {requestingBookId === book.id
                              ? "Submitting..."
                              : canBorrow
                              ? "Request to Borrow"
                              : "No Copies Available"}
                          </button>
                        )}

                        {feedback && (
                          <p
                            className={
                              feedback.type === "success"
                                ? "request-success"
                                : "request-error"
                            }
                            role="status"
                          >
                            {feedback.message}
                          </p>
                        )}

                      </div>
                    </div>
                  );
                })}

              </div>

              {books.length === 0 && (
                <div className="empty-state">
                  <span>📚</span>
                  <h3>No books found</h3>
                  <p>
                    There are no matching approved books.
                  </p>
                </div>
              )}
            </>
          )}

        </section>

        {/* MY BORROWINGS */}

        <section className="loan-section" id="borrow">

          <div className="catalogue-heading">
            <div>
              <p className="welcome">
                YOUR LIBRARY ACTIVITY
              </p>

              <h2>My Borrowings</h2>

              <p className="muted">
                Track your requests, issued books and returns.
              </p>
            </div>

            <button
              className="refresh-btn"
              onClick={() => setRefreshLoans(value => value + 1)}
            >
              Refresh
            </button>
          </div>

          {loansLoading && (
            <p>Loading your borrowing history...</p>
          )}

          {loansError && (
            <p className="request-error">
              {loansError}
            </p>
          )}

          {!loansLoading &&
            !loansError &&
            loans.length === 0 && (
              <div className="empty-state">
                <span>📖</span>
                <h3>No borrowing activity yet</h3>
                <p>
                  Request a book from the catalogue to get started.
                </p>
              </div>
            )}

          {loans.map(loan => (
            <div className="loan-row" key={loan.id}>

              <div className="loan-book">
                <strong>{loan.title}</strong>

                <small>
                  by {loan.author} · {loan.branch_name}
                </small>

                <small>
                  Copy: {loan.copy_code}
                </small>
              </div>

              <div className="loan-dates">
                <small>Requested</small>

                <strong>
                  {formatDate(loan.request_date)}
                </strong>
              </div>

              <div className="loan-dates">
                <small>Due date</small>

                <strong>
                  {formatDate(loan.due_date)}
                </strong>
              </div>

              <span className={`loan-status status-${loan.status}`}>
                {loan.status.toUpperCase()}
              </span>

            </div>
          ))}

          {waitlist.length > 0 && <div className="student-waitlist"><h3>My Waitlist</h3>{waitlist.map(item => <article key={item.id}><strong>{item.title}</strong><span>Queue position {item.queue_position} · {item.status === "available" ? "Ready at the library desk" : "Waiting"}</span></article>)}</div>}

        </section>

        <section className="librarian-notice" id="profile">
          <p className="welcome">ACCOUNT</p>
          <h2>My Profile</h2>
          <div className="modal-details">
            <p><strong>Name:</strong> {user.fullName}</p>
            <p><strong>Email:</strong> {user.email}</p>
            <p><strong>Account type:</strong> Student</p>
          </div>
          <DigitalLibraryCard />
          <FinePaymentPanel fineBalance={fineBalance} onSubmitted={() => setRefreshLoans(value => value + 1)} />
        </section>

        {/* BOOK DETAILS POPUP */}

        {selectedBook && <BookPreviewDrawer
          book={selectedBook}
          books={books}
          existingLoan={loans.find(loan => String(loan.book_id) === String(selectedBook.id) && ["requested", "approved", "issued", "overdue"].includes(loan.status))}
          busy={requestingBookId === selectedBook.id || waitlistBusyId === selectedBook.id}
          feedback={requestFeedback[selectedBook.id]}
          onClose={() => setSelectedBook(null)}
          onRequest={handleBorrowRequest}
          onWaitlist={handleJoinWaitlist}
          onSelect={setSelectedBook}
        />}

      </main>
    </div>
  );
}

export default App;
