package ma.tifo;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@EnableScheduling
public class Tifo {
  public static void main(String[] args) {
    var app = new SpringApplication(Tifo.class);
    // Only the hosted demo has this linked Northflank addon.
    if (System.getenv("NF_WC2030_DB_HOST") != null) app.setAdditionalProfiles("morocco-demo");
    app.run(args);
  }
}

@Controller
class Pages {
  private static final String ADMIN_PAGE =
      "/admin/{section:overview|matches|stadiums|seats|users|audit|bookings|payments|support|scanner|intelligence|knowledge|risk|tournament|sales|matchday|traffic|service}";

  @GetMapping({
    "/stadiums",
    "/stadiums/",
    "/stadiums/{slug}",
    "/stadiums/{slug}/",
    "/tournament",
    "/tournament/",
    "/tournament/{section}",
    "/tournament/{section}/",
    "/teams/{code}",
    "/teams/{code}/",
    "/groups",
    "/groups/",
    "/admin",
    "/admin/",
    ADMIN_PAGE,
    ADMIN_PAGE + "/"
  })
  String frontend() {
    return "forward:/index.html";
  }
}

@Component
@org.springframework.core.annotation.Order(1)
class Start implements ApplicationRunner {
  private final JdbcTemplate db;
  private final PasswordEncoder encoder;

  Start(JdbcTemplate db, PasswordEncoder encoder) {
    this.db = db;
    this.encoder = encoder;
  }

  @Transactional
  public void run(ApplicationArguments args) throws IOException {
    db.execute("select pg_advisory_xact_lock(830012)");
    // Expand each layout once from the very same row counts used by the browser.
    var json = new ObjectMapper();
    try (var input = new ClassPathResource("morocco.json").getInputStream()) {
      for (var profile : json.readTree(input)) {
        int design = profile.required("design").asInt();
        int expected = profile.required("capacity").asInt();
        int actual =
            db.queryForObject("select count(*) from seats where layout=?", Integer.class, design);
        if (actual == 0) {
          var path = "venues/" + profile.required("id").asText() + "-layout.json";
          var data =
              new ClassPathResource(path)
                  .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
          actual =
              db.update(
                  """
insert into seats(block,seat,available,premium)
select (s->>'block')::int, r.rownum*1000+n, true,
    (?::jsonb ->> ((s->>'zone')::int))::int
from jsonb_array_elements(?::jsonb) as sec(s)
cross join lateral jsonb_array_elements_text(s->'counts') with ordinality as r(qty,rownum)
cross join lateral generate_series(1,r.qty::int) as seat(n)
where (s->>'block')::int/1000=?
""",
                  profile.required("prices").toString(),
                  data,
                  design);
        }
        if (actual != expected)
          throw new IllegalStateException("Incomplete venue layout " + design);
      }
    }
    String email = System.getenv("ADMIN_EMAIL"), pass = System.getenv("ADMIN_PASSWORD");
    if (email != null && pass != null) {
      Accounts.passwordRules(pass);
      String normalized = email.trim().toLowerCase(Locale.ROOT);
      db.update(
          "insert into users(email,name,password,role,verified) values(?,'WC 2030 MOROCCO"
              + " Admin',?,'ADMIN',true) on conflict(email) do update set"
              + " password=excluded.password where users.role='ADMIN' and users.enabled and users.verified",
          normalized,
          encoder.encode(pass));
    }
  }
}

@Component
class Outbox {
  final JdbcTemplate db;
  final JavaMailSender sender;

  @Value("${spring.mail.host}")
  String host;

  @Value("${tifo.mail-from}")
  String from;

  @Value("${tifo.origin}")
  String origin;

  Outbox(JdbcTemplate db, JavaMailSender sender) {
    this.db = db;
    this.sender = sender;
  }

  @jakarta.annotation.PostConstruct
  void validateOrigin() {
    var uri = java.net.URI.create(origin);
    if (origin.endsWith("/")
        || uri.getHost() == null
        || uri.getUserInfo() != null
        || !uri.getRawPath().isEmpty()
        || uri.getQuery() != null
        || uri.getFragment() != null
        || !("https".equals(uri.getScheme()) || origin.startsWith("http://127.0.0.1:")))
      throw new IllegalStateException(
          "Set APP_ORIGIN to an HTTPS origin without a trailing slash.");
    if (!"127.0.0.1".equals(uri.getHost()) && (host.isBlank() || from.isBlank()))
      throw new IllegalStateException("Configure SMTP_HOST and MAIL_FROM before hosting.");
  }

