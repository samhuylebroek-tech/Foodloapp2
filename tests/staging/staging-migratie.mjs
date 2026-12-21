/**
 * M7 — Test van scripts/staging/staging-migratie.mjs tegen een nep-Management API op PGlite.
 * Nooit een echte dienst: de nep-API luistert op 127.0.0.1 en voert de SQL uit op een lokale
 * replica van het schema (supabase/migrations + drizzle + basislijn 0002a), zoals de RLS-tests.
 *
 *   PGLITE_DIR=<map> node tests/staging/staging-migratie.mjs
 * Exitcode 0 = alle gevallen zoals verwacht.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bouwDatabank } from "../rls/databank.mjs";
import { startNepApi } from "../../scripts/staging/nep-management-api.mjs";
import { productieRefs } from "../../scripts/staging/veiligheid.mjs";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, "../..");
const SCRIPT = path.join(REPO, "scripts/staging/staging-migratie.mjs");
const TOKEN = "nep-token-alleen-lokaal-7f3a9c";
const STAGING = "stagingstagingstagin"; // 20 letters
const ANDER = "anderprojectzonderst"; // 20 letters, naam zonder "staging"
const UIT = mkdtempSync(path.join(tmpdir(), "staging-test-"));

const basis = readFileSync(
  path.join(REPO, "docs/foodloapp-v2/migratie-voorstel/0002a_basislijn_recepten_fotos.up.sql"),
  "utf8",
);
const { db, fouten } = await bouwDatabank({ extraNaMigraties: basis });
if (fouten.length) {
  console.error(fouten);
  process.exit(2);
}
const api = await startNepApi({
  db,
  projecten: { [STAGING]: "foodlo-staging", [ANDER]: "foodlo-productie" },
  token: TOKEN,
});

/** Draait het script (async: de nep-API draait in dit proces). */
function draai(args, env = {}) {
  return new Promise((klaar) => {
    const kind = spawn(process.execPath, [SCRIPT, ...args], {
      env: { PATH: process.env["PATH"] ?? "", ...env },
    });
    let uit = "";
    let fout = "";
    kind.stdout.on("data", (d) => (uit += d));
    kind.stderr.on("data", (d) => (fout += d));
    kind.on("close", (code) => klaar({ code, uit, fout }));
  });
}

let afwijkingen = 0;
const meld = (ok, tekst) => {
  if (!ok) afwijkingen++;
  console.log(`${ok ? "OK  " : "FOUT"}  ${tekst}`);
};
const geenToken = (...teksten) => teksten.every((t) => !String(t).includes(TOKEN));
const rapport = (naam) => path.join(UIT, naam);
const verzoeken = () => api.logboek.length;

