-- WedPlan v2: אישורי הגעה לאורחים + שיתוף לצפייה.
-- להריץ פעם אחת ב-Supabase: SQL Editor → New query → להדביק → Run

-- דף אישור הגעה: מחזיר לאורח רק את השם שלו ואת פרטי החתונה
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

-- שמירת התשובה של האורח: רק כמה מגיעים והערה
create or replace function public.rsvp_set(tok text, coming int, note text) returns boolean
language plpgsql security definer set search_path = public as $$
declare it record; arr jsonb;
begin
  if tok is null or length(tok) < 16 or coming is null or coming < 0 or coming > 30 then return false; end if;
  select i.user_id, i.id, i.data into it from items i
   where i.kind = 'guestgroups'
     and exists (select 1 from jsonb_array_elements(i.data->'guests') g where g.value->>'t' = tok)
   limit 1;
  if not found then return false; end if;
  select jsonb_agg(case when x.g->>'t' = tok
           then x.g || jsonb_build_object('e', coming, 'rn', left(coalesce(note, ''), 300), 'rt', now())
           else x.g end order by x.o)
    into arr from jsonb_array_elements(it.data->'guests') with ordinality as x(g, o);
  update items set data = jsonb_set(data, '{guests}', arr), updated_at = now()
   where user_id = it.user_id and id = it.id;
  return true;
end $$;

-- קישור לצפייה בלבד: מחזיר את כל הנתונים של מי ששיתף, רק עם הקוד הנכון
create or replace function public.share_get(tok text) returns setof json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', i.id, 'kind', i.kind, 'data', i.data)
    from items i
   where tok is not null and length(tok) >= 16
     and i.user_id = (select user_id from items where id = 'meta/settings' and data->>'share' = tok limit 1);
$$;

revoke all on function public.rsvp_get(text), public.rsvp_set(text, int, text), public.share_get(text) from public;
grant execute on function public.rsvp_get(text), public.rsvp_set(text, int, text), public.share_get(text) to anon, authenticated;
