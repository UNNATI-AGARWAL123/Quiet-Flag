
"use strict";

/* =====================================================
   QUIET FLAG
   Complete Express + Supabase Backend
   ===================================================== */

// 1. IMPORT PACKAGES

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const dotenv = require("dotenv");
const multer = require("multer");
const crypto = require("crypto");

const rateLimit = require("express-rate-limit");

const {
    createClient
} = require("@supabase/supabase-js");

dotenv.config();

// 2. INITIAL CONFIGURATION

const app = express();

const PORT = Number(process.env.PORT) || 5000;

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY;

const STORAGE_BUCKET =
    process.env.SUPABASE_STORAGE_BUCKET || "evidence";

const AI_API_KEY = process.env.AI_API_KEY;
const AI_API_URL = process.env.AI_API_URL;
const AI_MODEL = process.env.AI_MODEL;

// 3. ENVIRONMENT VALIDATION

if (
    !SUPABASE_URL ||
    !SUPABASE_ANON_KEY ||
    !SUPABASE_SERVICE_ROLE_KEY
) {
    console.error(
        "Missing Supabase environment variables. Check .env."
    );

    process.exit(1);
}

// 4. SUPABASE CLIENTS

// Server-side administrative client.
// Never expose its service-role key to the browser.

const supabaseAdmin = createClient(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    }
);

// 5. EXPRESS MIDDLEWARE

const allowedOrigins = (
    process.env.FRONTEND_ORIGINS ||
    "http://127.0.0.1:5500,http://localhost:5500"
)
    .split(",")
    .map(origin => origin.trim());

app.use(helmet());

app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error("Origin not allowed"));
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({ limit: "1mb" }));

app.use(express.urlencoded({
    extended: true,
    limit: "1mb"
}));

app.disable("x-powered-by");

// 6. RATE LIMITING

const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many requests. Please try again later."
    }
});

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many authentication attempts."
    }
});

app.use("/api", generalLimiter);

// 7. COMMON HELPER FUNCTIONS

function sendSuccess(res, message, data = null, status = 200) {
    return res.status(status).json({
        success: true,
        message,
        data
    });
}

function sendError(res, message, status = 400) {
    return res.status(status).json({
        success: false,
        message
    });
}

function generateTrackingCode() {
    return "QF-" +
        crypto.randomBytes(16).toString("hex").toUpperCase();
}

function cleanString(value, maxLength = 5000) {
    if (typeof value !== "string") {
        return "";
    }

    return value.trim().slice(0, maxLength);
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// 8. AUTHENTICATION MIDDLEWARE

async function authenticate(req, res, next) {
    try {
        const header = req.headers.authorization || "";

        if (!header.startsWith("Bearer ")) {
            return sendError(
                res,
                "Authentication required.",
                401
            );
        }

        const token = header.slice(7).trim();

        if (!token) {
            return sendError(
                res,
                "Invalid authentication token.",
                401
            );
        }

        const {
            data,
            error
        } = await supabaseAdmin.auth.getUser(token);

        if (error || !data.user) {
            return sendError(
                res,
                "Your session is invalid or expired.",
                401
            );
        }

        req.user = data.user;
        next();

    } catch (error) {
        console.error("Authentication error:", error.message);

        return sendError(
            res,
            "Authentication failed.",
            401
        );
    }
}

// 9. OPTIONAL AUTHENTICATION

async function optionalAuth(req, res, next) {
    const header = req.headers.authorization || "";

    if (!header) {
        req.user = null;
        return next();
    }

    return authenticate(req, res, next);
}

// 10. ADMIN AUTHORIZATION

const adminEmails = (
    process.env.ADMIN_EMAILS || ""
)
    .split(",")
    .map(email => email.trim().toLowerCase())
    .filter(Boolean);

function requireAdmin(req, res, next) {
    const email = req.user?.email?.toLowerCase();

    if (!email || !adminEmails.includes(email)) {
        return sendError(
            res,
            "Administrator access required.",
            403
        );
    }

    next();
}

// 11. FILE UPLOAD CONFIGURATION

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 1
    },

    fileFilter(req, file, callback) {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf"
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return callback(
                new Error("Only JPG, PNG, WEBP and PDF files are allowed.")
            );
        }

        callback(null, true);
    }
});

