package ma.tifo;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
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
    SpringApplication.run(Tifo.class, args);
  }
}

@Controller
class Pages {
  private static final String ADMIN_PAGE =
      "/admin/{section:overview|matches|stadiums|seats|users|audit|bookings|payments|support|scanner}";

  @GetMapping({"/groups", "/groups/", "/admin", "/admin/", ADMIN_PAGE, ADMIN_PAGE + "/"})
  String frontend() {
    return "forward:/index.html";
  }
}

@Component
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
    if (db.queryForObject("select count(*) from seats", Integer.class) == 0) {
      var rows = new ArrayList<Object[]>();
      try (var input = new ClassPathResource("seats.json").getInputStream()) {
        new ObjectMapper()
            .readTree(input)
            .fields()
            .forEachRemaining(
                e -> {
                  int b = Integer.parseInt(e.getKey());
                  int tier =
                      b < 300
                          ? (b < 110 ? 2 : b < 200 ? 0 : 1)
                          : b < 800 ? (b % 100) / 20 : ((b - 800) % 30) / 10;
                  boolean side = b < 300 || b < 800 && (b / 100 - 3) % 2 == 0;
                  int premium = (side ? new int[] {115, 215, 75} : new int[] {55, 165, 0})[tier];
                  for (var q : e.getValue())
                    rows.add(
                        new Object[] {
                          b,
                          q.get(0).asInt() * 1000 + q.get(1).asInt(),
                          q.get(6).asInt() == 1,
                          premium
                        });
                });
      }
      if (rows.size() != 30000) throw new IllegalStateException("Incomplete layout");
      db.batchUpdate("insert into seats values(?,?,?,?)", rows);
    }
    String email = System.getenv("ADMIN_EMAIL"), pass = System.getenv("ADMIN_PASSWORD");
    if (email != null
        && pass != null
        && !db.queryForObject(
            "select exists(select from users where role='ADMIN')", Boolean.class)) {
      Accounts.passwordRules(pass);
      db.update(
          "insert into users(email,name,password,role,verified) values(?,'WC 2030 MOROCCO"
              + " Admin',?,'ADMIN',true)",
          email.trim().toLowerCase(Locale.ROOT),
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
        var message = new SimpleMailMessage();
        message.setTo((String) item.get("recipient"));
        message.setSubject((String) item.get("subject"));
        message.setText((String) item.get("body"));
        if ((boolean) item.get("local_only")
            || (host.isBlank() && origin.startsWith("http://127.0.0.1:"))) {
          Path path =
              Files.createDirectories(Path.of(".data/mail")).resolve(item.get("id") + ".txt");
          if ((boolean) item.get("local_only")) {
            var mime = sender.createMimeMessage();
            var receipt = new MimeMessageHelper(mime, "UTF-8");
            receipt.setFrom("receipts@wc2030.example");
            receipt.setTo((String) item.get("recipient"));
            receipt.setSubject(message.getSubject());
            receipt.setText(message.getText());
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
          message.setFrom(from);
          sender.send(message);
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
