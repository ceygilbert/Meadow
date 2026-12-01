import "dotenv/config";
if (process.env.DB_PORT === "3006") {
  process.env.DB_PORT = "3306";
}
import express from "express";
import path from "path";
import fs from "fs";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { createClient } from "@supabase/supabase-js";
import { testDbConnection, isMysqlConfigured, query, execute } from "./server/db";
import { authRouter } from "./server/auth";
import { uploadRouter, mediaRouter } from "./server/upload";
import { apiRouter } from "./server/api";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Test MySQL/MariaDB connection if configured
  await testDbConnection();

  app.use(express.json({ limit: "20mb" }));

  // Serve uploaded images statically
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use("/uploads", express.static(uploadsDir));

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

  // Use Vite middleware ONLY when running TypeScript dev server (tsx server.ts)
  const entryScript = process.argv[1] || "";
  const isBundledServer =
    entryScript.endsWith(".cjs") ||
    entryScript.endsWith("server.js") ||
    entryScript.endsWith("app.js");
  const isProduction = process.env.NODE_ENV === "production" || isBundledServer;

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const candidateDistCwd = path.join(process.cwd(), "dist");
    const candidateDistDir = typeof __dirname !== "undefined" ? path.resolve(__dirname) : "";
    const distPath = fs.existsSync(path.join(candidateDistCwd, "index.html"))
      ? candidateDistCwd
      : candidateDistDir && fs.existsSync(path.join(candidateDistDir, "index.html"))
        ? candidateDistDir
        : process.cwd();
    app.use(express.static(distPath));
    // Express 5 compatible SPA fallback (never intercept /api/* with index.html)
    app.use((req, res) => {
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
