import "dotenv/config";
if (process.env.DB_PORT === "3006") {
  process.env.DB_PORT = "3306";
}
import express from "express";
import path from "path";
import fs from "fs";
import bcrypt from "bcryptjs";
import { randomUUID as uuidv4 } from "crypto";
import { createClient } from "@supabase/supabase-js";
import { testDbConnection, isMysqlConfigured, query, execute } from "./server/db";
import { authRouter } from "./server/auth";
import { uploadRouter, mediaRouter } from "./server/upload";
import { apiRouter } from "./server/api";

process.on("uncaughtException", (err) => {
  console.error("[Server] Uncaught Exception:", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("[Server] Unhandled Rejection:", reason);
});

function createApp() {
  const app = express();

  app.use(express.json({ limit: "20mb" }));

  // Serve uploaded images statically (non-fatal if filesystem is read-only)
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  try {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
  } catch (err: any) {
    console.warn("[Server] Could not create uploads directory:", err?.message || err);
  }
  app.use("/uploads", express.static(uploadsDir));

  // Lightweight health check endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Mount API Routers
  app.use("/api/auth", authRouter);
  app.use("/api/upload", uploadRouter);
  app.use("/api/media", mediaRouter);
  app.use("/api", apiRouter);

  // API Route for logging login events
  app.post("/api/log-login", (req, res) => {
    try {
      const { email, role, timestamp, ip, userAgent } = req.body;
      const logEntry = `[${timestamp}] - User: ${email} | Role: ${role} | IP: ${ip || 'N/A'} | UserAgent: ${userAgent || 'N/A'}\n`;
      
      const logFilePath = path.join(process.cwd(), "login_logs.txt");
      fs.appendFileSync(logFilePath, logEntry, "utf8");
      
      res.json({ success: true, message: "Log saved successfully" });
    } catch (error) {
      console.error("Error writing to log file:", error);
      res.status(500).json({ success: false, error: "Failed to write log" });
    }
  });


  // API Route for admin to create user (MySQL primary, Supabase fallback only if MySQL not configured)
  app.post("/api/admin/create-user", async (req, res) => {
    try {
      const { email, password, full_name, phone, role, address } = req.body;
      if (!email || !password) {
        return res.status(400).json({ success: false, error: "Email and password are required." });
      }

      const cleanEmail = String(email).toLowerCase().trim();
      const assignedRole = role === "admin" || role === "superadmin" ? role : "customer";

      if (isMysqlConfigured()) {
        const existing = await query<any>("SELECT id FROM profiles WHERE email = ? LIMIT 1", [cleanEmail]);
        if (existing.length > 0) {
          return res.status(400).json({ success: false, error: "An account with this email already exists." });
        }
        const newId = uuidv4();
        const hashedPassword = await bcrypt.hash(String(password), 10);
        await execute(
          `INSERT INTO profiles (id, email, password_hash, full_name, phone, address, role, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
          [newId, cleanEmail, hashedPassword, full_name || "", phone || "", address || "", assignedRole]
        );
        return res.json({
          success: true,
          user: { id: newId, email: cleanEmail, full_name: full_name || "", phone: phone || "", address: address || "", role: assignedRole },
        });
      }

      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!supabaseServiceKey || !supabaseUrl) {
        return res.status(503).json({ success: false, error: "MySQL database is not configured on the server." });
      }

      const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { autoRefreshToken: false, persistSession: false }
      });
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name, phone }
      });
      if (authError) throw authError;

      const { error: profileError } = await supabaseAdmin
        .from('profiles')
        .upsert([{ id: authData.user.id, email: cleanEmail, full_name, phone, address, role: assignedRole }], { onConflict: 'id' });
      if (profileError) throw profileError;

      res.json({ success: true, user: authData.user });
    } catch (error: any) {
      console.error(error);
      res.status(400).json({ success: false, error: error.message });
    }
  });

  // API Route for admin to update user (MySQL primary, Supabase fallback only if MySQL not configured)
  app.post("/api/admin/update-user", async (req, res) => {
    try {
      const { id, password, full_name, phone, role, address } = req.body;
      if (!id) {
        return res.status(400).json({ success: false, error: "User ID is required." });
      }

      if (isMysqlConfigured()) {
        const updates: string[] = [];
        const params: any[] = [];
        if (full_name !== undefined) { updates.push("full_name = ?"); params.push(full_name); }
        if (phone !== undefined) { updates.push("phone = ?"); params.push(phone); }
        if (role !== undefined && ["admin", "superadmin", "customer"].includes(role)) {
          updates.push("role = ?");
          params.push(role);
        }
        if (address !== undefined) { updates.push("address = ?"); params.push(address); }
        if (password && String(password).trim() !== "") {
          const hashed = await bcrypt.hash(String(password), 10);
          updates.push("password_hash = ?");
          params.push(hashed);
        }
        if (updates.length > 0) {
          params.push(id);
          await execute(`UPDATE profiles SET ${updates.join(", ")}, updated_at = NOW() WHERE id = ?`, params);
        }
        return res.json({ success: true });
      }

      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!supabaseServiceKey || !supabaseUrl) {
        return res.status(503).json({ success: false, error: "MySQL database is not configured on the server." });
      }

      const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { autoRefreshToken: false, persistSession: false }
      });
      if (password && password.trim() !== '') {
        const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, { password });
        if (authError) throw authError;
      }
      const updateData: any = { full_name, phone, role };
      if (address !== undefined) updateData.address = address;
      const { error: profileError } = await supabaseAdmin.from('profiles').update(updateData).eq('id', id);
      if (profileError) throw profileError;

      res.json({ success: true });
    } catch (error: any) {
      console.error(error);
      res.status(400).json({ success: false, error: error.message });
    }
  });

  return app;
}

function resolveDevPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port" && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (args[i].startsWith("--port=")) {
      const parsed = Number(args[i].slice("--port=".length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  if (Number.isFinite(envPort) && envPort > 0) return envPort;
  return 3000;
}

function startServer() {
  const app = createApp();

  // Only run Vite dev middleware when explicitly executed via `tsx server.ts` in development.
  // Under Hostinger LiteSpeed `lsnode`, process.argv[1] may be `/usr/local/lsws/fcgi-bin/lsnode.js`
  // and NODE_ENV may be unset — checking for `server.ts` ensures production NEVER imports Vite.
  const entryScript = process.argv[1] || "";
  const isDevTsx =
    entryScript.endsWith("server.ts") &&
    process.env.NODE_ENV !== "production" &&
    process.env.IS_BUNDLED_SERVER !== "true";
  const isProduction = !isDevTsx;

  if (isProduction) {
    const candidateDistDir = typeof __dirname !== "undefined" ? path.resolve(__dirname) : "";
    const candidateDistCwd = path.join(process.cwd(), "dist");
    const distPath =
      candidateDistDir && fs.existsSync(path.join(candidateDistDir, "index.html"))
        ? candidateDistDir
        : fs.existsSync(path.join(candidateDistCwd, "index.html"))
          ? candidateDistCwd
          : process.cwd();

    app.use(express.static(distPath));

    // Express 5 compatible SPA fallback (never intercept /api/* with index.html)
    app.use((req, res) => {
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
      }
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(500).json({ error: "Frontend build (dist/index.html) not found on server." });
    });

    // Listen synchronously without Number() or "0.0.0.0" so LiteSpeed lsnode / Passenger socket binding works
    const listenTarget = process.env.PORT || 3000;
    app.listen(listenTarget, () => {
      console.log(`Server running in production mode on port ${listenTarget}`);
    });

    // Warm up MySQL connection asynchronously so startup is never blocked
    testDbConnection().catch((err) => {
      console.warn("[MySQL] Background startup check failed:", err?.message || err);
    });
    return;
  }

  // Local TypeScript development server (tsx server.ts):
  // Bind port immediately so readiness probes succeed right away while Vite finishes initializing.
  const vitePromise = import("vite")
    .then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      })
    )
    .catch((err) => {
      console.error("[Server] Failed to initialize Vite dev middleware:", err);
      throw err;
    });

  app.use((req, res, next) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
    }
    vitePromise
      .then((vite) => vite.middlewares(req, res, next))
      .catch(next);
  });

  const devPort = resolveDevPort();
  app.listen(devPort, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${devPort}`);
  });

  testDbConnection().catch((err) => {
    console.warn("[MySQL] Background startup check failed:", err?.message || err);
  });
}

startServer();
