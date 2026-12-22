BEGIN;

CREATE TABLE public.review_likes (
  review_id uuid REFERENCES public.room_reviews(id) ON DELETE CASCADE,
  user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (review_id, user_id)
);
CREATE INDEX review_likes_user_idx ON public.review_likes(user_id);
ALTER TABLE public.review_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_likes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (review_id), DELETE ON public.review_likes TO authenticated;

CREATE POLICY read_own_like ON public.review_likes FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY remove_own_like ON public.review_likes FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.is_active_account()));
CREATE POLICY like_other_review ON public.review_likes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid()) AND (SELECT public.is_active_account())
    AND lower(coalesce((SELECT auth.jwt())->>'email', '')) ~ '^[^@[:space:]]+@([a-z0-9-]+[.])*u-ryukyu[.]ac[.]jp$'
    AND EXISTS (SELECT FROM public.profiles p JOIN public.academic_units u ON u.id = p.faculty_id
      WHERE p.id = (SELECT auth.uid()) AND u.parent_id IS NULL)
    AND EXISTS (SELECT FROM public.room_reviews r
      WHERE r.id = review_id AND r.user_id IS DISTINCT FROM (SELECT auth.uid()))
  );

-- 公開レビューの集計だけを返し、他人の投票者IDは公開しない。
CREATE FUNCTION public.review_like_counts(p_room_id text)
RETURNS TABLE(review_id uuid, like_count bigint, liked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT l.review_id, count(*), coalesce(bool_or(l.user_id = (SELECT auth.uid())), false)
  FROM public.review_likes l JOIN public.room_reviews r ON r.id = l.review_id
  WHERE r.room_id = p_room_id GROUP BY l.review_id
$$;
REVOKE ALL ON FUNCTION public.review_like_counts(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_like_counts(text) TO anon, authenticated;

COMMIT;