// 12. ROOT ROUTE

app.get("/", (req, res) => {
    return sendSuccess(
        res,
        "Welcome to Quiet Flag Backend.",
        {
            server: "Online",
            application: "Quiet Flag"
        }
    );
});

// 13. HEALTH CHECK

app.get("/api/health", (req, res) => {
    return sendSuccess(
        res,
        "Quiet Flag API is running.",
        {
            status: "Online",
            timestamp: new Date().toISOString()
        }
    );
});

// 14. USER REGISTRATION

app.post(
    "/api/auth/register",
    authLimiter,
    async (req, res, next) => {
        try {
            const name = cleanString(req.body.name, 100);
            const email = cleanString(req.body.email, 254)
                .toLowerCase();
            const password = req.body.password;

            if (!name || !isValidEmail(email)) {
                return sendError(
                    res,
                    "Enter a valid name and email."
                );
            }

            if (
                typeof password !== "string" ||
                password.length < 8 ||
                password.length > 128
            ) {
                return sendError(
                    res,
                    "Password must contain 8 to 128 characters."
                );
            }

            const {
                data,
                error
            } = await supabaseAdmin.auth.admin.createUser({
                email,
                password,
                email_confirm: false,
                user_metadata: {
                    name
                }
            });

            if (error) {
                return sendError(
                    res,
                    error.message,
                    400
                );
            }

            return sendSuccess(
                res,
                "Registration created. Verify your email before logging in.",
                {
                    userId: data.user.id,
                    email: data.user.email
                },
                201
            );

        } catch (error) {
            next(error);
        }
    }
);

// 15. USER LOGIN

app.post(
    "/api/auth/login",
    authLimiter,
    async (req, res, next) => {
        try {
            const email = cleanString(req.body.email, 254)
                .toLowerCase();

            const password = req.body.password;

            if (!isValidEmail(email) ||
                typeof password !== "string") {
                return sendError(
                    res,
                    "Enter valid login credentials."
                );
            }

            const {
                data,
                error
            } = await supabaseAdmin.auth.signInWithPassword({
                email,
                password
            });

            if (error || !data.session) {
                return sendError(
                    res,
                    "Invalid credentials or email not verified.",
                    401
                );
            }

            return sendSuccess(
                res,
                "Login successful.",
                {
                    user: {
                        id: data.user.id,
                        email: data.user.email,
                        name: data.user.user_metadata?.name || ""
                    },
                    accessToken: data.session.access_token,
                    refreshToken: data.session.refresh_token,
                    expiresIn: data.session.expires_in
                }
            );

        } catch (error) {
            next(error);
        }
    }
);

// 16. GET CURRENT USER

app.get(
    "/api/auth/me",
    authenticate,
    (req, res) => {
        return sendSuccess(
            res,
            "Authenticated user retrieved.",
            {
                id: req.user.id,
                email: req.user.email,
                name: req.user.user_metadata?.name || ""
            }
        );
    }
);

// 17. USER LOGOUT

app.post(
    "/api/auth/logout",
    authenticate,
    async (req, res) => {
        // The browser must also clear its stored session.
        // Supabase access tokens are verified on every request.

        return sendSuccess(
            res,
            "Logout request acknowledged. Clear the client session."
        );
    }
);

// 18. SUBMIT COMPLAINT