// 1. Zonder --project-ref: geweigerd, niets verstuurd.
{
  const n = verzoeken();
  const r = await draai([]);
  meld(
    r.code === 2 && /project-ref/.test(r.fout) && verzoeken() === n,
    "zonder --project-ref: exit 2, geen verzoek",
  );
}
// 2. Ongeldige ref.
{
  const r = await draai(["--project-ref", "PROD-123"]);
  meld(r.code === 2 && /Ongeldige projectref/.test(r.fout), "ongeldige ref: exit 2");
}
// 3. Gekende productieref (uit de repo-configuratie; de waarde wordt nergens getoond).
{
  const refs = [...productieRefs(REPO)];
  if (!refs.length) meld(true, "productieref: geen ref in de configuratie gevonden (overgeslagen)");
  else {
    const n = verzoeken();
    const r = await draai(["--project-ref", refs[0], "--uitvoeren", "--api", api.url], {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    });
    meld(
      r.code === 2 && /productieproject/.test(r.fout) && verzoeken() === n,
      `gekende productieref (${refs.length} in de configuratie): exit 2, geen verzoek`,
    );
  }
}
// 4. Andere API dan Supabase of een lokale nep-API: geweigerd.
{
  const r = await draai(
    ["--project-ref", STAGING, "--uitvoeren", "--api", "https://voorbeeld.test"],
    {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    },
  );
  meld(r.code === 2 && /--api/.test(r.fout), "vreemde --api: exit 2");
}
// 5. Rapport in de repository: geweigerd.
{
  const r = await draai(["--project-ref", STAGING, "--rapport", path.join(REPO, "rapport.md")]);
  meld(
    r.code === 2 &&
      /buiten de repository/.test(r.fout) &&
      !existsSync(path.join(REPO, "rapport.md")),
    "rapport in de repo: exit 2",
  );
}
// 6. Droog is de standaard: geen netwerk, plan in het rapport.
{
  const n = verzoeken();
  const p = rapport("droog.md");
  const r = await draai(["--project-ref", STAGING, "--rapport", p, "--api", api.url], {
    SUPABASE_ACCESS_TOKEN: TOKEN,
  });
  const tekst = existsSync(p) ? readFileSync(p, "utf8") : "";
  meld(
    r.code === 0 &&
      verzoeken() === n &&
      /droog/.test(tekst) &&
      /0027_lid_koppelen\.up\.sql/.test(tekst),
    "standaard droog: exit 0, geen verzoek, plan met 0009/0010/0027 in het rapport",
  );
  meld(geenToken(r.uit, r.fout, tekst), "droog: token nergens in uitvoer of rapport");
}
// 7. --uitvoeren zonder token: geweigerd.
{
  const n = verzoeken();
  const r = await draai(["--project-ref", STAGING, "--uitvoeren", "--api", api.url]);
  meld(
    r.code === 2 && /SUPABASE_ACCESS_TOKEN/.test(r.fout) && verzoeken() === n,
    "uitvoeren zonder token: exit 2, geen verzoek",
  );
}
// 8. Project zonder "staging" in de naam: één GET, geen SQL.
{
  const n = verzoeken();
  const p = rapport("ander.md");
  const r = await draai(["--project-ref", ANDER, "--uitvoeren", "--api", api.url, "--rapport", p], {
    SUPABASE_ACCESS_TOKEN: TOKEN,
  });
  const nieuw = api.logboek.slice(n);
  meld(
    r.code === 2 && /staging/.test(r.fout) && nieuw.length === 1 && nieuw[0].methode === "GET",
    'naam zonder "staging": exit 2, alleen de projectvraag, geen SQL',
  );
}
// 9. Echte repetitie op de nep-staging: up → controles → down → gelijk → up → controles.
{
  const n = verzoeken();
  const p = rapport("staging.md");
  const t = Date.now();
  const r = await draai(
    ["--project-ref", STAGING, "--uitvoeren", "--api", api.url, "--rapport", p],
    {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    },
  );
  const tekst = existsSync(p) ? readFileSync(p, "utf8") : "";
  const sql = api.logboek.slice(n).filter((x) => x.methode === "POST");
  meld(
    r.code === 0 && /Resultaat: geslaagd/.test(tekst),
    `volledige repetitie: exit 0 (${Date.now() - t} ms, ${sql.length} SQL-verzoeken)`,
  );
  if (r.code !== 0) console.log(r.uit, r.fout);
  meld(
    /Na down exact gelijk aan vóór .*weg 0, erbij 0/.test(tekst),
    "na down: schema exact gelijk aan vóór",
  );
  meld(/Tweede up exact gelijk aan de eerste/.test(tekst), "tweede up: exact gelijk aan de eerste");
  meld(
    (tekst.match(/✓ na (tweede )?up: /g) ?? []).length === 8,
    "runbookcontroles: 4 na up + 4 na tweede up geslaagd",
  );
  meld(
    geenToken(r.uit, r.fout, tekst, JSON.stringify(api.logboek)),
    "token nergens in uitvoer, rapport of logboek",
  );
  const staat = await db.query("SELECT to_regclass('public.lid_koppelingen') IS NOT NULL AS ok");
  meld(staat.rows[0].ok === true, "na afloop staat de bundel erop (0027 aanwezig)");
}
// 10. Tweede keer: de bundel staat er al → stoppen vóór enige wijziging.
{
  const n = verzoeken();
  const p = rapport("tweede.md");
  const r = await draai(
    ["--project-ref", STAGING, "--uitvoeren", "--api", api.url, "--rapport", p],
    {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    },
  );
  const sql = api.logboek.slice(n).filter((x) => x.methode === "POST");
  meld(
    r.code === 1 && /nog_niet_uitgevoerd/.test(r.uit) && sql.length === 1,
    "al uitgevoerd: exit 1 na alleen de vereistencontrole (geen up of down)",
  );
}

