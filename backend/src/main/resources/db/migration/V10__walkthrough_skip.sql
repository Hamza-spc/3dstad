-- Only replace the previous built-in text, including installations seeded after V9.
-- Atlas reindexes these passages at startup. Preserve customized documents.
with revised as (
  update atlas_documents d
     set body = guide.replacement, revision = revision + 1, updated = now()
    from (values
      ('To reach your seat from the gate, open its 3D view and press naviguate. Follow the thin light-blue line from the entrance to your seat. Use My tickets to display a confirmed pass.',
       'Open the 3D seat view and select naviguate or Level route to watch the walk from the gate to your seat. Select Skip to go straight to the seat view. Use My tickets to display a confirmed pass.'),
      ('Pour aller de la porte à votre siège, ouvrez la vue 3D puis Itinéraire. Suivez la fine ligne bleu clair jusqu’à votre place. Retrouvez votre billet dans Mes billets.',
       'Ouvrez la vue 3D du siège et choisissez Itinéraire pour voir le trajet depuis la porte. Appuyez sur Passer pour aller directement à votre place. Retrouvez votre billet dans Mes billets.'),
      ('للوصول من البوابة إلى مقعدك افتح العرض الثلاثي الأبعاد واختر المسار. اتبع الخط الرفيع باللون الأزرق الفاتح حتى مقعدك. تجد تذكرتك المؤكدة في تذاكري.',
       'افتح العرض الثلاثي الأبعاد لمقعدك واختر المسار لمشاهدة الطريق من البوابة. اضغط على تخطي للانتقال مباشرة إلى مقعدك. تجد تذكرتك المؤكدة في تذاكري.'),
      ('باش توصل من الباب للبلاصة ديالك، حل المعاينة واختار المسار وتبع الخط الرقيق باللون الزرق الفاتح حتى للبلاصة ديالك. التيكي ديالك فتذاكري.',
       'حل المعاينة ديال البلاصة ديالك واختار المسار باش تشوف الطريق من الباب. إلا بغيتي تمشي نيشان للبلاصة ديالك، ضغط على تخطي. التيكي ديالك فتذاكري.')
    ) as guide(previous, replacement)
   where d.topic = 'gate' and d.title = 'Entry and seat directions'
     and d.revision in (1, 2) and d.body = guide.previous
   returning d.id
)
delete from atlas_chunks where document in (select id from revised);
