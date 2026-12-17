package ma.tifo;

import com.fasterxml.jackson.databind.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/tifo")
class Atlas {
  final JdbcTemplate db;
  final Knowledge knowledge;
  final Encoder encoder;
  final Accounts accounts;
  final JsonNode predictions;

  Atlas(JdbcTemplate db, Encoder encoder, Knowledge knowledge, Accounts accounts, ObjectMapper json)
      throws IOException {
    this.encoder = encoder;
    this.db = db;
    this.knowledge = knowledge;
    this.accounts = accounts;
    try (var in = new ClassPathResource("atlas/football.json").getInputStream()) {
      predictions = json.readTree(in);
    }
  }

  @GetMapping("/atlas/predictions")
  JsonNode predictions() {
    return predictions;
  }

  record Question(
      @NotBlank @Size(max = 500) String text,
      @NotNull @jakarta.validation.constraints.Pattern(regexp = "en|fr|ar|ary") String lang) {}

  // Search intents are read-only. Only the existing authenticated checkout can hold a seat.
  static final Map<String, List<String>> EXAMPLES = new LinkedHashMap<>();

  static {
    EXAMPLES.put(
        "seats",
        List.of(
            "Find seats together near the pitch",
            "I want to buy two cheap tickets",
            "the best view of the match",
            "je cherche deux places côte à côte",
            "أريد حجز مقعدين متجاورين",
            "بغيت جوج بلايص حد بعضياتهم"));
    EXAMPLES.put(
        "matches",
        List.of(
            "Which matches are available?",
            "Recommend a game for me",
            "Quels matchs sont prévus ?",
            "ما هي المباريات المتاحة؟"));
    EXAMPLES.put(
        "wallet",
        List.of("Show my tickets and reservations", "Voir mes réservations", "فين تذاكري"));
    EXAMPLES.put(
        "human",
        List.of(
            "I want to contact customer support",
            "Parler à un agent",
            "بغيت نهضر مع خدمة الزبناء"));
    EXAMPLES.put(
        "predict",
        List.of("Who will win the tournament?", "match predictions and scores", "من سيفوز بالكأس"));
  }

  static final List<String> examples =
      EXAMPLES.values().stream().flatMap(Collection::stream).toList();
  volatile float[][] labels;

  record Intent(String action, double confidence) {}

  Intent intent(String input) {
    var result = new Intent("unknown", .51);
    if (labels == null) labels = encoder.embed(examples);
    var candidates = labels;
    if (candidates == null) return result;
    var q = encoder.embed(List.of(input));
    if (q == null) return result;
    int index = 0;
    for (var entry : EXAMPLES.entrySet()) {
      for (String example : entry.getValue()) {
        var vec = candidates[index++];
        double score = 0;
        for (int k = 0; k < 384; k++) score += vec[k] * q[0][k];
        if (score > result.confidence) result = new Intent(entry.getKey(), score);
      }
    }
    return result;
  }

  @PostMapping("/atlas/ask")
  Object ask(
      @Valid @RequestBody Question req,
      @AuthenticationPrincipal User user,
      HttpServletRequest http) {
    accounts.throttle("atlas-" + (user == null ? http.getRemoteAddr() : user.id()), 120);
    var source = knowledge.retrieve(req.text, req.lang);
    var intent = intent(req.text);
    if (source.isPresent()
        && (source.get().topic().equals(Knowledge.topic(req.text))
            || intent.action.equals("unknown")
            || source.get().score() > intent.confidence + .03))
      return Map.of("action", "answer", "source", source.get());
    return Map.of("action", intent.action);
  }

  @GetMapping("/atlas/mine")
  Object mine(@AuthenticationPrincipal User user) {
    return db.queryForList(
        """
select b.fixture, b.block,b.status, b.price, b.expires, array_agg(t.seat order by t.seat)::text as seats
from bookings b join tickets t on b.id=t.booking join current_fixtures f on b.fixture=f.id
where coalesce(t.holder,b.owner)=? and t.active and
   (b.status='CONFIRMED' or (b.status='HOLD' and b.expires>now()))
group by b.id order by b.created desc limit 20
""",
        user.id());
  }

