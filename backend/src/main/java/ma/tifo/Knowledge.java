package ma.tifo;

import static ma.tifo.Security.check;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.springframework.boot.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/tifo/admin/knowledge")
class Knowledge implements ApplicationRunner {
  final JdbcTemplate db;
  final Encoder encoder;
  final ObjectMapper json;
  volatile boolean vector;
  static final List<String> LANGS = List.of("en", "fr", "ar", "ary");

  Knowledge(JdbcTemplate db, Encoder encoder, ObjectMapper json) {
    this.db = db;
    this.encoder = encoder;
    this.json = json;
  }

  record Document(
      Long id,
      @NotBlank @Size(max = 100) String title,
      @NotBlank @Size(max = 40000) String body,
      @NotNull @Pattern(regexp = "en|fr|ar|ary|all") String language,
      int revision) {}

  record Passage(long id, String title, String topic, int part, String text, double score) {}

  record Upload(@NotBlank @Size(max = 2800000) String pdf) {}

  @Override
  @Transactional
  public void run(ApplicationArguments args) throws IOException {
    vector =
        db.queryForObject(
            "select exists(select from pg_extension where extname='vector')", Boolean.class);
    db.execute("select pg_advisory_xact_lock(830038)");
    if (!db.queryForObject("select is_called from atlas_documents_id_seq", Boolean.class)) {
      try (var in = new ClassPathResource("atlas/guide.json").getInputStream()) {
        for (String[] topic : json.readValue(in, String[][].class))
          for (int i = 0; i < LANGS.size(); i++)
            db.update(
                "insert into atlas_documents(title,topic,language,body) values(?,?,?,?)",
                topic[1],
                topic[0],
                LANGS.get(i),
                topic[i + 2]);
      }
    }
    if (encoder.installed()) {
      for (var doc :
          db.queryForList(
              "select id,title,body from atlas_documents d where not exists (select from"
                  + " atlas_chunks c where c.document=d.id)")) {
        if (!index((long) doc.get("id"), (String) doc.get("title"), (String) doc.get("body")))
          break;
      }
    }
  }

  static List<String> chunks(String body) {
    List<String> parts = new ArrayList<>();
    String clean = body.strip().replaceAll("\\s+", " ");
    for (int start = 0; start < clean.length(); ) {
      int end = Math.min(clean.length(), start + 340);
      if (end < clean.length()) {
        int last = clean.lastIndexOf(' ', end);
        if (last > start + 160) end = last;
        if (Character.isHighSurrogate(clean.charAt(end - 1))) end--;
      }
      parts.add(clean.substring(start, end).strip());
      if (end == clean.length()) break;
      int next = clean.indexOf(' ', end - 48);
      start = next >= 0 && next < end ? next + 1 : end;
    }
    return parts;
  }

  boolean index(long id, String title, String text) {
    var parts = chunks(text);
    var vectors = encoder.embed(parts.stream().map(p -> title + "\n" + p).toList());
    if (vectors == null) return false;
    db.update("delete from atlas_chunks where document=?", id);
    db.batchUpdate(
        "insert into atlas_chunks(document,part,passage,embedding) values(?,?,?,?::real[])",
        java.util.stream.IntStream.range(0, parts.size())
            .mapToObj(
                i ->
                    new Object[] {
                      id,
                      i + 1,
                      parts.get(i),
                      Arrays.toString(vectors[i]).replace('[', '{').replace(']', '}')
                    })
            .toList());
    return true;
  }

  // Short dialect phrases benefit from domain terms in addition to sentence similarity.
  static String topic(String q) {
    if (Atlas.has(
        q,
        "refund|cancel|extra ticket|unwanted|rembours|annul|en trop|استرج|إلغاء|الغي|نرجع|زايدة"))
      return "refund";
    if (Atlas.has(q, "wheelchair|accessib|step.free|fauteuil|كرسي متحرك|ولوج|بلا درج"))
      return "access";
    if (Atlas.has(q, "password|verification|sign.in|mot de passe|code de|رمز|كود|سر|باسورد"))
      return "account";
    if (Atlas.has(q, "transfer|send a ticket|transfér|transferer|تحويل|نصيفط")) return "transfer";
    if (Atlas.has(q, "expir|how long|combien de temps|مهلة|مدة الحجز")) return "hold";
    if (Atlas.has(q, "payment|credit card|paypal|paiement|دفع|خلاص")) return "payment";
    if (Atlas.has(q, "gate|directions|walk to|porte|itinéraire|بوابة|الباب|نوصل")) return "gate";
    if (Atlas.has(q, "adjacent|together|côte à côte|متجاورة|حد بعض")) return "seating";
    return "";
  }

