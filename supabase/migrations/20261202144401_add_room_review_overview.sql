create view public.room_review_overview
with (security_invoker = true) as
select review.room_id,
       count(*) as review_count,
       sum(review.rating) as rating_total
from public.room_reviews as review
group by review.room_id;

revoke all on public.room_review_overview from public, anon, authenticated;
grant select on public.room_review_overview to anon, authenticated;
