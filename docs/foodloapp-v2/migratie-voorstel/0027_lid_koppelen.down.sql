-- Terugdraaien van voorstel 0027. Gemaakte koppelingen blijven (de profielen zelf blijven zoals
-- ze zijn); alleen de voorstellen-tabel en de functies verdwijnen.
BEGIN;
DROP FUNCTION IF EXISTS public.weiger_lid_koppeling(uuid);
DROP FUNCTION IF EXISTS public.aanvaard_lid_koppeling(uuid);
DROP FUNCTION IF EXISTS public.stel_lid_koppeling_voor(uuid, uuid);
DROP TABLE IF EXISTS public.lid_koppelingen;
COMMIT;