  Optional<Passage> retrieve(String query, String lang) {
    String term = topic(query);
    var v = encoder.embed(List.of(query));
    if (v == null) return Optional.empty();
    List<Passage> results;
    if (vector) {
      results =
          db.query(
              """
  select d.id,d.title,d.topic,c.part,c.passage,1-(c.embedding::vector(384) <=> ?::vector)+case when d.topic=? then 0.36 else 0 end as score
  from atlas_chunks c join atlas_documents d on c.document=d.id
  where d.language in ('all',?) order by score desc,d.id,c.part limit 1
""",
              (r, i) ->
                  new Passage(
                      r.getLong(1),
                      r.getString(2),
                      r.getString(3),
                      r.getInt(4),
                      r.getString(5),
                      r.getDouble(6)),
              Arrays.toString(v[0]),
              term,
              lang);
    } else {
      results =
          db.query(
              """
select d.id,d.title,d.topic,c.part,c.passage,c.embedding
from atlas_chunks c join atlas_documents d on c.document=d.id where d.language in ('all',?)
""",
              (r, i) -> {
                Float[] data = (Float[]) r.getArray(6).getArray();
                double score = term.equals(r.getString(3)) ? .36 : 0;
                for (int k = 0; k < 384; k++) score += data[k] * v[0][k];
                return new Passage(
                    r.getLong(1),
                    r.getString(2),
                    r.getString(3),
                    r.getInt(4),
                    r.getString(5),
                    score);
              },
              lang);
    }
    return results.stream()
        .max(Comparator.comparingDouble(Passage::score))
        .filter(p -> p.score >= .46);
  }

  @GetMapping
  Object list() {
    return Map.of(
        "engine",
        vector ? "pgvector" : "Local cosine",
        "installed",
        encoder.installed(),
        "documents",
        db.queryForList(
            "select d.*,count(c.part) as chunks from atlas_documents d left join atlas_chunks c on"
                + " d.id=c.document group by d.id order by d.updated desc,d.id"));
  }

  @PostMapping
  @Transactional
  Object save(@Valid @RequestBody Document doc) {
    Long id = doc.id;
    check(doc.body.indexOf(0) < 0 && doc.title.indexOf(0) < 0, 400, "Use plain text.");
    if (id == null)
      id =
          db.queryForObject(
              "insert into atlas_documents(title,body,language) values(?,?,?) returning id",
              Long.class,
              doc.title.strip(),
              doc.body.strip(),
              doc.language);
    else
      check(
          db.update(
                  "update atlas_documents set"
                      + " title=?,body=?,language=?,revision=revision+1,updated=now() where id=?"
                      + " and revision=?",
                  doc.title.strip(),
                  doc.body.strip(),
                  doc.language,
                  id,
                  doc.revision)
              == 1,
          409,
          "Document changed. Reload first.");
    check(
        index(id, doc.title, doc.body),
        503,
        "Encoder unavailable. The previous index was preserved.");
    return Map.of("id", id);
  }

  @PostMapping("/{id}/delete")
  void remove(@PathVariable long id, @RequestParam int revision) {
    check(
        db.update("delete from atlas_documents where id=? and revision=?", id, revision) == 1,
        409,
        "Document changed. Reload first.");
  }

  @PostMapping("/extract")
  Object extract(@Valid @RequestBody Upload upload) throws IOException, InterruptedException {
    byte[] bytes = Base64.getDecoder().decode(upload.pdf);
    check(
        bytes.length < 2097153
            && new String(bytes, 0, Math.min(5, bytes.length), StandardCharsets.US_ASCII)
                .equals("%PDF-"),
        400,
        "Choose a PDF up to 2 MB.");
    Path src = Files.createTempFile("atlas-", ".pdf"),
        dest = Files.createTempFile("atlas-", ".txt");
    try {
      Files.write(src, bytes);
      Process process =
          new ProcessBuilder(
                  "pdftotext", "-enc", "UTF-8", "-l", "40", src.toString(), dest.toString())
              .redirectError(ProcessBuilder.Redirect.DISCARD)
              .start();
      if (!process.waitFor(10, TimeUnit.SECONDS)) {
        process.destroyForcibly();
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Document extraction timed out.");
      }
      check(
          process.exitValue() == 0 && Files.size(dest) <= 160000,
          400,
          "Unable to read PDF. Try a shorter text document.");
      String text = Files.readString(dest).strip();
      check(
          !text.isBlank() && text.length() <= 40000,
          400,
          "Choose a searchable PDF up to 40,000 characters.");
      return Map.of("text", text);
    } finally {
      Files.deleteIfExists(src);
      Files.deleteIfExists(dest);
    }
  }
}
