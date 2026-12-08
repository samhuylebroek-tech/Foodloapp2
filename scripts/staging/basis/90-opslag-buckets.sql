-- M8 — Opslag voor een LEEG staging-project (nooit productie).
-- De app gebruikt twee buckets (src/lib/photos.ts, src/lib/community-foto.ts):
--   - recipe-photos: de regels (eigen map schrijven; lezen eigen map, zichtbaar recept of Inspiratie)
--     staan al in supabase/migrations, drizzle 0045/0046 en basislijn 0002a, maar de bucket zelf
--     wordt nergens aangemaakt (productie heeft hem, aangemaakt via het Lovable-scherm). Privé.
--     Grootte en bestandstypes van productie zijn niet gekend: 10 MB en alleen afbeeldingen (de app
--     verkleint foto's tot 1600 px JPEG en weigert al wat geen afbeelding is).
--   - community-fotos: hoort bij voorstel 0021 (bucket + regels samen), dat nog geen akkoord heeft.
--     Hier dus NIET aangemaakt; de app toont de knop pas als de communitytabel bestaat.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('recipe-photos', 'recipe-photos', false, 10485760, ARRAY['image/*'])
ON CONFLICT (id) DO NOTHING;
