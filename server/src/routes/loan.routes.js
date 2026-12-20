
import express from "express";

import {
    requestLoan,
    getMyLoans,
    getMyFines,
    getPendingRequests,
    reviewLoanRequest,
    getBranchLoans,
    issueLoan,
    returnLoan
} from "../controllers/loan.controller.js";
import { getMyWaitlist, joinWaitlist, scanLibraryCard } from "../controllers/extras.controller.js";

import {
    authenticate,
    requireRole
} from "../middleware/auth.middleware.js";

const router = express.Router();


// ==========================================
// STUDENT ROUTES
// ==========================================

router.get("/my-waitlist", authenticate, requireRole("student"), getMyWaitlist);
router.post("/waitlist", authenticate, requireRole("student"), joinWaitlist);
router.post("/scan-card", authenticate, requireRole("librarian", "admin", "super_admin"), scanLibraryCard);

// Request to borrow a book
router.post(
    "/request",
    authenticate,
    requireRole("student"),
    requestLoan
);

// View personal borrowing history
router.get(
    "/my-loans",
    authenticate,
    requireRole("student"),
    getMyLoans
);

router.get(
    "/my-fines",
    authenticate,
    requireRole("student"),
    getMyFines
);


// ==========================================
// LIBRARIAN ROUTES
// ==========================================

// View pending borrowing requests
router.get(
    "/pending-requests",
    authenticate,
    requireRole("librarian", "admin", "super_admin"),
    getPendingRequests
);

// Approve or reject a borrowing request
router.patch(
    "/:loanId/review",
    authenticate,
    requireRole("librarian", "admin", "super_admin"),
    reviewLoanRequest
);

router.get(
    "/records",
    authenticate,
    requireRole("librarian", "admin", "super_admin"),
    getBranchLoans
);

router.patch(
    "/:loanId/issue",
    authenticate,
    requireRole("librarian", "admin", "super_admin"),
    issueLoan
);

router.patch(
    "/:loanId/return",
    authenticate,
    requireRole("librarian", "admin", "super_admin"),
    returnLoan
);

export default router;
