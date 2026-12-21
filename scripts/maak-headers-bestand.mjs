#!/usr/bin/env node
// M11: schrijft public/_headers (beveiligingsheaders voor statische bestanden op Cloudflare)
// uit dezelfde bron als de server (src/lib/beveiliging/headers.ts). Node 22+ (type-stripping).
import { writeFileSync } from "node:fs";
import { statischHeadersBestand } from "../src/lib/beveiliging/headers.ts";

writeFileSync(new URL("../public/_headers", import.meta.url), statischHeadersBestand());
console.log("public/_headers bijgewerkt");
