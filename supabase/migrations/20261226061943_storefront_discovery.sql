begin;
-- Only the capped purchasable quantity of a published, active variant may be
-- disclosed. Raw balances/reservations, unpublished products and staff tables
-- remain protected by existing grants and RLS. The helper is not in an exposed
-- schema. The public RPCs are invoker functions and recheck visibility.
create schema storefront_internal;
revoke all on schema storefront_internal from public,anon,authenticated;
grant usage on schema storefront_internal to anon,authenticated;
create function storefront_internal.visible_stock()
returns table(variant_id uuid, quantity_limit integer)
language sql stable security definer set search_path='' as $$
 select v.id, least(10,greatest(coalesce(i.on_hand-i.reserved,0),0))::integer
 from public.product_variants v
 join public.products p on p.id=v.product_id
 join public.categories c on c.id=p.category_id
 left join public.inventory i on i.variant_id=v.id
 where v.active and p.status='published' and p.published_at<=now() and c.active
$$;
revoke all on function storefront_internal.visible_stock() from public,anon,authenticated;
grant execute on function storefront_internal.visible_stock() to anon,authenticated;

-- Filter predicates apply to the SAME available variant. Price order and card
-- price use the lowest effective price among variants that meet those criteria.
-- Pagination uses a stable ID tie-breaker and a bounded page size.
create function public.storefront_catalog(
 p_search text default '', p_category text default '',
 p_min_paise bigint default null, p_max_paise bigint default null,
 p_size text default '', p_color text default '', p_sort text default 'newest',
 p_featured boolean default false, p_exclude_slug text default '',
 p_offset integer default 0, p_limit integer default 13)
returns table(product_id uuid,slug text,name text,category_slug text,category_name text,
 published_at timestamptz,featured boolean,effective_price_paise bigint,
 regular_price_paise bigint,price_varies boolean,image_path text,image_alt text)
language plpgsql stable security invoker set search_path='' as $$
begin
 if p_offset is null or p_offset not between 0 and 100000 or p_limit is null or p_limit not between 1 and 25
 or p_sort is null or p_sort not in ('newest','price_asc','price_desc')
 or char_length(coalesce(p_search,''))>160 or char_length(coalesce(p_category,''))>120
 or char_length(coalesce(p_size,''))>60 or char_length(coalesce(p_color,''))>60
 or char_length(coalesce(p_exclude_slug,''))>160
 or (p_min_paise is not null and p_min_paise<0)
 or (p_max_paise is not null and p_max_paise<0)
 or (p_min_paise is not null and p_max_paise is not null and p_min_paise>p_max_paise)
 then raise exception 'Invalid storefront filters' using errcode='22023'; end if;
 return query
 with matched as (
 select p.id,p.slug,p.name,c.slug as cat_slug,c.name as cat_name,p.published_at,p.featured,
        v.id as variant_id,coalesce(v.sale_price_paise,v.price_paise) as effective,v.price_paise as regular
 from public.products p
 join public.categories c on c.id=p.category_id
 join public.product_variants v on v.product_id=p.id
 join storefront_internal.visible_stock() s on s.variant_id=v.id and s.quantity_limit>0
 where p.status='published' and p.published_at<=now() and c.active and v.active
 and (coalesce(p_search,'')='' or strpos(lower(p.name),lower(trim(p_search)))>0)
 and (coalesce(p_category,'')='' or c.slug=p_category)
 and (coalesce(p_size,'')='' or lower(trim(v.size))=lower(trim(p_size)))
 and (coalesce(p_color,'')='' or lower(trim(v.color))=lower(trim(p_color)))
 and (p_min_paise is null or coalesce(v.sale_price_paise,v.price_paise)>=p_min_paise)
 and (p_max_paise is null or coalesce(v.sale_price_paise,v.price_paise)<=p_max_paise)
 and (not coalesce(p_featured,false) or p.featured)
 and (coalesce(p_exclude_slug,'')='' or p.slug<>p_exclude_slug)
 ), ranked as (
 select m.*, row_number() over(partition by m.id order by m.effective,m.variant_id) as rn,
 min(m.effective) over(partition by m.id)<>max(m.effective) over(partition by m.id) as varies
 from matched m
 ), page as (
 select r.* from ranked r where r.rn=1
 order by case when p_sort='price_asc' then r.effective end asc,
          case when p_sort='price_desc' then r.effective end desc,
          r.published_at desc,r.id
 offset p_offset limit p_limit
 )
 select r.id,r.slug,r.name,r.cat_slug,r.cat_name,r.published_at,r.featured,r.effective,r.regular,r.varies,
        im.object_path,im.alt_text
 from page r
 left join lateral (select pi.object_path,pi.alt_text from public.product_images pi
 where pi.product_id=r.id order by pi.position,pi.id limit 1) im on true
 order by case when p_sort='price_asc' then r.effective end asc,
          case when p_sort='price_desc' then r.effective end desc,
          r.published_at desc,r.id;
end $$;
revoke all on function public.storefront_catalog(text,text,bigint,bigint,text,text,text,boolean,text,integer,integer) from public,anon,authenticated;
grant execute on function public.storefront_catalog(text,text,bigint,bigint,text,text,text,boolean,text,integer,integer) to anon,authenticated;

-- Details return sold-out variants too, with 0 quantity; inactive variants
-- are intentionally omitted. No quantity is guaranteed until future checkout.
create function public.storefront_variants(p_slug text)
returns table(variant_id uuid,sku text,size text,color text,price_paise bigint,sale_price_paise bigint,quantity_limit integer)
language sql stable security invoker set search_path='' as $$
 select v.id,v.sku,v.size,v.color,v.price_paise,v.sale_price_paise,s.quantity_limit
 from public.product_variants v
 join public.products p on p.id=v.product_id
 join public.categories c on c.id=p.category_id
 join storefront_internal.visible_stock() s on s.variant_id=v.id
 where p.slug=p_slug and p.status='published' and p.published_at<=now() and c.active and v.active
 order by v.size,v.color,v.id
$$;
revoke all on function public.storefront_variants(text) from public,anon,authenticated;
grant execute on function public.storefront_variants(text) to anon,authenticated;

create function public.storefront_options(p_category text default '')
returns table(kind text,value text)
language sql stable security invoker set search_path='' as $$
 with eligible as (
 select v.size,v.color from public.product_variants v
 join public.products p on p.id=v.product_id
 join public.categories c on c.id=p.category_id
 join storefront_internal.visible_stock() s on s.variant_id=v.id and s.quantity_limit>0
 where p.status='published' and p.published_at<=now() and c.active and v.active
 and (coalesce(p_category,'')='' or c.slug=p_category)
 )
 select 'size'::text,trim(e.size) from eligible e
 union
 select 'color'::text,trim(e.color) from eligible e
 order by 1,2
$$;
revoke all on function public.storefront_options(text) from public,anon,authenticated;
grant execute on function public.storefront_options(text) to anon,authenticated;
commit;
