package ma.tifo;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics2D;
import java.awt.RadialGradientPaint;
import java.awt.RenderingHints;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Builds the landscape, branded PDF pass for the confirmed check-in method. */
@Component
class TicketPdf {
  private static final int WIDTH = 2000;
  private static final int HEIGHT = 560;
  private static final Color WHITE = new Color(248, 249, 252);
  private static final Color MUTED = new Color(225, 228, 236);
  private static final Map<String, String> FLAG_FILES = Map.of(
      "Morocco", "ma", "Brazil", "br", "Spain", "es", "France", "fr",
      "Japan", "jp", "Argentina", "ar");

  private final JdbcTemplate db;

  TicketPdf(JdbcTemplate db) {
    this.db = db;
  }

  void queue(UUID owner, UUID booking, int seat) {
    Map<String, Object> ticket =
        db.queryForMap(
            """
            select u.email,b.id booking,b.block,b.price,t.seat,t.pass,
                   f.home,f.away,f.kickoff,f.venue venue_id,v.name place,v.city,
                   (select count(*) from tickets x where x.booking=b.id and x.active) seat_count
            from tickets t join bookings b on b.id=t.booking
            join users u on u.id=?
            join current_fixtures f on f.id=t.fixture
            join venues v on v.id=f.venue
            where b.id=? and t.seat=? and t.active
              and coalesce(t.holder,b.owner)=u.id and b.status='CONFIRMED'
              and (t.qr_selected_at is not null or
                   (t.verified_holder=u.id and t.face_verified_at is not null))
            """,
            owner,
            booking,
            seat);
    byte[] pdf = render(ticket);
    String filename =
        "WC2030-ticket-" + booking.toString().substring(0, 8) + "-" + seat + ".pdf";
    db.update(
        "insert into mail(recipient,subject,body,attachment,attachment_name) values(?,?,?,?,?)",
        ticket.get("email"),
        "Your WC 2030 Morocco ticket",
        "Your ticket is attached as a PDF. Keep it available on your phone for match day.",
        pdf,
        filename);
  }

