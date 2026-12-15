BEGIN;

-- 既存の利用者は次回ログイン時に本人が選ぶまで未設定のままにする。
ALTER TABLE public.profiles ADD COLUMN faculty_id text REFERENCES public.academic_units(id);
CREATE INDEX profiles_faculty_id_idx ON public.profiles (faculty_id);
GRANT INSERT (faculty_id), UPDATE (faculty_id) ON public.profiles TO authenticated;

-- 本人確認・削除処理中の制限に加え、学部（最上位の項目）だけを許可する。
CREATE POLICY require_faculty_on_insert ON public.profiles AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT FROM public.academic_units WHERE id = profiles.faculty_id AND parent_id IS NULL)
  );
CREATE POLICY require_faculty_on_update ON public.profiles AS RESTRICTIVE
  FOR UPDATE TO authenticated USING (true) WITH CHECK (
    EXISTS (SELECT FROM public.academic_units WHERE id = profiles.faculty_id AND parent_id IS NULL)
  );

GRANT SELECT (id, parent_id) ON public.academic_units TO supabase_auth_admin;
CREATE POLICY read_signup_faculties ON public.academic_units
  FOR SELECT TO supabase_auth_admin USING (parent_id IS NULL);

-- 既存の Before User Created Hook の実行権限と大学ドメインの制限を維持する。
CREATE OR REPLACE FUNCTION public.enforce_ryukyu_email_signup(event jsonb)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT CASE
    WHEN lower(coalesce(event #>> '{user,email}', '')) !~
      '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
    THEN jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Only University of the Ryukyus email addresses are allowed.'
    ))
    WHEN jsonb_typeof(event #> '{user,user_metadata,faculty_id}') = 'string'
      AND EXISTS (
        SELECT FROM public.academic_units
        WHERE id = event #>> '{user,user_metadata,faculty_id}' AND parent_id IS NULL
      )
    THEN '{}'::jsonb
    ELSE jsonb_build_object('error', jsonb_build_object(
      'http_code', 400, 'message', 'Please select a valid faculty.'
    ))
  END;
$$;

COMMIT;
