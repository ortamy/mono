-- 109: публикация двух связок (Шаг 6).
--
-- 104 засеяла связки и их состав, 107 держала их в draft до готовности
-- storefront. Теперь /bundles/[slug] умеет рендерить состав и экономию, поэтому
-- связки можно продавать.
--
-- Цена Standard не берётся из головы: она пересчитывается как −15% от суммы
-- Standard-цен трёх живых компонентов. Если состав неполный или компонент не
-- live, миграция падает — лучше не продавать связку, чем выдать не тот доступ.

begin;

-- Связка продаётся только если все её компоненты live (validateBundleItems).
-- email-hunter и outreach-agent были draft как «скоро»; без них sales-team
-- остаётся непродаваемым, поэтому публикуем и их — в составе связки.
update public.marketplace_products
set status = 'live',
    updated_at = now()
where slug in ('email-hunter', 'outreach-agent')
  and status = 'draft';

do $publish$
declare
  v_slug text;
  v_items integer;
  v_live_items integer;
  v_list_total numeric;
  v_standard numeric;
begin
  foreach v_slug in array array['bundle-ai-visibility', 'bundle-sales-team']
  loop
    select
      count(*),
      count(*) filter (where component.status = 'live')
    into v_items, v_live_items
    from public.marketplace_bundle_items item
    join public.marketplace_products bundle
      on bundle.id = item.bundle_product_id
    join public.marketplace_products component
      on component.id = item.component_product_id
    where bundle.slug = v_slug;

    if v_items <> 3 or v_live_items <> 3 then
      raise exception
        '109: связка % должна состоять из 3 live-агентов (сейчас % из %)',
        v_slug, v_live_items, v_items;
    end if;

    select sum(tier.price_usd)
    into v_list_total
    from public.marketplace_bundle_items item
    join public.marketplace_products bundle
      on bundle.id = item.bundle_product_id
    join public.marketplace_tiers tier
      on tier.product_id = item.component_product_id
     and tier.tier = 'standard'
     and tier.is_active = true
    where bundle.slug = v_slug;

    if v_list_total is null or v_list_total <= 0 then
      raise exception '109: у связки % нет Standard-цен компонентов', v_slug;
    end if;

    v_standard := round(v_list_total * 0.85, 2);

    update public.marketplace_products
    set status = 'live',
        delivery_mode = 'self-serve',
        updated_at = now()
    where slug = v_slug
      and status = 'draft';

    update public.marketplace_tiers
    set price_usd = v_standard,
        is_active = true,
        updated_at = now()
    where product_id = (select id from public.marketplace_products where slug = v_slug)
      and tier = 'standard';

    -- Mindful = Standard × 3.5, как у агентов; Super Smart = Custom (0).
    update public.marketplace_tiers
    set price_usd = round(v_standard * 3.5, 2),
        is_active = true,
        updated_at = now()
    where product_id = (select id from public.marketplace_products where slug = v_slug)
      and tier = 'mindful';

    update public.marketplace_tiers
    set price_usd = 0,
        is_active = true,
        updated_at = now()
    where product_id = (select id from public.marketplace_products where slug = v_slug)
      and tier = 'super-smart';

    raise notice '109: % → live, Standard $%', v_slug, v_standard;
  end loop;
end
$publish$;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('109', '109_publish_bundles')
on conflict (version) do nothing;
