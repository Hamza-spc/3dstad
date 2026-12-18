-- Independent 2030 sample competition. Preserve all existing fixture keys.
create table cup_teams (
 code text primary key, name text unique not null, federation text not null,
 pool text not null check(pool ~ '^[A-L]$'), seed int not null check(seed between 1 and 4),
 unique(pool,seed) deferrable initially deferred
);
insert into cup_teams values
 ('MAR','Morocco','CAF','A',1),
 ('BRA','Brazil','CONMEBOL','A',2),
 ('SUI','Switzerland','UEFA','A',3),
 ('GHA','Ghana','CAF','A',4),
 ('ARG','Argentina','CONMEBOL','B',1),
 ('DEN','Denmark','UEFA','B',2),
 ('EGY','Egypt','CAF','B',3),
 ('NZL','New Zealand','OFC','B',4),
 ('FRA','France','UEFA','C',1),
 ('COL','Colombia','CONMEBOL','C',2),
 ('KOR','South Korea','AFC','C',3),
 ('TUN','Tunisia','CAF','C',4),
 ('ESP','Spain','UEFA','D',1),
 ('URU','Uruguay','CONMEBOL','D',2),
 ('KSA','Saudi Arabia','AFC','D',3),
 ('RSA','South Africa','CAF','D',4),
 ('ENG','England','UEFA','E',1),
 ('JPN','Japan','AFC','E',2),
 ('NGA','Nigeria','CAF','E',3),
 ('CRC','Costa Rica','Concacaf','E',4),
 ('POR','Portugal','UEFA','F',1),
 ('CRO','Croatia','UEFA','F',2),
 ('AUS','Australia','AFC','F',3),
 ('CMR','Cameroon','CAF','F',4),
 ('NED','Netherlands','UEFA','G',1),
 ('MEX','Mexico','Concacaf','G',2),
 ('ALG','Algeria','CAF','G',3),
 ('IRQ','Iraq','AFC','G',4),
 ('GER','Germany','UEFA','H',1),
 ('SEN','Senegal','CAF','H',2),
 ('CAN','Canada','Concacaf','H',3),
 ('UZB','Uzbekistan','AFC','H',4),
 ('BEL','Belgium','UEFA','I',1),
 ('ECU','Ecuador','CONMEBOL','I',2),
 ('QAT','Qatar','AFC','I',3),
 ('JAM','Jamaica','Concacaf','I',4),
 ('ITA','Italy','UEFA','J',1),
 ('CIV','Ivory Coast','CAF','J',2),
 ('IRN','Iran','AFC','J',3),
 ('PAN','Panama','Concacaf','J',4),
 ('USA','United States','Concacaf','K',1),
 ('AUT','Austria','UEFA','K',2),
 ('PAR','Paraguay','CONMEBOL','K',3),
 ('CHN','China','AFC','K',4),
 ('TUR','Turkey','UEFA','L',1),
 ('NOR','Norway','UEFA','L',2),
 ('CHI','Chile','CONMEBOL','L',3),
 ('HON','Honduras','Concacaf','L',4);

create table cup_matches (
 number int primary key check(number between 1 and 104),
 fixture int unique not null references fixtures,
 stage text not null, pool text, home_ref text not null, away_ref text not null,
 ready boolean not null, hg int check(hg between 0 and 99), ag int check(ag between 0 and 99),
 hp int check(hp between 0 and 99), ap int check(ap between 0 and 99),
 check ((hg is null)=(ag is null) and (hp is null)=(ap is null)),
 check (hg is null or ready),
 check ((hp is not null)=(pool is null and hg is not null and hg=ag)),
 check (hp is null or hp<>ap)
);
create table cup_version (id int primary key check(id=1), revision int not null);
insert into cup_version values (1,0);

-- Two groups each day, staggered starts and simultaneous final group fixtures.
-- Rotate through six Moroccan venues, reserving a separate ground for each game.
do $$
declare
 n int; i int; g text; a text; b text; stage text; home_name text; away_name text;
 game_day date; slot int; start_time timestamptz; ground int; fid int; price int;
begin
 for n in 1..104 loop
   i:=n-1; g:=null; price:=40;
   if n<=72 then
     stage:='Groups'; g:=chr(65+i%24/2);
     a:=g||(array[1,3,1,4,4,2])[i/24*2+i%2+1];
     b:=g||(array[2,4,3,2,1,3])[i/24*2+i%2+1];
     game_day:=date '2030-06-12'+i/4;
     slot:=(case when n>48 then (array[16,16,20,20]) else (array[12,15,18,21]) end)[i%4+1];
   elsif n<=88 then
     stage:='Round of 32'; price:=65;
     a:=(array['1A','2E','1B','1I','1C','2G','1D','1J','1E','2A','1F','1K','1G','2C','1H','1L'])[n-72];
     b:=(array['T1','2F','T2','2J','T3','2H','T4','2K','T5','2B','T6','2L','T7','2D','T8','2I'])[n-72];
     game_day:=date '2030-07-02'+(n-73)/4; slot:=12+3*((n-73)%4);
   elsif n<=102 then
     a:='W'||(2*n-105); b:='W'||(2*n-104);
     if n<=96 then
       stage:='Round of 16'; price:=90; game_day:=date '2030-07-08'+(n-89)/2;
     elsif n<=100 then
       stage:='Quarter-finals'; price:=125; game_day:=date '2030-07-14'+(n-97)/2;
     else
       stage:='Semi-finals'; price:=175; game_day:=date '2030-07-18'+(n-101);
     end if;
     slot:=case when n%2=1 and n<101 then 16 else 20 end;
   elsif n=103 then
     stage:='Third place'; price:=145; a:='L101'; b:='L102'; game_day:=date '2030-07-22'; slot:=18;
   else
     stage:='Final'; price:=240; a:='W101'; b:='W102'; game_day:=date '2030-07-23'; slot:=20;
   end if;
   start_time:=(game_day+make_time(slot,0,0)) at time zone 'Africa/Casablanca';
   select v.id into strict ground from venues v where v.layout<>0 and not exists
     (select from fixtures x where x.venue=v.id and (x.kickoff at time zone 'Africa/Casablanca')::date=game_day)
     order by (v.design-5+6-(case when n=104 then 0 else i%6 end))%6, v.id limit 1;
   select name into home_name from cup_teams where pool||seed=a;
   select name into away_name from cup_teams where pool||seed=b;
   insert into fixtures(home,away,venue,kickoff,closes,base)
     values(coalesce(home_name,a),coalesce(away_name,b),ground,start_time,start_time,price)
     returning id into fid;
   insert into cup_matches values (n,fid,stage,g,a,b,n<=72);
 end loop;
end $$;
