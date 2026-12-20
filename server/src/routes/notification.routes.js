import express from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { getNotifications, markNotificationRead } from "../controllers/extras.controller.js";

const router = express.Router();
router.use(authenticate);
router.get("/", getNotifications);
router.patch("/:id/read", markNotificationRead);

export default router;
