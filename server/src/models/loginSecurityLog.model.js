import mongoose, { Schema } from "mongoose";

const loginSecurityLogSchema = new Schema(
  {
    eventType: {
      type: String,
      enum: ["login_success", "login_failed", "logout"],
      required: true,
      index: true,
    },
    isSuccess: { type: Boolean, required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    username: { type: String, default: "", trim: true, maxlength: 80, index: true },
    displayName: { type: String, default: "", trim: true, maxlength: 120 },
    role: { type: String, default: "", trim: true, maxlength: 40 },
    failureReason: { type: String, default: "", trim: true, maxlength: 80 },
    ipAddress: { type: String, default: "", trim: true, maxlength: 64, index: true },
    ipCity: { type: String, default: "", trim: true, maxlength: 120 },
    ipRegion: { type: String, default: "", trim: true, maxlength: 120 },
    ipCountry: { type: String, default: "", trim: true, maxlength: 120 },
    ipCountryCode: { type: String, default: "", trim: true, maxlength: 8 },
    ipTimezone: { type: String, default: "", trim: true, maxlength: 80 },
    ipOrganization: { type: String, default: "", trim: true, maxlength: 160 },
    ipLatitude: { type: Number, default: null },
    ipLongitude: { type: Number, default: null },
    locationSource: { type: String, default: "", trim: true, maxlength: 40 },
    gpsLatitude: { type: Number, default: null },
    gpsLongitude: { type: Number, default: null },
    gpsAccuracy: { type: Number, default: null },
    gpsProvider: { type: String, default: "", trim: true, maxlength: 40 },
    locationStatus: { type: String, default: "", trim: true, maxlength: 20 },
    deviceFingerprint: { type: String, default: "", trim: true, maxlength: 64, index: true },
    screenResolution: { type: String, default: "", trim: true, maxlength: 40 },
    browserLanguage: { type: String, default: "", trim: true, maxlength: 40 },
    deviceTimezone: { type: String, default: "", trim: true, maxlength: 80 },
    deviceMemory: { type: Number, default: null },
    cpuCores: { type: Number, default: null },
    browser: { type: String, default: "", trim: true, maxlength: 80 },
    operatingSystem: { type: String, default: "", trim: true, maxlength: 80 },
    deviceType: { type: String, default: "", trim: true, maxlength: 30 },
    userAgent: { type: String, default: "", trim: true, maxlength: 700 },
    requestPath: { type: String, default: "", trim: true, maxlength: 180 },
    requestMethod: { type: String, default: "", trim: true, maxlength: 12 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

loginSecurityLogSchema.index({ createdAt: -1 });
loginSecurityLogSchema.index({ isSuccess: 1, createdAt: -1 });
loginSecurityLogSchema.index({ username: 1, createdAt: -1 });
loginSecurityLogSchema.index({ ipAddress: 1, createdAt: -1 });

export const LoginSecurityLog = mongoose.model("LoginSecurityLog", loginSecurityLogSchema);
