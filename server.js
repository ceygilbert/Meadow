import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distServerPath = path.join(__dirname, "dist", "server.cjs");
const distIndexPath = path.join(__dirname, "dist", "index.html");

if (!fs.existsSync(distServerPath) || !fs.existsSync(distIndexPath)) {
  console.log("[Startup] Building frontend and backend bundle...");
  execSync("npm run build", { cwd: __dirname, stdio: "inherit" });
}

const require = createRequire(import.meta.url);
require(distServerPath);
