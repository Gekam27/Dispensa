-- Dispensa: ultimo prezzo per prodotto e catena, per le "alternative più economiche"
-- (stessa voce, altra marca: spesso la marca del distributore).

create view public.v_product_prices with (security_invoker = true) as
select distinct on (p.user_id, p.product_id, p.chain_id)
  p.user_id, p.product_id, p.item_id, p.chain_id, p.price, p.price_per_unit, p.source, p.observed_at
from public.prices p
where p.product_id is not null
order by p.user_id, p.product_id, p.chain_id, (p.source = 'receipt') desc, p.observed_at desc, p.created_at desc;