  private byte[] render(Map<String, Object> t) {
    try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
      BufferedImage design = drawTicket(t);
      PDPage page = new PDPage(new PDRectangle(1000, 280));
      doc.addPage(page);
      try (PDPageContentStream content = new PDPageContentStream(doc, page)) {
        content.drawImage(LosslessFactory.createFromImage(doc, design), 0, 0, 1000, 280);
      }
      doc.save(out);
      return out.toByteArray();
    } catch (Exception e) {
      throw new IllegalStateException("Could not create ticket PDF", e);
    }
  }

  private BufferedImage drawTicket(Map<String, Object> t) throws Exception {
    BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
    Graphics2D g = image.createGraphics();
    g.scale(2, 2);
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);

    // Recreate the live ticket's translucent charcoal card and its red/gold glows.
    g.setColor(new Color(67, 68, 75));
    g.fillRect(0, 0, 1000, 280);
    g.setPaint(new RadialGradientPaint(0, 0, 455, new float[] {0, .58f, 1},
        new Color[] {new Color(176, 54, 68, 150), new Color(176, 54, 68, 65),
            new Color(176, 54, 68, 0)}));
    g.fill(new RoundRectangle2D.Float(2, 2, 996, 276, 28, 28));
    g.setPaint(new RadialGradientPaint(1000, 280, 370, new float[] {0, .62f, 1},
        new Color[] {new Color(218, 173, 68, 135), new Color(218, 173, 68, 55),
            new Color(218, 173, 68, 0)}));
    g.fill(new RoundRectangle2D.Float(2, 2, 996, 276, 28, 28));
    g.setColor(new Color(255, 255, 255, 24));
    g.fill(new RoundRectangle2D.Float(2, 2, 996, 276, 28, 28));
    g.setColor(new Color(245, 246, 251, 165));
    g.setStroke(new BasicStroke(1.1f));
    g.draw(new RoundRectangle2D.Float(2, 2, 996, 276, 28, 28));

    // Ticket stub and perforation.
    g.setColor(new Color(244, 246, 251, 105));
    g.setStroke(new BasicStroke(1.5f, BasicStroke.CAP_BUTT, BasicStroke.JOIN_ROUND,
        10, new float[] {3, 3}, 0));
    g.drawLine(760, 1, 760, 279);

    drawLogo(g);
    font(g, Font.BOLD, 20, WHITE);
    g.drawString("WC 2030", 81, 43);
    font(g, Font.BOLD, 12, new Color(249, 239, 222));
    g.drawString("M O R O C C O", 82, 59);
    font(g, Font.PLAIN, 15, WHITE);
    g.drawString("DEMO TICKET", 193, 51);
    font(g, Font.BOLD, 14, WHITE);
    g.drawString("№  " + bookingCode(t.get("booking")), 625, 51);

    drawMatch(g, text(t, "home"), text(t, "away"));
    font(g, Font.PLAIN, 14, WHITE);
    g.drawString(eventLine(t), 35, 160);

    drawDetail(g, "Gate", gate(((Number) t.get("block")).intValue()), 35);
    drawDetail(g, "Section", String.valueOf(t.get("block")), 212);
    int seat = ((Number) t.get("seat")).intValue();
    drawDetail(g, "Seats", "Row " + seat / 1000 + " · Seat " + seat % 1000, 393);
    drawDetail(g, "Face value", price(t), 651);

    drawQr(g, String.valueOf(t.get("pass")));
    font(g, Font.BOLD, 13, WHITE);
    centered(g, "Admit 1", 880, 232);
    font(g, Font.PLAIN, 8, new Color(240, 242, 248, 230));
    centered(g, String.valueOf(t.get("pass")), 880, 249);
    font(g, Font.PLAIN, 8, new Color(236, 238, 244, 205));
    g.drawString("Demo reservation only · No payment taken · Not valid for entry", 35, 266);
    g.dispose();
    return image;
  }

  private void drawLogo(Graphics2D g) {
    try (var stream = getClass().getResourceAsStream("/ticket-assets/morocco.png")) {
      if (stream != null) {
        BufferedImage logo = ImageIO.read(stream);
        g.drawImage(logo, 33, 14, 39, 39, null);
      }
    } catch (Exception ignored) {
      // The text wordmark remains clear if the optional logo asset is unavailable.
    }
  }

  private void drawMatch(Graphics2D g, String home, String away) throws Exception {
    int y = 126;
    drawFlag(g, home, 35, y - 27, 45, 30);
    Font matchFont = new Font(Font.SANS_SERIF, Font.BOLD, 31);
    g.setFont(matchFont);
    g.setColor(WHITE);
    g.drawString(home, 96, y);
    FontMetrics metrics = g.getFontMetrics();
    int x = 96 + metrics.stringWidth(home) + 13;
    g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 23));
    g.setColor(new Color(228, 229, 235, 225));
    g.drawString("vs", x, y - 1);
    x += g.getFontMetrics().stringWidth("vs") + 13;
    g.setFont(matchFont);
    g.setColor(WHITE);
    g.drawString(away, x, y);
    x += g.getFontMetrics().stringWidth(away) + 15;
    drawFlag(g, away, x, y - 27, 45, 30);
  }

  private void drawFlag(Graphics2D g, String team, int x, int y, int w, int h) throws Exception {
    String file = FLAG_FILES.get(team);
    if (file != null) {
      try (var stream = getClass().getResourceAsStream("/ticket-assets/flags/" + file + ".png")) {
        if (stream != null) {
          BufferedImage flag = ImageIO.read(stream);
          g.drawImage(flag, x, y, w, h, null);
          g.setStroke(new BasicStroke(1));
          g.setColor(new Color(255, 255, 255, 120));
          g.drawRoundRect(x, y, w, h, 5, 5);
          return;
        }
      }
    }
    if ("Portugal".equals(team)) {
      drawPortugal(g, x, y, w, h);
      return;
    }
    drawTeamBadge(g, team, x, y, w, h);
  }

  private void drawPortugal(Graphics2D g, int x, int y, int w, int h) {
    g.setStroke(new BasicStroke(1));
    g.setColor(new Color(0, 108, 70));
    g.fillRoundRect(x, y, w * 2 / 5, h, 5, 5);
    g.setColor(new Color(218, 40, 56));
    g.fillRoundRect(x + w * 2 / 5, y, w * 3 / 5, h, 5, 5);
    g.setColor(new Color(255, 210, 71));
    g.fillOval(x + w * 2 / 5 - 6, y + h / 2 - 7, 14, 14);
    g.setColor(new Color(196, 35, 50));
    g.fillOval(x + w * 2 / 5 - 2, y + h / 2 - 5, 7, 10);
    g.setColor(new Color(255, 255, 255, 130));
    g.drawRoundRect(x, y, w, h, 5, 5);
  }

  private void drawTeamBadge(Graphics2D g, String team, int x, int y, int w, int h) {
    int hash = team.hashCode();
    Color base = Color.getHSBColor((hash & 0xffff) / 65535f, .66f, .78f);
    g.setColor(base);
    g.fillRoundRect(x, y, w, h, 5, 5);
    g.setColor(new Color(255, 255, 255, 210));
    g.setStroke(new BasicStroke(1));
    g.drawRoundRect(x, y, w, h, 5, 5);
    font(g, Font.BOLD, 9, Color.WHITE);
    centered(g, team.length() <= 3 ? team.toUpperCase() : team.substring(0, 3).toUpperCase(),
        x + w / 2, y + h / 2 + 3);
  }

  private void drawDetail(Graphics2D g, String label, String value, int x) {
    font(g, Font.PLAIN, 12, MUTED);
    g.drawString(label, x, 199);
    font(g, Font.BOLD, 19, WHITE);
    g.drawString(value, x, 226);
  }

  private void drawQr(Graphics2D g, String pass) throws Exception {
    // The web scanner strips this prefix before submitting the pass UUID.
    BufferedImage qr = MatrixToImageWriter.toBufferedImage(
        new MultiFormatWriter().encode("WC2030:" + pass, BarcodeFormat.QR_CODE, 340, 340));
    g.setColor(Color.WHITE);
    g.fillRoundRect(808, 44, 144, 144, 8, 8);
    g.drawImage(qr, 819, 55, 122, 122, null);
  }

  private String eventLine(Map<String, Object> t) {
    Object kickoff = t.get("kickoff");
    String date = kickoff instanceof OffsetDateTime time
        ? time.format(DateTimeFormatter.ofPattern("EEE, MMM d, yyyy · HH:mm"))
        : String.valueOf(kickoff);
    return date + " · " + text(t, "place") + ", " + text(t, "city");
  }

  private String price(Map<String, Object> t) {
    BigDecimal total = new BigDecimal(String.valueOf(t.get("price")));
    int count = Math.max(1, ((Number) t.get("seat_count")).intValue());
    return "€" + total.divide(BigDecimal.valueOf(count), 0, java.math.RoundingMode.HALF_UP);
  }

  private static String gate(int block) {
    int design = block / 1000;
    String prefix = switch (design) {
      case 5 -> "H";
      case 6 -> "R";
      case 7 -> "M";
      case 8 -> "T";
      case 9 -> "A";
      case 10 -> "F";
      default -> "";
    };
    return prefix + ((block / 100) % 10 + 1) + "-" + String.format("%02d", block % 100);
  }

  private static String bookingCode(Object booking) {
    return String.valueOf(booking).replace("-", "").substring(0, 8).toUpperCase();
  }

  private static String text(Map<String, Object> t, String key) {
    return String.valueOf(t.get(key));
  }

  private static void font(Graphics2D g, int style, int size, Color color) {
    g.setFont(new Font(Font.SANS_SERIF, style, size));
    g.setColor(color);
  }

  private static void centered(Graphics2D g, String text, int center, int baseline) {
    FontMetrics metrics = g.getFontMetrics();
    g.drawString(text, center - metrics.stringWidth(text) / 2, baseline);
  }
}
