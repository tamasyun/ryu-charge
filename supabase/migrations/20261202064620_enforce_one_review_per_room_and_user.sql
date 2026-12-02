DO $$
DECLARE
  existing_definition text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO existing_definition
  FROM pg_constraint
  WHERE conrelid = 'public.room_reviews'::regclass AND conname = 'unique_room_user_review';

  IF existing_definition IS NULL THEN
    ALTER TABLE public.room_reviews
      ADD CONSTRAINT unique_room_user_review UNIQUE (room_id, user_id);
  ELSIF existing_definition <> 'UNIQUE (room_id, user_id)' THEN
    RAISE EXCEPTION 'public.room_reviews.unique_room_user_review has an unexpected definition';
  END IF;
END;
$$;
