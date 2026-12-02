BEGIN;

CREATE TABLE account_private.photo_storage_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  origin text NOT NULL CHECK (
    origin ~ '^(https://[a-zA-Z0-9.-]+|http://(127[.]0[.]0[.]1|localhost))(:[0-9]+)?$'
  )
);
ALTER TABLE account_private.photo_storage_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON account_private.photo_storage_settings FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA account_private TO authenticated;
GRANT SELECT (origin) ON account_private.photo_storage_settings TO authenticated;
CREATE POLICY read_photo_storage_origin ON account_private.photo_storage_settings
  FOR SELECT TO authenticated USING (true);

-- Keep the origin already approved by the deployed guard. Local seed replaces it.
INSERT INTO account_private.photo_storage_settings (origin)
SELECT substring(pg_get_expr(polwithcheck, polrelid)
  FROM '''(https://[a-z0-9]+[.]supabase[.]co)/storage/v1/object/public/review-images/reviews/%''')
FROM pg_policy
WHERE polrelid = 'public.room_reviews'::regclass AND polname = 'review_image_url_guard';

ALTER POLICY review_image_url_guard ON public.room_reviews
WITH CHECK (
  image_url IS NULL OR starts_with(image_url,
    (SELECT origin FROM account_private.photo_storage_settings) || '/storage/v1/object/public/review-images/reviews/')
);

ALTER POLICY room_photos_reference_guard ON public.room_photos
WITH CHECK (
  (storage.foldername(storage_path))[1] = room_id
  AND (
    image_url IS NULL OR image_url =
      (SELECT origin FROM account_private.photo_storage_settings) || '/storage/v1/object/public/room-photos/' || storage_path
  )
);

COMMIT;
