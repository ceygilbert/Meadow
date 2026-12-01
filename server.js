import fs from "fs";
import http from "http";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

process.env.NODE_ENV = process.env.NODE_ENV || "production";
process.env.IS_BUNDLED_SERVER = "true";

process.on("uncaughtException", (err) => {
  console.error("[server.js] Uncaught Exception:", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("[server.js] Unhandled Rejection:", reason);
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distServerPath = path.join(__dirname, "dist", "server.cjs");

function startDiagnosticServer(reason, error) {
  console.error("[server.js] Startup fallback triggered:", reason, error || "");
  const port = process.env.PORT || 3000;
  let rootFiles = [];
  let distFiles = [];
  try {
    rootFiles = fs.readdirSync(__dirname);
  } catch {}
  try {
    distFiles = fs.readdirSync(path.join(__dirname, "dist"));
  } catch {}

  const server = http.createServer((_req, res) => {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        {
          error: reason,
          detail: error ? error.message || String(error) : null,
          nodeVersion: process.version,
          cwd: process.cwd(),
          dir: __dirname,
          rootFiles,
          distFiles,
        },
        null,
        2
      )
    );
  });
  server.listen(port, () => {
    console.log(`[server.js] Diagnostic server listening on port ${port}`);
  });
}

if (!fs.existsSync(distServerPath)) {
  startDiagnosticServer(
    "dist/server.cjs not found. The build step (npm run build) did not run during deployment.",
    null
  );
} else {
  try {
    const require = createRequire(import.meta.url);
    require(distServerPath);
  } catch (err) {
    startDiagnosticServer("Failed to load dist/server.cjs", err);
  }
}