  static boolean has(String text, String regex) {
    return Pattern.compile(regex, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
        .matcher(text)
        .find();
  }

  record Triage(String category, int priority, String sentiment, String advice) {}

  Triage triage(String text) {
    String lang =
        has(text, "[ء-ي]")
            ? (has(text, "بغيت|ديال|شنو|كاين") ? "ary" : "ar")
            : has(text, "\\b(je|une|mon|du|mes|ma|pour|billet|remboursement|paiement)\\b")
                ? "fr"
                : "en";
    var hit = knowledge.retrieve(text, lang).orElse(null);
    boolean danger = has(text, "stolen|fraud|unauthori|hacked|piraté|volé|مسروق|احتيال");
    boolean negative =
        danger
            || has(
                text,
                "angry|upset|failed|declined|terrible|wrong|disappoint|unhappy|unwanted|extra"
                    + " ticket|refus|déçu|erreur|mécontent|فشل|غاضب|مشكل|رفض");
    boolean urgent =
        danger
            || has(
                text,
                "urgent|stranded|gate closed|denied entry|blocked at|au stade|عاجل|البوابة مغلقة");
    String category =
        danger
            ? "security"
            : has(
                    text,
                    "refund|cancel|unwanted|extra ticket|en"
                        + " trop|rembours|annul|استرجاع|إلغاء|زايدة")
                ? "refund"
                : has(text, "payment|card declined|paiement|دفع|الخلاص")
                    ? "payment"
                    : has(text, "gate|admission|entry|بوابة")
                        ? "gate"
                        : hit == null ? "general" : hit.topic();
    String advice =
        List.of(
                "Your request is in the support inbox. A team member can review it here.",
                "Votre demande est dans la boîte de réception du support. Un agent pourra la"
                    + " traiter ici.",
                "تم إرسال طلبك إلى فريق الدعم للمراجعة.",
                "الطلب ديالك وصل لفريق الدعم.")
            .get(Knowledge.LANGS.indexOf(lang));
    if (!danger && hit != null && (category.equals(hit.topic()) || category.equals("general")))
      advice = hit.text() + " [" + hit.title() + " · " + hit.part() + "]";
    return new Triage(
        category,
        urgent ? 3 : negative ? 2 : 1,
        negative ? "negative" : has(text, "thanks|excellent|merci|شكرا") ? "positive" : "neutral",
        advice);
  }

  void classify(UUID id, String text) {
    var t = triage(text);
    db.update(
        "update cases set category=?,priority=?,sentiment=?,auto_answer=? where id=?",
        t.category,
        t.priority,
        t.sentiment,
        t.advice,
        id);
  }

  @GetMapping("/staff/atlas/{thread}")
  Object brief(@PathVariable UUID thread) {
    var rows =
        db.queryForList(
            """
              select case when m.author=c.owner then 'Fan' else 'Agent' end as speaker, m.body
              from messages m join cases c on m.thread=c.id where c.id=? order by m.id
            """,
            thread);
    Security.check(!rows.isEmpty(), 404, "Conversation not found.");
    // Extract the original request, latest agent action, and latest fan update.
    Set<Integer> selected = new TreeSet<>(List.of(0));
    for (String who : List.of("Fan", "Agent")) {
      for (int i = rows.size() - 1; i >= 0; i--)
        if (rows.get(i).get("speaker").equals(who)) {
          selected.add(i);
          break;
        }
    }
    var summary =
        selected.stream()
            .map(
                i -> {
                  var message = rows.get(i);
                  String body = message.get("body").toString().replaceAll("\\s+", " ");
                  return message.get("speaker")
                      + " · "
                      + (body.length() > 170 ? body.substring(0, 167) + "…" : body);
                })
            .toList();
    var last =
        rows.stream().filter(r -> r.get("speaker").equals("Fan")).reduce((a, b) -> b).orElseThrow();
    var info = triage(last.get("body").toString());
    String suggestion =
        switch (info.category) {
          case "security" ->
              "Please do not share your password or verification code. Can you confirm which"
                  + " booking was affected so we can investigate?";
          case "refund" ->
              "I can check the cancellation deadline for you. Please confirm which row and seat you"
                  + " would like to cancel. Keep any seats you still need selected.";
          default -> info.advice;
        };
    return Map.of("summary", summary, "suggestion", suggestion, "triage", info);
  }
}