app.post(
    "/api/complaints",
    optionalAuth,
    upload.single("evidence"),
    async (req, res, next) => {
        let uploadedPath = null;

        try {
            const category = cleanString(
                req.body.category,
                100
            );

            const description = cleanString(
                req.body.description,
                10000
            );

            const isAnonymous =
                req.body.anonymous === "true" ||
                req.body.anonymous === "1";

            if (!category || description.length < 10) {
                return sendError(
                    res,
                    "Provide a category and a complaint of at least 10 characters."
                );
            }

            const complaintId = crypto.randomUUID();
            const trackingCode = generateTrackingCode();

            let evidencePath = null;

            // Upload evidence to private Supabase storage.

            if (req.file) {
                const extensionMap = {
                    "image/jpeg": "jpg",
                    "image/png": "png",
                    "image/webp": "webp",
                    "application/pdf": "pdf"
                };

                const extension =
                    extensionMap[req.file.mimetype];

                const folder = isAnonymous
                    ? "anonymous"
                    : req.user?.id || "anonymous";

                uploadedPath =
                    `${folder}/${complaintId}-${crypto.randomUUID()}.${extension}`;

                const {
                    error: uploadError
                } = await supabaseAdmin.storage
                    .from(STORAGE_BUCKET)
                    .upload(
                        uploadedPath,
                        req.file.buffer,
                        {
                            contentType: req.file.mimetype,
                            upsert: false
                        }
                    );

                if (uploadError) {
                    throw uploadError;
                }

                evidencePath = uploadedPath;
            }

            const {
                data,
                error
            } = await supabaseAdmin
                .from("complaints")
                .insert({
                    id: complaintId,
                    tracking_code: trackingCode,
                    user_id: isAnonymous ? null : req.user?.id || null,
                    category,
                    description,
                    is_anonymous: isAnonymous,
                    evidence_path: evidencePath,
                    status: "received"
                })
                .select("id, tracking_code, status, created_at")
                .single();

            if (error) {
                throw error;
            }

            return sendSuccess(
                res,
                "Complaint submitted successfully.",
                {
                    complaint: data,
                    trackingCode
                },
                201
            );

        } catch (error) {
            // Remove uploaded evidence if complaint creation fails.

            if (uploadedPath) {
                await supabaseAdmin.storage
                    .from(STORAGE_BUCKET)
                    .remove([uploadedPath]);
            }

            next(error);
        }
    }
);

// 19. TRACK COMPLAINT

app.get(
    "/api/complaints/track/:trackingCode",
    async (req, res, next) => {
        try {
            const trackingCode = cleanString(
                req.params.trackingCode,
                100
            );

            const {
                data,
                error
            } = await supabaseAdmin
                .from("complaints")
                .select("tracking_code, category, status, created_at, updated_at")
                .eq("tracking_code", trackingCode)
                .maybeSingle();

            if (error) throw error;

            if (!data) {
                return sendError(
                    res,
                    "Complaint not found.",
                    404
                );
            }

            return sendSuccess(
                res,
                "Complaint status retrieved.",
                data
            );

        } catch (error) {
            next(error);
        }
    }
);

// 20. GET MY COMPLAINTS

app.get(
    "/api/complaints/mine",
    authenticate,
    async (req, res, next) => {
        try {
            const {
                data,
                error
            } = await supabaseAdmin
                .from("complaints")
                .select("id, category, status, tracking_code, created_at")
                .eq("user_id", req.user.id)
                .order("created_at", {
                    ascending: false
                });

            if (error) throw error;

            return sendSuccess(
                res,
                "Your complaints retrieved.",
                data
            );

        } catch (error) {
            next(error);
        }
    }
);

// 21. SUBMIT COUNSELLING REQUEST

app.post(
    "/api/counselling",
    authenticate,
    async (req, res, next) => {
        try {
            const type = cleanString(req.body.type, 100);
            const date = req.body.date;
            const time = cleanString(req.body.time, 30);
            const note = cleanString(req.body.note, 3000);

            if (!type || !date || !time) {
                return sendError(
                    res,
                    "Please provide counselling type, date and time."
                );
            }

            const parsedDate = new Date(date);

            if (
                Number.isNaN(parsedDate.getTime()) ||
                parsedDate.toISOString().slice(0, 10) !== date
            ) {
                return sendError(res, "Invalid counselling date.");
            }

            if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
                return sendError(res, "Invalid counselling time.");
            }

            const {
                data,
                error
            } = await supabaseAdmin
                .from("counselling_requests")
                .insert({
                    user_id: req.user.id,
                    type,
                    requested_date: date,
                    requested_time: time,
                    note,
                    status: "pending"
                })
                .select("id, type, requested_date, requested_time, status, created_at")
                .single();

            if (error) throw error;

            return sendSuccess(
                res,
                "Counselling request submitted.",
                data,
                201
            );

        } catch (error) {
            next(error);
        }
    }
);

