-- Refresh only the untouched gate directions. Knowledge reindexes changed passages on startup.
with revised as (
  update atlas_documents d
     set body = replace(d.body, copy.previous, copy.current_text),
         revision = revision + 1, updated = now()
    from (values
      ('Follow the small arrow through the gate and along the aisle.', 'Follow the thin light-blue line from the entrance to your seat.'),
      ('Suivez la petite flèche dans l’allée.', 'Suivez la fine ligne bleu clair jusqu’à votre place.'),
      ('اتبع السهم الصغير في الممر.', 'اتبع الخط الرفيع باللون الأزرق الفاتح حتى مقعدك.'),
      ('وتبع السهم الصغير.', 'وتبع الخط الرقيق باللون الزرق الفاتح حتى للبلاصة ديالك.')
    ) as copy(previous, current_text)
   where d.topic = 'gate' and d.revision = 1 and strpos(d.body, copy.previous) > 0
   returning d.id
)
delete from atlas_chunks where document in (select id from revised);
