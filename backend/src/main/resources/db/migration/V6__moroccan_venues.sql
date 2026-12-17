-- Design 0 through 4 continue to share the original sections. The six new
-- designs have disjoint section ranges so all existing ticket keys stay valid.
alter table venues drop constraint venues_design_check;
alter table venues add constraint venues_design_check check(design between 0 and 10);
alter table venues add column layout int generated always as
  (case when design < 5 then 0 else design end) stored;
alter table seats add column layout int generated always as
  (case when block < 5000 then 0 else block/1000 end) stored;
create index seats_layout_block on seats(layout,block);

-- Separate illustrative events. Never move existing fixtures or their reservations.
with new_venues as (
 insert into venues(name,city,design) values
 ('Grand Stade Hassan II','Benslimane',5),
 ('Prince Moulay Abdellah','Rabat',6),
 ('Grand Stade de Marrakech','Marrakech',7),
 ('Ibn Batouta Stadium','Tangier',8),
 ('Grand Stade d’Agadir','Agadir',9),
 ('Complexe Sportif de Fès','Fès',10)
 returning id,design
)
insert into fixtures(home,away,venue,kickoff,closes,base)
select 'Morocco',m.team,v.id,m.kick,m.kick,m.base
from new_venues v join (values
 (5,'Portugal',timestamptz '2030-06-12 20:00+01',75),
 (6,'Senegal',timestamptz '2030-06-15 18:00+01',55),
 (7,'Egypt',timestamptz '2030-06-18 20:00+01',40),
 (8,'Germany',timestamptz '2030-06-21 20:00+01',65),
 (9,'Ghana',timestamptz '2030-06-24 18:00+01',35),
 (10,'Tunisia',timestamptz '2030-06-27 18:00+01',30)
) as m(design,team,kick,base) using(design) order by v.design;