// 22. GET MY COUNSELLING REQUESTS

app.get(
    "/api/counselling/mine",
    authenticate,
    async (req, res, next) => {
        try {
            const {
                data,
                error
            } = await supabaseAdmin
                .from("counselling_requests")
                .select("id, type, requested_date, requested_time, status, created_at")
                .eq("user_id", req.user.id)
                .order("created_at", {
                    ascending: false
                });

            if (error) throw error;

            return sendSuccess(
                res,
                "Counselling requests retrieved.",
                data
            );

        } catch (error) {
            next(error);
        }
    }
);

// 23. COMMUNITY POSTS - GET

app.get(
    "/api/community",
    async (req, res, next) => {
        try {
            const {
                data,
                error
            } = await supabaseAdmin
                .from("community_posts")
                .select("id, content, created_at")
                .eq("is_approved", true)
                .order("created_at", {
                    ascending: false
                })
                .limit(50);

            if (error) throw error;

            return sendSuccess(
                res,
                "Community posts retrieved.",
                data
            );

        } catch (error) {
            next(error);
        }
    }
);

// 24. COMMUNITY POSTS - CREATE

app.post(
    "/api/community",
    authenticate,
    async (req, res, next) => {
        try {
            const content = cleanString(
                req.body.content,
                3000
            );

            if (content.length < 2) {
                return sendError(
                    res,
                    "Community post is too short."
                );
            }

            const {
                data,
                error
            } = await supabaseAdmin
                .from("community_posts")
                .insert({
                    user_id: req.user.id,
                    content,
                    is_approved: false
                })
                .select("id, content, created_at")
                .single();

            if (error) throw error;

            return sendSuccess(
                res,
                "Post submitted for moderation.",
                data,
                201
            );

        } catch (error) {
            next(error);
        }
    }
);

// 25. ADMIN - UPDATE COMPLAINT STATUS

app.patch(
    "/api/admin/complaints/:id/status",
    authenticate,
    requireAdmin,
    async (req, res, next) => {
        try {
            const status = cleanString(
                req.body.status,
                50
            );

            const allowedStatuses = [
                "received",
                "under_review",
                "in_progress",
                "resolved",
                "closed"
            ];

            if (!allowedStatuses.includes(status)) {
                return sendError(
                    res,
                    "Invalid complaint status."
                );
            }

            const {
                data,
                error
            } = await supabaseAdmin
                .from("complaints")
                .update({
                    status,
                    updated_at: new Date().toISOString()
                })
                .eq("id", req.params.id)
                .select("id, status, updated_at")
                .single();

            if (error) throw error;

            return sendSuccess(
                res,
                "Complaint status updated.",
                data
            );

        } catch (error) {
            next(error);
        }
    }
);

// 26. ADMIN - GET COMPLAINTS

app.get(
    "/api/admin/complaints",
    authenticate,
    requireAdmin,
    async (req, res, next) => {
        try {
            const {
                data,
                error
            } = await supabaseAdmin
                .from("complaints")
                .select("id, category, description, is_anonymous, status, created_at, tracking_code")
                .order("created_at", {
                    ascending: false
                })
                .limit(100);

            if (error) throw error;

            return sendSuccess(
                res,
                "Admin complaint records retrieved.",
                data
            );

        } catch (error) {
            next(error);
        }
    }
);

// 27. PRIVATE EVIDENCE DOWNLOAD