  String origin() {
    return origin;
  }

  void send(String to, String subject, String body) {
    db.update("insert into mail(recipient,subject,body) values(?,?,?)", to, subject, body);
  }

  void verification(String email, String code, String digest) {
    db.update(
        "insert into mail(recipient,subject,body,verification_digest) values(?,?,?,?)",
        email,
        "Your WC 2030 MOROCCO verification code",
        """
        Your verification code is

        %s

        Enter this code in WC 2030 MOROCCO to verify your email address.
        It expires in 10 minutes. Only the newest code works.

        Never share this code. If you did not create an account, ignore this email.
        """
            .formatted(code),
        digest);
  }

  void notifyUser(UUID user, String subject, String body) {
    send(
        db.queryForObject("select email from users where id=?", String.class, user),
        subject,
        body + "\n" + origin);
  }

  // Keep simulated receipts on the local machine even when account mail uses SMTP.
  void demoReceipt(UUID user, String subject, String body) {
    db.update(
        "insert into mail(recipient,subject,body,local_only) select email,?,?,true from users where"
            + " id=?",
        subject,
        body + "\n" + origin,
        user);
  }

  @Scheduled(fixedDelay = 2000)
  @Transactional
  public void deliver() {
    db.update(
        "delete from mail m using tokens t where m.verification_digest=t.digest and"
            + " t.expires<=now()");
    var batch =
        db.queryForList(
            "select * from mail where due<=now() and attempts<8 order by id limit 5 for update skip"
                + " locked");
    for (var item : batch) {
      try {
        byte[] attachment = (byte[]) item.get("attachment");
        var message = new SimpleMailMessage();
        message.setTo((String) item.get("recipient"));
        message.setSubject((String) item.get("subject"));
        message.setText((String) item.get("body"));
        if ((boolean) item.get("local_only")
            || (host.isBlank() && origin.startsWith("http://127.0.0.1:"))) {
          Path path =
              Files.createDirectories(Path.of(".data/mail")).resolve(item.get("id") + ".txt");
          if ((boolean) item.get("local_only") || attachment != null) {
            var mime = sender.createMimeMessage();
            var receipt = new MimeMessageHelper(mime, attachment != null, "UTF-8");
            receipt.setFrom(
                (boolean) item.get("local_only") || host.isBlank()
                    ? "receipts@wc2030.example"
                    : from);
            receipt.setTo((String) item.get("recipient"));
            receipt.setSubject(message.getSubject());
            receipt.setText(message.getText());
            if (attachment != null)
              receipt.addAttachment(
                  (String) item.get("attachment_name"),
                  new ByteArrayResource(attachment),
                  "application/pdf");
            mime.saveChanges();
            try (var out = Files.newOutputStream(path.resolveSibling(item.get("id") + ".eml"))) {
              mime.writeTo(out);
            }
          }
          Files.writeString(
              path,
              "To: "
                  + item.get("recipient")
                  + "\n"
                  + message.getSubject()
                  + "\n"
                  + message.getText());
        } else {
          if (host.isBlank() || from.isBlank())
            throw new IllegalStateException("Missing SMTP configuration");
          if (attachment == null) {
            message.setFrom(from);
            sender.send(message);
          } else {
            var mime = sender.createMimeMessage();
            var receipt = new MimeMessageHelper(mime, true, "UTF-8");
            receipt.setFrom(from);
            receipt.setTo((String) item.get("recipient"));
            receipt.setSubject(message.getSubject());
            receipt.setText(message.getText());
            receipt.addAttachment(
                (String) item.get("attachment_name"),
                new ByteArrayResource(attachment),
                "application/pdf");
            sender.send(mime);
          }
        }
        db.update("delete from mail where id=?", item.get("id"));
      } catch (Exception ex) {
        db.update(
            "update mail set attempts=attempts+1, due=now()+interval '1 minute'*(attempts+1) where"
                + " id=?",
            item.get("id"));
        System.err.println("Delivery deferred for message " + item.get("id"));
      }
    }
  }
}
