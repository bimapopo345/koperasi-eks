import express from "express";
import {
  loginUser,
  registerUser,
  getCurrentUser,
  logoutUser,
} from "../controllers/admin/auth.controller.js";
import { requireAdmin, verifyToken } from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public Routes (tidak perlu authentication)
router.post("/login", loginUser);
router.post("/register", verifyToken, requireAdmin, registerUser);

// Protected Routes (perlu authentication)
router.get("/me", verifyToken, getCurrentUser);
router.post("/logout", verifyToken, logoutUser);

export default router;
