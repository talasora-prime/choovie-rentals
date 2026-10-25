-- Provenance: src/lib/catalog.ts at 14a9dea71ced65da03dcf7153e49575ec0ec7596.
-- Repository demo sample, not a verified production catalog.
-- Slugs (20): made, night-harbor, paper-moons, the-long-field, signal, glasshouse, johnny-handsome, undisputed, eddington, a-bridge-too-far, night-of-the-juggler, toy-story-5, mutiny, ice-cream-man, coyote-vs-acme, the-uprising, practical-magic-2, little-nicky, funny-farm-spies-like-us, last-man-standing-the-last-boyscout.
-- Coming soon (8): mutiny, ice-cream-man, coyote-vs-acme, the-uprising, practical-magic-2, little-nicky, funny-farm-spies-like-us, last-man-standing-the-last-boyscout.
-- Dates (3): little-nicky 2000-11-10, funny-farm-spies-like-us 2010-07-06, last-man-standing-the-last-boyscout 2010-07-06.
-- The other five coming-soon titles have a null release date.
-- Inserts a missing slug only. Updates coming_soon and release_date only when that frozen row is still the legacy default.
-- Notices report what happened. A preserved difference does not fail the migration.

DO $demo$
DECLARE
  inserted_slugs text;
  updated_slugs text;
  conflict_slugs text;
  richer_slugs text;
  unrelated_count bigint;
