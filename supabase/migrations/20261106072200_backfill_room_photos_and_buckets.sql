-- Restore the Storage and room photo definitions needed by later migrations.
BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('review-images', 'review-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('room-photos', 'room-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF to_regclass('public.room_photos') IS NULL THEN
    CREATE TABLE public.room_photos (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      room_id text NOT NULL REFERENCES public.rooms(id),
      storage_path text NOT NULL UNIQUE,
      image_url text,
      user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE public.room_photos ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.room_photos FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON public.room_photos TO anon, authenticated;
    GRANT INSERT (room_id, storage_path, image_url) ON public.room_photos TO authenticated;

    CREATE POLICY room_photos_public_read ON public.room_photos
      FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY room_photos_insert_own ON public.room_photos
      FOR INSERT TO authenticated WITH CHECK (
        user_id = (SELECT auth.uid())
        AND EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()))
      );
    CREATE POLICY room_photos_university_email ON public.room_photos AS RESTRICTIVE
      FOR INSERT TO authenticated WITH CHECK (
        (SELECT auth.uid()) IS NOT NULL
        AND lower(coalesce((SELECT auth.jwt()) ->> 'email', '')) ~
          '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
      );
  END IF;

  IF NOT EXISTS (SELECT FROM pg_policy WHERE polrelid = 'storage.objects'::regclass
    AND polname = 'room_photos_storage_delete_own') THEN
    CREATE POLICY room_photos_storage_delete_own ON storage.objects
      FOR DELETE TO authenticated USING (bucket_id = 'room-photos' AND owner_id = (SELECT auth.uid())::text);
  END IF;
END;
$$;

COMMIT;