await api.stop();
await db.close();

// 11. Een .down die iets laat staan: STOP na de vergelijking, geen tweede up, exit 1.
{
  const { db: db2 } = await bouwDatabank({ extraNaMigraties: basis });
  const api2 = await startNepApi({
    db: db2,
    projecten: { [STAGING]: "foodlo-staging" },
    token: TOKEN,
    naQuery: async (q) => {
      if (
        /DROP TABLE IF EXISTS public\.persoonlijke_voeding|DROP TABLE public\.persoonlijke_voeding/i.test(
          q,
        )
      )
        await db2.exec("CREATE TABLE public.achtergebleven (id int)");
    },
  });
  const p = rapport("rest.md");
  const r = await draai(
    ["--project-ref", STAGING, "--uitvoeren", "--api", api2.url, "--rapport", p],
    {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    },
  );
  const tekst = existsSync(p) ? readFileSync(p, "utf8") : "";
  const keerUp0009 = (tekst.match(/up {3}0009_persoonlijke_voeding/g) ?? []).length;
  meld(
    r.code === 1 &&
      /\+ rel \| public \| achtergebleven/.test(tekst) &&
      /NIET opnieuw up/.test(tekst) &&
      keerUp0009 === 1,
    "down laat iets staan: exit 1, het verschil staat in het rapport, 0009 maar één keer up",
  );
  meld(!/Tweede up/.test(tekst), "down laat iets staan: de tweede up is niet uitgevoerd");
  await api2.stop();
  await db2.close();
}
// ---- M10-E: --bundel volledige-reeks (0001 … laatste) ----
{
  const { db: db3, fouten: f3 } = await bouwDatabank({ extraNaMigraties: basis });
  if (f3.length) {
    console.error(f3);
    process.exit(2);
  }
  const PROD_LIJKEND = "stagingprodstagingpr"; // 20 letters; naam bevat "staging" én "prod"
  const api3 = await startNepApi({
    db: db3,
    projecten: { [STAGING]: "foodlo-staging", [PROD_LIJKEND]: "foodlo-staging-prod" },
    token: TOKEN,
  });
  const vol = ["--bundel", "volledige-reeks"];
  // 12. Droog (standaard): geen netwerk, het hele plan in volgorde, met de bevestigingsvlag uitgelegd.
  {
    const n = verzoeken3();
    const p = rapport("vol-droog.md");
    const r = await draai(["--project-ref", STAGING, ...vol, "--rapport", p, "--api", api3.url], {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    });
    const tekst = existsSync(p) ? readFileSync(p, "utf8") : "";
    const volgorde = [...tekst.matchAll(/up: `(\d{4}[a-z]?)_/g)].map((m) => m[1]);
    const gesorteerd = [...volgorde].sort();
    meld(
      r.code === 0 &&
        verzoeken3() === n &&
        volgorde[0] === "0001" &&
        volgorde.includes("0003b") &&
        volgorde.includes("0036") &&
        !volgorde.includes("0002a") &&
        volgorde.join() === gesorteerd.join() &&
        /--bevestig/.test(tekst),
      `volledige reeks droog: exit 0, geen verzoek, ${volgorde.length} voorstellen in volgorde (0001 … ${volgorde.at(-1)}), bevestiging uitgelegd`,
    );
  }
  // 13. --uitvoeren zonder --bevestig: geweigerd vóór enig verzoek.
  {
    const n = verzoeken3();
    const r = await draai(["--project-ref", STAGING, ...vol, "--uitvoeren", "--api", api3.url], {
      SUPABASE_ACCESS_TOKEN: TOKEN,
    });
    meld(
      r.code === 2 && /--bevestig/.test(r.fout) && verzoeken3() === n,
      "volledige reeks zonder --bevestig: exit 2, geen verzoek",
    );
  }
  // 14. --bevestig met een andere ref: geweigerd.
  {
    const n = verzoeken3();
    const r = await draai(
      ["--project-ref", STAGING, ...vol, "--uitvoeren", "--bevestig", ANDER, "--api", api3.url],
      { SUPABASE_ACCESS_TOKEN: TOKEN },
    );
    meld(
      r.code === 2 && verzoeken3() === n,
      "volledige reeks met verkeerde bevestiging: exit 2, geen verzoek",
    );
  }
  // 15. Ref staat in een Supabase-adres uit de omgeving (= de app zelf): geweigerd.
  {
    const n = verzoeken3();
    const r = await draai(
      ["--project-ref", STAGING, ...vol, "--uitvoeren", "--bevestig", STAGING, "--api", api3.url],
      { SUPABASE_ACCESS_TOKEN: TOKEN, VITE_SUPABASE_URL: `https://${STAGING}.supabase.co` },
    );
    meld(
      r.code === 2 && /VITE_SUPABASE_URL/.test(r.fout) && verzoeken3() === n,
      "ref in een Supabase-adres uit de omgeving: exit 2, geen verzoek (waarde niet getoond)",
    );
    meld(!r.fout.includes(".supabase.co"), "het adres zelf staat niet in de foutmelding");
  }
  // 16. Naam met "staging" én "prod": alleen de projectvraag, geen SQL.
  {
    const n = verzoeken3();
    const r = await draai(
      [
        "--project-ref",
        PROD_LIJKEND,
        ...vol,
        "--uitvoeren",
        "--bevestig",
        PROD_LIJKEND,
        "--api",
        api3.url,
        "--rapport",
        rapport("vol-prod.md"),
      ],
      { SUPABASE_ACCESS_TOKEN: TOKEN },
    );
    const nieuw = api3.logboek.slice(n);
    meld(
      r.code === 2 && /prod/.test(r.fout) && nieuw.length === 1 && nieuw[0].methode === "GET",
      'naam met "prod": exit 2, alleen de projectvraag, geen SQL',
    );
  }
  // 17. Echte repetitie van de hele reeks op de nep-staging.
  {
    const p = rapport("vol-staging.md");
    const t = Date.now();
    const r = await draai(
      [
        "--project-ref",
        STAGING,
        ...vol,
        "--uitvoeren",
        "--bevestig",
        STAGING,
        "--api",
        api3.url,
        "--rapport",
        p,
      ],
      { SUPABASE_ACCESS_TOKEN: TOKEN },
    );
    const tekst = existsSync(p) ? readFileSync(p, "utf8") : "";
    meld(
      r.code === 0 && /Resultaat: geslaagd/.test(tekst),
      `volledige reeks: exit 0 (${Date.now() - t} ms)`,
    );
    if (r.code !== 0)
      console.log(
        tekst
          .split("\n")
          .filter((x) => /✗|FOUT|Gestopt/.test(x))
          .join("\n"),
      );
    meld(
      /Na down exact gelijk aan vóór .*weg 0, erbij 0/.test(tekst) && /bewuste rest/.test(tekst),
      "volledige reeks: na down gelijk aan vóór (op de gedocumenteerde resten na)",
    );
    meld(/Tweede up exact gelijk aan de eerste/.test(tekst), "volledige reeks: tweede up = eerste");
    meld(
      (tekst.match(/✓ na (tweede )?up: /g) ?? []).length === 10,
      "volledige reeks: 5 controles na up + 5 na tweede up geslaagd",
    );
    meld(geenToken(r.uit, r.fout, tekst), "volledige reeks: token nergens in uitvoer of rapport");
  }
  // 18. Tweede keer: er staat al een voorstel op → stoppen vóór enige wijziging.
  {
    const n = verzoeken3();
    const r = await draai(
      ["--project-ref", STAGING, ...vol, "--uitvoeren", "--bevestig", STAGING, "--api", api3.url],
      { SUPABASE_ACCESS_TOKEN: TOKEN },
    );
    const sql = api3.logboek.slice(n).filter((x) => x.methode === "POST");
    meld(
      r.code === 1 && /nog_niet_uitgevoerd/.test(r.uit) && sql.length === 1,
      "volledige reeks al uitgevoerd: exit 1 na alleen de vereistencontrole",
    );
  }
  await api3.stop();
  await db3.close();
  function verzoeken3() {
    return api3.logboek.length;
  }
}
console.log(
  afwijkingen === 0 ? "\nAlle gevallen zoals verwacht." : `\n${afwijkingen} afwijking(en).`,
);
process.exit(afwijkingen === 0 ? 0 : 1);
