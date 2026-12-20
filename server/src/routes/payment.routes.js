import express from "express";
import { authenticate, requireRole } from "../middleware/auth.middleware.js";
import {
    getPaymentConfig,
    getMyFinePayments,
    submitFinePayment,
    getPendingFinePayments,
    reviewFinePayment
} from "../controllers/extras.controller.js";

const router = express.Router();
router.get("/config", getPaymentConfig);
router.get("/mine", authenticate, requireRole("student"), getMyFinePayments);
router.post("/fine-submissions", authenticate, requireRole("student"), submitFinePayment);
router.get("/pending", authenticate, requireRole("librarian", "admin", "super_admin"), getPendingFinePayments);
router.patch("/:id/review", authenticate, requireRole("librarian", "admin", "super_admin"), reviewFinePayment);

export default router;
