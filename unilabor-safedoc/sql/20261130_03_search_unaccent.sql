-- =============================================================================
-- Busqueda sin acentos.
--
-- public.f_unaccent(texto): minusculas y sin acentos (la ñ queda como n), para
-- que las busquedas por nombre coincidan se escriba con o sin acento
-- («jose» encuentra «José», «nunez» encuentra «Núñez»). Usa translate() para no
-- depender de la extension unaccent (que requiere superusuario). IMMUTABLE para
-- poder usarse en indices si algun dia hace falta.
--
-- Aditiva e idempotente. Compatible con PostgreSQL 10.
-- =============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.f_unaccent(value TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT translate(
    lower(value),
    'áàäâãåéèëêíìïîóòöôõúùüûñçý',
    'aaaaaaeeeeiiiiooooouuuuncy'
  );
$$;

COMMIT;
