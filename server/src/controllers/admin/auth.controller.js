import { User } from "../../models/user.model.js";
import jwt from "jsonwebtoken";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getJwtSecret } from "../../utils/jwtSecret.js";
import { recordLoginSecurityEvent } from "../../services/loginSecurityLog.service.js";
import { sanitizeLoginSecurityMetadata } from "../../utils/loginSecurityMetadata.js";

// Generate JWT Token
const generateToken = (userId) => {
  return jwt.sign({ userId }, getJwtSecret(), {
    expiresIn: "7d",
  });
};

// Login User
export const loginUser = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { username, password } = body;
  const securityMetadata = body.securityMetadata || {};
  const loginUsername = typeof username === "string" ? username.trim().slice(0, 50) : "";
  const loginPassword = typeof password === "string" ? password : "";
  const sanitizedMetadata = sanitizeLoginSecurityMetadata(securityMetadata);

  if (
    sanitizedMetadata.locationStatus !== "granted"
    || sanitizedMetadata.gpsLatitude === null
    || sanitizedMetadata.gpsLongitude === null
  ) {
    await recordLoginSecurityEvent({
      req,
      eventType: "login_failed",
      username: loginUsername,
      failureReason: "location_required",
      securityMetadata,
    });
    return res.status(403).json({
      success: false,
      message: "Aktifkan izin lokasi/GPS di browser untuk melanjutkan login.",
    });
  }

  if (!sanitizedMetadata.deviceFingerprint) {
    await recordLoginSecurityEvent({
      req,
      eventType: "login_failed",
      username: loginUsername,
      failureReason: "device_fingerprint_required",
      securityMetadata,
    });
    return res.status(403).json({
      success: false,
      message: "Sidik perangkat tidak dapat dibaca. Coba gunakan browser terbaru.",
    });
  }

  // Validasi input
  if (!loginUsername || !loginPassword) {
    await recordLoginSecurityEvent({
      req,
      eventType: "login_failed",
      username: loginUsername,
      failureReason: "missing_credentials",
      securityMetadata,
    });
    return res.status(400).json({
      success: false,
      message: "Username dan password harus diisi",
    });
  }

  try {
    // Cari user berdasarkan username
    const user = await User.findOne({ username: loginUsername });

    if (!user) {
      await recordLoginSecurityEvent({
        req,
        eventType: "login_failed",
        username: loginUsername,
        failureReason: "invalid_credentials",
        securityMetadata,
      });
      return res.status(401).json({
        success: false,
        message: "Username atau password salah",
      });
    }

    // Cek apakah user aktif
    if (!user.isActive) {
      await recordLoginSecurityEvent({
        req,
        eventType: "login_failed",
        user,
        failureReason: "inactive_account",
        securityMetadata,
      });
      return res.status(401).json({
        success: false,
        message: "Akun tidak aktif",
      });
    }

    // Verifikasi password
    const isPasswordValid = await user.comparePassword(loginPassword);

    if (!isPasswordValid) {
      await recordLoginSecurityEvent({
        req,
        eventType: "login_failed",
        user,
        failureReason: "invalid_credentials",
        securityMetadata,
      });
      return res.status(401).json({
        success: false,
        message: "Username atau password salah",
      });
    }

    // Generate JWT token
    const token = generateToken(user._id);
    await recordLoginSecurityEvent({ req, eventType: "login_success", user, securityMetadata });

    // Return success response
    res.status(200).json({
      success: true,
      message: "Login berhasil",
      data: {
        user: user.toJSON(),
        token,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    const statusCode = error.statusCode === 503 ? 503 : 500;
    res.status(statusCode).json({
      success: false,
      message: statusCode === 503
        ? "Login sementara tidak tersedia karena pencatatan keamanan gagal. Coba lagi."
        : "Terjadi kesalahan server",
    });
  }
});

// Register User (optional, untuk staff)
export const registerUser = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { username, password, name } = body;
  const requestedRole = body.role;

  // Validasi input
  if (typeof username !== "string" || typeof password !== "string" || typeof name !== "string"
    || !username.trim() || !password || !name.trim()) {
    return res.status(400).json({
      success: false,
      message: "Username, password, dan nama harus diisi",
    });
  }

  if (requestedRole && !["staff", "operator"].includes(requestedRole)) {
    return res.status(400).json({
      success: false,
      message: "Pendaftaran hanya dapat membuat akun Staff atau Operator",
    });
  }

  try {
    const normalizedUsername = username.trim();
    const normalizedName = name.trim();
    // Cek apakah username sudah ada
    const existingUser = await User.findOne({ username: normalizedUsername });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Username sudah digunakan",
      });
    }

    // Buat user baru
    const newUser = new User({
      username: normalizedUsername,
      password,
      name: normalizedName,
      role: requestedRole || "staff",
    });

    await newUser.save();

    // Generate JWT token
    const token = generateToken(newUser._id);

    res.status(201).json({
      success: true,
      message: "Registrasi berhasil",
      data: {
        user: newUser.toJSON(),
        token,
      },
    });
  } catch (error) {
    console.error("Register error:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan server",
      error: error.message,
    });
  }
});

// Get Current User
export const getCurrentUser = asyncHandler(async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    res.status(200).json({
      success: true,
      data: {
        user: user.toJSON(),
      },
    });
  } catch (error) {
    console.error("Get current user error:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan server",
      error: error.message,
    });
  }
});

// Logout User (optional, untuk clear token di client)
export const logoutUser = asyncHandler(async (req, res) => {
  await recordLoginSecurityEvent({ req, eventType: "logout", user: req.user });
  res.status(200).json({
    success: true,
    message: "Logout berhasil",
  });
});
