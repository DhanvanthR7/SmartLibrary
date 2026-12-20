import express from "express";
import cors from "cors";
import helmet from "helmet";
import pool from "./config/db.js";

import authRoutes from "./routes/auth.routes.js";
import loanRoutes from "./routes/loan.routes.js";
import bookRoutes from "./routes/book.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import adminRoutes from "./routes/admin.routes.js";

const app = express();
const allowedOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";

// Vercel forwards the public client IP in X-Forwarded-For. Trust only the
// platform's single proxy hop so rate limits key on the caller, not the function.
app.set("trust proxy", 1);

app.use(helmet({
    frameguard: { action: "deny" },
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));

app.use(cors({
    origin: allowedOrigin,
    credentials: false,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"]
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/loans", loanRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => {
    res.json({
        project: "SmartLib",
        status: "Running"
    });
});

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "SmartLib backend is working!"
    });
});

app.get("/api/db-health", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW() AS current_time");

        res.json({
            success: true,
            message: "PostgreSQL connected successfully!",
            databaseTime: result.rows[0].current_time
        });
    } catch (error) {
        console.error("Database error:", error.message);

        res.status(500).json({
            success: false,
            message: "Database connection failed"
        });
    }
});

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API route not found."
    });
});

app.use((error, req, res, next) => {
    console.error("Unhandled request error:", error.message);

    if (res.headersSent) {
        return next(error);
    }

    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
        ? error.status
        : 500;

    return res.status(status).json({
        success: false,
        message: status === 400 ? "Invalid request body." : "Unexpected server error."
    });
});

export default app;