BEGIN
  WITH proposal AS (
    SELECT * FROM (VALUES
      ('made'::text, 'Made'::text, 'movie'::"title_kind", 2001, $syn$Two aspiring boxers and lifelong friends get involved in a money-laundering scheme through a low-level organized crime group.$syn$::text, 'R'::text, ARRAY['Comedy', 'Crime', 'Drama']::text[], false, NULL::timestamp),
      ('night-harbor'::text, 'Night Harbor'::text, 'movie'::"title_kind", 2025, $syn$Sample synopsis for a placeholder title.$syn$::text, 'R'::text, ARRAY['Thriller']::text[], false, NULL::timestamp),
      ('paper-moons'::text, 'Paper Moons'::text, 'movie'::"title_kind", 2024, $syn$Sample synopsis for a placeholder title.$syn$::text, 'PG'::text, ARRAY['Animation', 'Family']::text[], false, NULL::timestamp),
      ('the-long-field'::text, 'The Long Field'::text, 'movie'::"title_kind", 2023, $syn$Sample synopsis for a placeholder title.$syn$::text, 'PG-13'::text, ARRAY['Western']::text[], false, NULL::timestamp),
      ('signal'::text, 'Signal'::text, 'movie'::"title_kind", 2026, $syn$Sample synopsis for a placeholder title.$syn$::text, 'PG-13'::text, ARRAY['Science Fiction']::text[], false, NULL::timestamp),
      ('glasshouse'::text, 'Glasshouse'::text, 'movie'::"title_kind", 2022, $syn$Sample synopsis for a placeholder title.$syn$::text, 'R'::text, ARRAY['Mystery']::text[], false, NULL::timestamp),
      ('johnny-handsome'::text, 'Johnny Handsome'::text, 'movie'::"title_kind", 1989, $syn$Sample catalog entry. Facts beyond the title and year are not in this reference.$syn$::text, 'Not in this sample'::text, ARRAY[]::text[], false, NULL::timestamp),
      ('undisputed'::text, 'Undisputed'::text, 'movie'::"title_kind", 2002, $syn$Sample catalog entry. Facts beyond the title and year are not in this reference.$syn$::text, 'Not in this sample'::text, ARRAY[]::text[], false, NULL::timestamp),
      ('eddington'::text, 'Eddington'::text, 'movie'::"title_kind", 2025, $syn$Sample catalog entry. Facts beyond the title and year are not in this reference.$syn$::text, 'Not in this sample'::text, ARRAY[]::text[], false, NULL::timestamp),
      ('a-bridge-too-far'::text, 'A Bridge Too Far'::text, 'movie'::"title_kind", 1977, $syn$Sample catalog entry. Facts beyond the title and year are not in this reference.$syn$::text, 'Not in this sample'::text, ARRAY[]::text[], false, NULL::timestamp),
      ('night-of-the-juggler'::text, 'Night of the Juggler'::text, 'movie'::"title_kind", 1980, $syn$Sample catalog entry. Facts beyond the title and year are not in this reference.$syn$::text, 'Not in this sample'::text, ARRAY[]::text[], false, NULL::timestamp),
      ('toy-story-5'::text, 'Toy Story 5'::text, 'movie'::"title_kind", 2026, $syn$Sample catalog entry. Facts beyond the title and year are not in this reference.$syn$::text, 'Not in this sample'::text, ARRAY[]::text[], false, NULL::timestamp),
      ('mutiny'::text, 'Mutiny'::text, 'movie'::"title_kind", 2026, $syn$Framed for his boss’s murder, Cole Reed boards a cargo ship to uncover the truth.$syn$::text, 'R'::text, ARRAY['Action', 'Thriller']::text[], true, NULL::timestamp),
      ('ice-cream-man'::text, 'Ice Cream Man'::text, 'movie'::"title_kind", 2026, $syn$An ice cream man’s sweet treats bring horrifying consequences to an idyllic summer town.$syn$::text, 'NR'::text, ARRAY['Horror']::text[], true, NULL::timestamp),
      ('coyote-vs-acme'::text, 'Coyote vs. Acme'::text, 'movie'::"title_kind", 2026, $syn$After too many failed products, Wile E. Coyote takes on the Acme corporation.$syn$::text, 'PG'::text, ARRAY['Adventure', 'Comedy', 'Family']::text[], true, NULL::timestamp),
      ('the-uprising'::text, 'The Uprising'::text, 'movie'::"title_kind", 2026, $syn$A peasant leads a rebellion as war and plague ravage 14th-century England.$syn$::text, 'R'::text, ARRAY['Action', 'Drama', 'History']::text[], true, NULL::timestamp),
      ('practical-magic-2'::text, 'Practical Magic 2'::text, 'movie'::"title_kind", 2026, $syn$The Owens sisters confront a dark curse threatening their family.$syn$::text, 'PG-13'::text, ARRAY['Comedy', 'Fantasy', 'Romance']::text[], true, NULL::timestamp),
      ('little-nicky'::text, 'Little Nicky'::text, 'movie'::"title_kind", 2000, $syn$The lord of darkness’s decision about his throne sends his sons into turmoil.$syn$::text, 'PG-13'::text, ARRAY['Comedy', 'Fantasy']::text[], true, timestamp '2000-11-10 00:00:00'),
      ('funny-farm-spies-like-us'::text, 'Funny Farm - Spies Like Us - Double Feature'::text, 'movie'::"title_kind", 1988, $syn$Sportswriter Andy Farmer and his wife Elizabeth trade city life for the country.$syn$::text, 'PG'::text, ARRAY['Comedy']::text[], true, timestamp '2010-07-06 00:00:00'),
      ('last-man-standing-the-last-boyscout'::text, 'Last Man Standing - The Last Boyscout - Double Feature'::text, 'movie'::"title_kind", 1996, $syn$A mysterious stranger is drawn into a bitter war between Prohibition-era gangs.$syn$::text, 'R'::text, ARRAY['Action', 'Crime', 'Drama', 'Western']::text[], true, timestamp '2010-07-06 00:00:00')
    ) AS v(slug, name, kind, year, synopsis, rating, genres, coming_soon, release_date)
  ),
  inserted_rows AS (
    INSERT INTO titles (slug, name, kind, year, synopsis, rating, genres, coming_soon, release_date)
    SELECT slug, name, kind, year, synopsis, rating, genres, coming_soon, release_date
    FROM proposal
    ON CONFLICT (slug) DO NOTHING
    RETURNING slug
  ),
  updated_rows AS (
    UPDATE titles AS t
    SET coming_soon = p.coming_soon,
        release_date = p.release_date
    FROM proposal AS p
    WHERE t.slug = p.slug
      AND (p.coming_soon IS TRUE OR p.release_date IS NOT NULL)
      AND t.coming_soon = false
      AND t.release_date IS NULL
    RETURNING t.slug
  ),
  conflict_rows AS (
    SELECT t.slug
    FROM titles AS t
    INNER JOIN proposal AS p ON p.slug = t.slug
    WHERE NOT EXISTS (SELECT 1 FROM updated_rows AS u WHERE u.slug = t.slug)
      AND (
        t.coming_soon IS DISTINCT FROM p.coming_soon
        OR t.release_date IS DISTINCT FROM p.release_date
      )
  ),
  richer_rows AS (
    SELECT t.slug
    FROM titles AS t
    INNER JOIN proposal AS p ON p.slug = t.slug
    WHERE t.name IS DISTINCT FROM p.name
       OR t.year IS DISTINCT FROM p.year
       OR t.synopsis IS DISTINCT FROM p.synopsis
       OR t.rating IS DISTINCT FROM p.rating
       OR t.genres IS DISTINCT FROM p.genres
  )
  SELECT
    (SELECT coalesce(string_agg(slug, ', ' ORDER BY slug), '') FROM inserted_rows),
    (SELECT coalesce(string_agg(slug, ', ' ORDER BY slug), '') FROM updated_rows),
    (SELECT coalesce(string_agg(slug, ', ' ORDER BY slug), '') FROM conflict_rows),
    (SELECT coalesce(string_agg(slug, ', ' ORDER BY slug), '') FROM richer_rows),
    (SELECT count(*) FROM titles WHERE NOT EXISTS (SELECT 1 FROM proposal AS p WHERE p.slug = titles.slug))
  INTO inserted_slugs, updated_slugs, conflict_slugs, richer_slugs, unrelated_count;

  RAISE NOTICE 'demo-inserted %', coalesce(inserted_slugs, '');
  RAISE NOTICE 'demo-updated %', coalesce(updated_slugs, '');
  RAISE NOTICE 'demo-conflicts %', coalesce(conflict_slugs, '');
  RAISE NOTICE 'demo-richer %', coalesce(richer_slugs, '');
  RAISE NOTICE 'demo-unrelated %', coalesce(unrelated_count, 0);
END
$demo$;
