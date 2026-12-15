-- Dispensa: catene norvegesi e categorie di partenza. Si può rieseguire senza danni.

insert into public.chains (id, name, color, loyalty_program, kassal_code, sort) values
  ('rema',       'Rema 1000',   '#0F3B8C', 'ae',    'REMA_1000',   10),
  ('kiwi',       'Kiwi',        '#7AB929', 'trumf', 'KIWI',        20),
  ('bunnpris',   'Bunnpris',    '#E30613', null,    'BUNNPRIS',    30),
  ('coop-extra', 'Coop Extra',  '#F4C300', 'coop',  'COOP_EXTRA',  40),
  ('coop-prix',  'Coop Prix',   '#E2001A', 'coop',  'COOP_PRIX',   50),
  ('coop-mega',  'Coop Mega',   '#00387B', 'coop',  'COOP_MEGA',   60),
  ('obs',        'Obs',         '#004A9F', 'coop',  'COOP_OBS',    70),
  ('meny',       'Meny',        '#C8102E', 'trumf', 'MENY_NO',     80),
  ('spar',       'Spar',        '#00843D', 'trumf', 'SPAR_NO',     90),
  ('joker',      'Joker',       '#F7A600', 'trumf', 'JOKER_NO',   100),
  ('oda',        'Oda',         '#FF6D58', null,    'ODA_NO',     110),
  ('coop-marked','Coop Marked', '#E2001A', 'coop',  'COOP_MARKED', 75),
  ('europris',   'Europris',    '#00539F', null,    'EUROPRIS_NO',120),
  ('normal',     'Normal',      '#E4007C', null,    null,         130),
  ('clas-ohlson','Clas Ohlson', '#005C9E', null,    null,         140),
  ('biltema',    'Biltema',     '#0060A9', null,    null,         150),
  ('altro',      'Altro',       '#64748B', null,    null,         999)
on conflict (id) do update set name = excluded.name, color = excluded.color,
  loyalty_program = excluded.loyalty_program, kassal_code = excluded.kassal_code, sort = excluded.sort;

insert into public.categories (id, name, sort) values
  ('carne',      'Carne',             10),
  ('pesce',      'Pesce',             20),
  ('latticini',  'Latticini e uova',  30),
  ('frutta-verdura', 'Frutta e verdura', 40),
  ('pane-cereali', 'Pane e cereali',  50),
  ('pasta-riso', 'Pasta, riso e legumi', 60),
  ('dispensa',   'Dispensa (olio, sughi, spezie)', 70),
  ('surgelati',  'Surgelati',         80),
  ('bevande',    'Bevande',           90),
  ('snack',      'Snack e dolci',    100),
  ('casa',       'Casa e pulizia',   110),
  ('igiene',     'Igiene personale', 120),
  ('elettronica','Elettronica e ferramenta', 130),
  ('altro',      'Altro',            999)
on conflict (id) do update set name = excluded.name, sort = excluded.sort;
