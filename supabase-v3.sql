-- WedPlan v3: ההזמנה מופיעה לאורחים בדף אישור ההגעה. להריץ פעם אחת ב-SQL Editor.
create or replace function public.rsvp_get(tok text) returns json
language plpgsql security definer set search_path = public as $$
declare r record; s jsonb;
begin
  if tok is null or length(tok) < 16 then return null; end if;
  select i.user_id, g.value as guest into r
    from items i, jsonb_array_elements(i.data->'guests') g
   where i.kind = 'guestgroups' and g.value->>'t' = tok limit 1;
  if not found then return null; end if;
  select data into s from items where user_id = r.user_id and id = 'meta/settings';
  return json_build_object('n', r.guest->>'n', 'q', r.guest->'q', 'e', r.guest->'e', 'rn', r.guest->>'rn', 'rt', r.guest->>'rt',
    'groom', s->>'groom', 'bride', s->>'bride', 'date', s->>'date', 'time', s->>'time', 'venue', s->>'venue',
    'inv', (select data from items where user_id = r.user_id and id = 'meta/invite'));
end $$;
