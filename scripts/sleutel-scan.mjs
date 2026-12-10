#!/usr/bin/env node
/**
 * M10-E (DEEL 11) — Zoekt geheime sleutels in de build-uitvoer. Standaard de bestanden die naar de
 * browser gaan (.output/public); met extra mappen ook de serverbundel.
 *
 *   npm run build && node scripts/sleutel-scan.mjs [map …] [--json]
 *
 * FOUT (exit 1): service_role-JWT, sb_secret_, Stripe sk_/rk_, Anthropic/OpenAI-sleutels, GitHub-,
 * Slack-, AWS-sleutels, privésleutels (PEM), Google API-sleutels; en in de browserbestanden de NAAM
 * van een servergeheim met een waarde erbij (bv. SUPABASE_SERVICE_ROLE_KEY:"…").
 * INFO (geen fout): de publieke anon-/publishable-sleutel van Supabase, Stripe pk_ — die horen in de
 * browser. Een gevonden waarde wordt nooit volledig getoond (eerste 6 tekens + lengte).
 * Exitcodes: 0 = geen geheimen; 1 = geheim gevonden; 2 = verkeerd gebruik (map ontbreekt).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const TEKSTBESTAND = /\.(m?js|cjs|css|html|json|map|txt|webmanifest|svg|xml)$/i;

/** Patronen die altijd een geheim zijn. */
export const GEHEIM = [
  { naam: "Supabase sb_secret-sleutel", re: /\bsb_secret_[A-Za-z0-9_-]{16,}/g },
  { naam: "Stripe geheime sleutel", re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { naam: "Anthropic-sleutel", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { naam: "OpenAI-sleutel", re: /\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{32,}/g },
  {
    naam: "GitHub-token",
    re: /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  },
  { naam: "Slack-token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { naam: "AWS-sleutel", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { naam: "Google API-sleutel", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { naam: "Privésleutel (PEM)", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
];
/** Publiek bedoeld (alleen ter info). */
export const PUBLIEK = [
  { naam: "Supabase publishable-sleutel", re: /\bsb_publishable_[A-Za-z0-9_-]{16,}/g },
  { naam: "Stripe publieke sleutel", re: /\bpk_(?:live|test)_[A-Za-z0-9]{16,}/g },
];
/** Namen van servergeheimen: in de browser verdacht als er een waarde naast staat. */
export const SERVERNAMEN = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "SERVICE_ROLE_KEY",
  "LOVABLE_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "VAPID_PRIVATE_KEY",
  "STRIPE_SECRET_KEY",
  "MOLLIE_API_KEY",
  "RESEND_API_KEY",
  "CRON_SECRET",
  "SUPABASE_DB_URL",
  "DATABASE_URL",
];

const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

export const maskeer = (w) => `${String(w).slice(0, 6)}… (${String(w).length} tekens)`;

/** Scant één tekst. `browser`: bestand gaat naar de browser (strengere regel voor servernamen). */
export function scanTekst(tekst, { browser = true } = {}) {
  const uit = [];
  for (const { naam, re } of GEHEIM)
    for (const m of tekst.matchAll(re)) uit.push({ ernst: "FOUT", naam, waarde: m[0] });
  for (const { naam, re } of PUBLIEK)
    for (const m of tekst.matchAll(re)) uit.push({ ernst: "INFO", naam, waarde: m[0] });
  for (const m of tekst.matchAll(JWT)) {
    let rol = "onbekend";
    try {
      rol = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"))?.role ?? "onbekend";
    } catch {
      /* geen geldige JWT */
    }
    if (rol === "anon")
      uit.push({ ernst: "INFO", naam: "Supabase anon-JWT (publiek)", waarde: m[0] });
    else uit.push({ ernst: "FOUT", naam: `JWT met rol "${rol}"`, waarde: m[0] });
  }
  if (browser)
    for (const n of SERVERNAMEN) {
      const re = new RegExp(`\\b${n}\\b["']?\\s*[:=]\\s*["'\`]([^"'\`\\s]{12,})["'\`]`, "g");
      for (const m of tekst.matchAll(re))
        uit.push({ ernst: "FOUT", naam: `${n} met een waarde in de browserbundel`, waarde: m[1] });
    }
  return uit;
}

function* bestanden(map) {
  for (const n of readdirSync(map)) {
    const p = path.join(map, n);
    const s = statSync(p);
    if (s.isDirectory()) yield* bestanden(p);
    else if (TEKSTBESTAND.test(n) && s.size < 20_000_000) yield p;
  }
}

/** Scant mappen; geeft { vondsten, aantalBestanden }. De eerste map geldt als browsermap. */
export function scanMappen(mappen, { browserMappen = [mappen[0]] } = {}) {
  const vondsten = [];
  let aantal = 0;
  for (const map of mappen)
    for (const p of bestanden(map)) {
      aantal++;
      const browser = browserMappen.some((b) => p.startsWith(path.resolve(b)) || p.startsWith(b));
      for (const v of scanTekst(readFileSync(p, "utf8"), { browser }))
        vondsten.push({ ...v, bestand: p, waarde: maskeer(v.waarde) });
    }
  return { vondsten, aantalBestanden: aantal };
}

const isHoofd =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isHoofd) {
  const args = process.argv.slice(2);
  const mappen = args.filter((a) => !a.startsWith("--"));
  if (!mappen.length) mappen.push(".output/public");
  for (const m of mappen)
    if (!existsSync(m)) {
      console.error(`Map ${m} bestaat niet (eerst npm run build).`);
      process.exit(2);
    }
  const { vondsten, aantalBestanden } = scanMappen(mappen.map((m) => path.resolve(m)));
  const fouten = vondsten.filter((v) => v.ernst === "FOUT");
  if (args.includes("--json")) console.log(JSON.stringify({ aantalBestanden, vondsten }, null, 2));
  else {
    console.log(`Sleutelscan: ${aantalBestanden} bestanden in ${mappen.join(", ")}`);
    for (const v of vondsten)
      console.log(
        `${v.ernst.padEnd(4)}  ${v.naam}  ${path.relative(process.cwd(), v.bestand)}  ${v.waarde}`,
      );
    console.log(
      fouten.length ? `\n${fouten.length} geheim(en) gevonden.` : "\nGeen geheimen gevonden.",
    );
  }
  process.exit(fouten.length ? 1 : 0);
}
