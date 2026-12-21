--
-- Nagebootste `supabase db dump`-opmaak (alle namen tussen aanhalingstekens), handgeschreven (M10-E).
--

-- Dumped from database version 15.8
-- Dumped by pg_dump version 15.8

SET statement_timeout = 0;
SET lock_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;

--
-- Name: soort; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE "public"."soort" AS ENUM (
    'ontbijt',
    'diner'
);


ALTER TYPE "public"."soort" OWNER TO postgres;

--
-- Name: raak_aan(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE OR REPLACE FUNCTION "public"."raak_aan"() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
BEGIN
  NEW.gemaakt := now();
  RETURN NEW;
END $_$;


ALTER FUNCTION "public"."raak_aan"() OWNER TO postgres;

--
-- Name: zoek_gebruiker(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE OR REPLACE FUNCTION "public"."zoek_gebruiker"(_term text) RETURNS TABLE(id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$ SELECT r.id FROM public.recepten r WHERE r.titel = _term $$;


ALTER FUNCTION "public"."zoek_gebruiker"(_term text) OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: recepten; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE IF NOT EXISTS "public"."recepten" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    titel text NOT NULL,
    porties integer DEFAULT 2,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    gemaakt timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT recepten_porties_check CHECK (((porties > 0) AND (porties < 100)))
);


ALTER TABLE "public"."recepten" OWNER TO postgres;

--
-- Name: recepten recepten_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY "public"."recepten"
    ADD CONSTRAINT recepten_pkey PRIMARY KEY (id);


--
-- Name: recepten_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX recepten_user_idx ON "public"."recepten" USING btree (user_id);


--
-- Name: recepten recepten_raak_aan; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER recepten_raak_aan BEFORE UPDATE ON "public"."recepten" FOR EACH ROW EXECUTE FUNCTION "public"."raak_aan"();


--
-- Name: recepten recepten_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY "public"."recepten"
    ADD CONSTRAINT recepten_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: recepten eigen recepten lezen; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "eigen recepten lezen" ON "public"."recepten" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));


--
-- Name: recepten; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE "public"."recepten" ENABLE ROW LEVEL SECURITY;

--
-- Name: recepten recepten_alles; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY recepten_alles ON "public"."recepten" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));


--
-- Name: FUNCTION zoek_gebruiker(_term text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION "public"."zoek_gebruiker"(_term text) TO "authenticated";


--
-- PostgreSQL database dump complete
--

