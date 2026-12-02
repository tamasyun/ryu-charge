-- Hosted review changes that predate profiles and the photo reference guards.
BEGIN;

ALTER TABLE public.room_reviews
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ALTER COLUMN comment DROP NOT NULL;

REVOKE INSERT (image_url, user_id) ON public.room_reviews FROM anon;
GRANT INSERT (image_url), DELETE ON public.room_reviews TO authenticated;

DROP POLICY IF EXISTS insert_room_reviews ON public.room_reviews;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_policy WHERE polrelid = 'public.room_reviews'::regclass
    AND polname = 'insert_room_reviews_authenticated') THEN
    CREATE POLICY insert_room_reviews_authenticated ON public.room_reviews
      FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT FROM pg_policy WHERE polrelid = 'public.room_reviews'::regclass
    AND polname = 'Allow users to delete their own review') THEN
    CREATE POLICY "Allow users to delete their own review" ON public.room_reviews
      FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
  END IF;
END;
$$;

COMMIT;
