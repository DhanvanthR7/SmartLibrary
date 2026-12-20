
import express from "express";
import rateLimit from "express-rate-limit";

import {
    register,
    registerLibrarian,
    verifyRegistrationOtp,
    login,
    requestPasswordReset,
    completePasswordReset,
    getCurrentUser,
    logout
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { getLibraryCard } from "../controllers/extras.controller.js";

const router = express.Router();


// REGISTRATION RATE LIMITER
const registrationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many registration attempts. Try again later."
    }
});


// LOGIN RATE LIMITER
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts. Try again later."
    }
});


// OTP RATE LIMITER
const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many OTP attempts. Try again later."
    }
});

const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many password reset attempts. Try again later." }
});


// STUDENT REGISTRATION
router.post("/register", registrationLimiter, register);


// LIBRARIAN REGISTRATION
router.post(
    "/register-librarian",
    registrationLimiter,
    registerLibrarian
);


// EMAIL OTP VERIFICATION
router.post(
    "/verify-registration",
    otpLimiter,
    verifyRegistrationOtp
);


// LOGIN
router.post("/login", loginLimiter, login);
router.post("/password-reset/request", passwordResetLimiter, requestPasswordReset);
router.post("/password-reset/complete", otpLimiter, completePasswordReset);


// CHECK LOGIN SESSION
router.get("/me", authenticate, getCurrentUser);
router.get("/library-card", authenticate, getLibraryCard);


// LOGOUT
router.post("/logout", authenticate, logout);


export default router;
