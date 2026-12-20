
import express from "express";
import {
    getBooks,
    getManagedBooks,
    createBook,
    updateBook,
    setBookApproval
} from "../controllers/book.controller.js";
import { getFeaturedBooks } from "../controllers/extras.controller.js";
import { authenticate, requireRole } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get("/featured", getFeaturedBooks);

// Get all approved books with search and filters
router.get("/", getBooks);

router.get("/manage", authenticate, requireRole("librarian", "admin", "super_admin"), getManagedBooks);
router.post("/", authenticate, requireRole("librarian", "admin", "super_admin"), createBook);
router.put("/:bookId", authenticate, requireRole("librarian", "admin", "super_admin"), updateBook);
router.patch("/:bookId/approval", authenticate, requireRole("librarian", "admin", "super_admin"), setBookApproval);

export default router;
