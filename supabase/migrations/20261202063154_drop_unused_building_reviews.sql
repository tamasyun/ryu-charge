-- Reproduce the hosted schema, where this legacy table has already been removed.
DO $$
BEGIN
  IF to_regclass('public.building_reviews') IS NULL THEN
    RETURN;
  END IF;

  LOCK TABLE public.building_reviews IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.building_reviews) THEN
    RAISE EXCEPTION 'public.building_reviews contains data; review the rows before dropping the table';
  END IF;

  DROP TABLE public.building_reviews;
END;
$$;
