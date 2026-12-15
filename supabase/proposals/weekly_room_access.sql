BEGIN;

-- 旧投稿・所属のデータは削除せず、期間が未設定の投稿は旧曜日・時刻から読み替える。
ALTER TABLE public.room_access_posts ADD COLUMN periods jsonb;
ALTER TABLE public.room_access_posts DROP CONSTRAINT room_access_posts_one_per_room;
DROP TRIGGER room_access_post_has_audience ON public.room_access_posts;
DROP TRIGGER room_access_post_keeps_audience ON public.room_access_audiences;

-- 旧 API からは新規投稿を作成させない。所属は公開プロフィールを参照する。
REVOKE EXECUTE ON FUNCTION public.save_room_access(text, smallint[], time, time, text[], uuid) FROM PUBLIC, anon, authenticated;
REVOKE INSERT (room_id, weekdays, starts_at, ends_at), UPDATE (weekdays, starts_at, ends_at)
  ON public.room_access_posts FROM authenticated;
REVOKE INSERT (post_id, unit_id), DELETE ON public.room_access_audiences FROM authenticated;
GRANT INSERT (room_id, periods), UPDATE (periods) ON public.room_access_posts TO authenticated;

CREATE POLICY room_access_requires_faculty_insert ON public.room_access_posts AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles p JOIN public.academic_units u ON u.id = p.faculty_id
      WHERE p.id = (SELECT auth.uid()) AND u.parent_id IS NULL)
  );
CREATE POLICY room_access_requires_faculty_update ON public.room_access_posts AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (
    lower(coalesce((SELECT auth.jwt())->>'email', '')) ~ '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
    AND EXISTS (SELECT 1 FROM public.profiles p JOIN public.academic_units u ON u.id = p.faculty_id
      WHERE p.id = (SELECT auth.uid()) AND u.parent_id IS NULL)
  );

-- 配列の順序は同じ保存操作内の変更順。クライアントの更新日時は信用しない。
-- 変更していない時間帯は以前の更新日時を保持する。
CREATE FUNCTION account_private.normalize_weekly_room_access() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  prior jsonb := '[]'::jsonb;
  result jsonb := '[]'::jsonb;
  item jsonb;
  previous jsonb;
  clean jsonb;
  start_min integer;
  end_min integer;
  first_min integer := 1440;
  last_min integer := 0;
  day_number integer;
  week smallint[] := ARRAY[]::smallint[];
  saved_at numeric := extract(epoch FROM clock_timestamp()) * 1000;
BEGIN
  IF NEW.periods IS NULL OR jsonb_typeof(NEW.periods) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'invalid_room_access_periods' USING ERRCODE = '23514';
  END IF;
  IF jsonb_array_length(NEW.periods) NOT BETWEEN 1 AND 1344 THEN
    RAISE EXCEPTION 'invalid_room_access_period_count' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.periods IS NOT NULL THEN
      prior := OLD.periods;
    ELSE
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'day', day, 'available', true,
        'start', floor(extract(epoch FROM OLD.starts_at) / 60)::integer,
        'end', floor(extract(epoch FROM OLD.ends_at) / 60)::integer,
        'updatedAt', extract(epoch FROM OLD.created_at) * 1000
      )), '[]'::jsonb)
        INTO prior FROM unnest(OLD.weekdays) AS days(day);
    END IF;
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(NEW.periods) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item->'day') IS DISTINCT FROM 'number'
       OR jsonb_typeof(item->'start') IS DISTINCT FROM 'number'
       OR jsonb_typeof(item->'end') IS DISTINCT FROM 'number'
       OR jsonb_typeof(item->'available') IS DISTINCT FROM 'boolean'
       OR (item->>'day') !~ '^[0-9]+$'
       OR (item->>'start') !~ '^[0-9]+$'
       OR (item->>'end') !~ '^[0-9]+$'
       OR length(item->>'day') > 1
       OR length(item->>'start') > 4
       OR length(item->>'end') > 4 THEN
      RAISE EXCEPTION 'invalid_room_access_period' USING ERRCODE = '23514';
    END IF;
    day_number := (item->>'day')::integer;
    start_min := (item->>'start')::integer;
    end_min := (item->>'end')::integer;
    IF day_number NOT BETWEEN 1 AND 7 OR start_min < 0 OR end_min > 1440 OR start_min >= end_min THEN
      RAISE EXCEPTION 'invalid_room_access_period' USING ERRCODE = '23514';
    END IF;
    clean := jsonb_build_object('day', day_number, 'available', (item->>'available')::boolean,
      'start', start_min, 'end', end_min);
    SELECT value INTO previous FROM jsonb_array_elements(prior)
      WHERE (value - 'updatedAt') = clean
      ORDER BY (value->>'updatedAt')::numeric DESC LIMIT 1;
    result := result || jsonb_build_array(clean || jsonb_build_object('updatedAt',
      coalesce((previous->>'updatedAt')::numeric, saved_at)));
    week := array_append(week, day_number::smallint);
    first_min := least(first_min, start_min);
    last_min := greatest(last_min, end_min);
  END LOOP;

  NEW.periods := result;
  -- 既存の NOT NULL・時刻制約との互換用。新しい閲覧画面は periods を使う。
  NEW.weekdays := ARRAY(SELECT DISTINCT day FROM unnest(week) AS days(day) ORDER BY day);
  NEW.starts_at := ((first_min / 60)::text || ':' || lpad((first_min % 60)::text, 2, '0'))::time;
  NEW.ends_at := ((last_min / 60)::text || ':' || lpad((last_min % 60)::text, 2, '0'))::time;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION account_private.normalize_weekly_room_access() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER normalize_weekly_room_access
  BEFORE INSERT OR UPDATE OF periods ON public.room_access_posts
  FOR EACH ROW EXECUTE FUNCTION account_private.normalize_weekly_room_access();

COMMIT;
