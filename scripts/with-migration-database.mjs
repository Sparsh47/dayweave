// Execute a database command with credentials carried only in the child environment.
import { spawnSync } from "node:child_process";

let url;
try {
  url = new URL(process.env.DATABASE_URL);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error();
} catch {
  console.error("Set MIGRATION_DATABASE_URL to a PostgreSQL connection URI.");
  process.exit(1);
}

// GitHub's runner reaches this Supabase project through its session pooler.
if (url.hostname === "db.mhejmbgybculiwiebwou.supabase.co" && url.username === "postgres") {
  url.hostname = "aws-0-ap-northeast-2.pooler.supabase.com";
  url.port = "5432";
  url.username = "postgres.mhejmbgybculiwiebwou";
  url.searchParams.delete("pgbouncer");
  url.searchParams.set("sslmode", "require");
}

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Supply a database command.");
  process.exit(1);
}

const env = { ...process.env, DATABASE_URL: url.href };
if (command === "psql") {
  env.PGHOST = url.hostname;
  env.PGPORT = url.port || "5432";
  env.PGDATABASE = decodeURIComponent(url.pathname.slice(1));
  env.PGUSER = decodeURIComponent(url.username);
  env.PGPASSWORD = decodeURIComponent(url.password);
  env.PGSSLMODE = url.searchParams.get("sslmode") || "require";
  env.PGCONNECT_TIMEOUT = "15";
}
const result = spawnSync(command, args, { env, stdio: "inherit" });
if (result.error) console.error("Could not run the database command.");
process.exit(result.status ?? 1);