app.get(
    "/api/evidence/:complaintId",
    authenticate,
    async (req, res, next) => {
        try {
            const {
                data: complaint,
                error
            } = await supabaseAdmin
                .from("complaints")
                .select("id, user_id, evidence_path")
                .eq("id", req.params.complaintId)
                .maybeSingle();

            if (error) throw error;

            if (!complaint || !complaint.evidence_path) {
                return sendError(
                    res,
                    "Evidence not found.",
                    404
                );
            }

            const isOwner = complaint.user_id === req.user.id;

            const isAdmin = adminEmails.includes(
                (req.user.email || "").toLowerCase()
            );

            if (!isOwner && !isAdmin) {
                return sendError(
                    res,
                    "You are not authorized to access this evidence.",
                    403
                );
            }

            const {
                data,
                error: storageError
            } = await supabaseAdmin.storage
                .from(STORAGE_BUCKET)
                .createSignedUrl(
                    complaint.evidence_path,
                    60
                );

            if (storageError) throw storageError;

            return sendSuccess(
                res,
                "Temporary evidence URL generated.",
                {
                    url: data.signedUrl,
                    expiresIn: 60
                }
            );

        } catch (error) {
            next(error);
        }
    }
);

// 28. AI CHAT ASSISTANT

app.post(
    "/api/ai/chat",
    async (req, res, next) => {
        try {
            if (!AI_API_KEY || !AI_API_URL || !AI_MODEL) {
                return sendError(
                    res,
                    "AI service is not configured yet.",
                    503
                );
            }

            const message = cleanString(
                req.body.message,
                4000
            );

            if (!message) {
                return sendError(
                    res,
                    "Please enter a message."
                );
            }

            const response = await fetch(AI_API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${AI_API_KEY}`
                },
                body: JSON.stringify({
                    model: AI_MODEL,
                    messages: [
                        {
                            role: "system",
                            content:
                                "You are Quiet Flag's supportive assistance chatbot. Be empathetic, non-judgmental, privacy-conscious and concise. Do not claim to be a counsellor, investigator or emergency service. Do not diagnose users. Encourage immediate local emergency assistance when someone is in immediate danger."
                        },
                        {
                            role: "user",
                            content: message
                        }
                    ]
                })
            });

            if (!response.ok) {
                console.error(
                    "AI provider returned:",
                    response.status
                );

                return sendError(
                    res,
                    "AI service is temporarily unavailable.",
                    502
                );
            }

            const result = await response.json();

            const reply =
                result.choices?.[0]?.message?.content;

            if (!reply) {
                return sendError(
                    res,
                    "AI response was empty.",
                    502
                );
            }

            return sendSuccess(
                res,
                "AI response generated.",
                {
                    reply
                }
            );

        } catch (error) {
            next(error);
        }
    }
);

// 29. UNKNOWN API ROUTE

app.use("/api", (req, res) => {
    return sendError(
        res,
        "Requested API endpoint does not exist.",
        404
    );
});

// 30. GLOBAL ERROR HANDLER

app.use((error, req, res, next) => {
    console.error(
        "Quiet Flag Error:",
        error.message
    );

    if (res.headersSent) {
        return next(error);
    }

    if (error instanceof multer.MulterError) {
        return sendError(
            res,
            error.code === "LIMIT_FILE_SIZE"
                ? "File size exceeds the 10 MB limit."
                : "File upload failed.",
            400
        );
    }

    if (
        error.message &&
        (
            error.message.includes("Only JPG") ||
            error.message.includes("Origin not allowed")
        )
    ) {
        return sendError(
            res,
            error.message,
            400
        );
    }

    return sendError(
        res,
        "An internal server error occurred.",
        500
    );
});

// 31. START SERVER

const server = app.listen(PORT, () => {
    console.log("=================================");
    console.log("       QUIET FLAG BACKEND        ");
    console.log("=================================");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
    console.log("Status: RUNNING");
    console.log("=================================");
});

// 32. GRACEFUL SHUTDOWN

process.on("SIGTERM", () => {
    console.log("Shutting down Quiet Flag server...");

    server.close(() => {
        console.log("Server closed.");
        process.exit(0);
    });
});

process.on("SIGINT", () => {
    console.log("Server stopped by user.");
    server.close(() => {
        process.exit(0);
    });
});
