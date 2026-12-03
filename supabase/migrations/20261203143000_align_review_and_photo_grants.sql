BEGIN;

DROP POLICY IF EXISTS insert_rooms_anonymous ON public.rooms;
DROP POLICY IF EXISTS insert_outlets_anonymous ON public.outlets;

-- Keep SELECT and the column-level INSERT grants used by the photo form.
REVOKE REFERENCES, TRIGGER, TRUNCATE ON public.room_photos FROM anon, authenticated;
REVOKE INSERT ON public.room_photos, public.room_reviews FROM authenticated;
GRANT INSERT (room_id, storage_path, image_url) ON public.room_photos TO authenticated;
GRANT INSERT (room_id, rating, comment, delete_key_hash, image_url) ON public.room_reviews TO authenticated;

-- The projects have different default table grants. Keep the explicit review
-- image lookup grant for account deletion and the academic-units admin grants.
REVOKE SELECT, INSERT, UPDATE, DELETE ON
  public.outlets, public.room_access_audiences, public.room_access_posts,
  public.room_photos, public.room_review_overview, public.room_reviews, public.rooms
  FROM service_role;
GRANT SELECT (id, user_id, image_url) ON public.room_reviews TO service_role;

COMMIT;
