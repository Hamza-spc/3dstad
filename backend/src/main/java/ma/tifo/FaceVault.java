package ma.tifo;

import static ma.tifo.Security.check;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.*;
import java.util.*;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Only a 128-float embedding survives enrollment. The key stays outside PostgreSQL. */
@Component
class FaceVault {
  private final JdbcTemplate db;
  private final Path keyPath;
  private final SecureRandom random = new SecureRandom();
  private final SecretKeySpec managedKey;
  private final boolean managed;

  FaceVault(JdbcTemplate db, String path) {
    this(db, path, "", false);
  }

  // Never fall back to a disposable container file on the public service.
  @Autowired
  FaceVault(
      JdbcTemplate db,
      @Value("${tifo.face.key-file:.data/ticket-face.key}") String path,
      @Value("${TIFO_FACE_KEY:}") String encoded,
      @Value("${tifo.face.require-managed-key:false}") boolean required) {
    this.db = db;
    keyPath = Path.of(path).toAbsolutePath();
    managed = required || !encoded.isBlank();
    managedKey = managed ? decodeKey(encoded) : null;
  }

  private static SecretKeySpec decodeKey(String encoded) {
    byte[] raw;
    try {
      raw = Base64.getDecoder().decode(encoded.strip());
    } catch (IllegalArgumentException invalid) {
      raw = new byte[0];
    }
    try {
      return raw.length == 32 ? new SecretKeySpec(raw, "AES") : null;
    } finally {
      Arrays.fill(raw, (byte) 0);
    }
  }

  boolean managed() {
    return managed;
  }

  private ResponseStatusException unavailable(Exception e) {
    return new ResponseStatusException(
        HttpStatus.SERVICE_UNAVAILABLE,
        managed ? "Face reference unavailable. Check TIFO_FACE_KEY."
            : "Face reference unavailable. Check the local server key.",
        e);
  }

  private synchronized SecretKeySpec key(boolean create) throws IOException {
    if (managed) {
      if (managedKey == null) throw new IOException("Missing or invalid managed face key");
      return managedKey;
    }
    if (create && !Files.exists(keyPath, LinkOption.NOFOLLOW_LINKS)) {
      Files.createDirectories(keyPath.getParent());
      var permissions =
          PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------"));
      byte[] generated = new byte[32];
      random.nextBytes(generated);
      try {
        Files.createFile(keyPath, permissions);
        Files.write(keyPath, generated, StandardOpenOption.WRITE, LinkOption.NOFOLLOW_LINKS);
      } finally {
        Arrays.fill(generated, (byte) 0);
      }
    }
    if (!Files.isRegularFile(keyPath, LinkOption.NOFOLLOW_LINKS) || Files.size(keyPath) != 32)
      throw new IOException("Missing or invalid face key");
    byte[] bytes = Files.readAllBytes(keyPath);
    try {
      return new SecretKeySpec(bytes, "AES");
    } finally {
      Arrays.fill(bytes, (byte) 0);
    }
  }

  // Fail before camera capture if the key cannot be accessed. Never overwrite a missing
  // key for a database which already contains active face references.
  void prepare() {
    try {
      key(
          !managed && !db.queryForObject(
              "select exists(select from ticket_faces where expires>now())", Boolean.class));
    } catch (IOException | UnsupportedOperationException e) {
      throw unavailable(e);
    }
  }

  private byte[] crypt(UUID owner, UUID id, byte[] input, boolean encrypt) {
    try {
      byte[] iv = new byte[12];
      if (encrypt) random.nextBytes(iv);
      else System.arraycopy(input, 0, iv, 0, 12);
      var cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(
          encrypt ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE,
          key(false),
          new GCMParameterSpec(128, iv));
      cipher.updateAAD(("ticket-face/v1/" + owner + "/" + id).getBytes(StandardCharsets.US_ASCII));
      if (!encrypt) return cipher.doFinal(input, 12, input.length - 12);
      byte[] body = cipher.doFinal(input);
      return ByteBuffer.allocate(12 + body.length).put(iv).put(body).array();
    } catch (AEADBadTagException e) {
      if (!managed) throw unavailable(e);
      // An old pod's private file cannot be recovered. Never replace a reference
      // implicitly, even if the current holder is already signed in.
      throw new ResponseStatusException(
          HttpStatus.CONFLICT,
          "Your saved face reference can't be opened. In Profile, choose Delete face reference,"
              + " then scan again. Verified seats stay locked.");
    } catch (GeneralSecurityException | IOException e) {
      throw unavailable(e);
    }
  }

  // Called within the same transaction as the final per-ticket write.
  void compareOrEnroll(UUID owner, UUID expected, float[] live) {
    lock(owner);
    UUID current = reference(owner);
    check(Objects.equals(current, expected), 409, "Face reference changed. Start again.");
    if (current == null) {
      var id = UUID.randomUUID();
      var data = ByteBuffer.allocate(FaceVision.DIM * 4);
      data.asFloatBuffer().put(live);
      try {
        db.update("delete from ticket_faces where owner=?", owner);
        db.update(
            "insert into ticket_faces(owner,reference_id,encrypted) values(?,?,?)",
            owner,
            id,
            crypt(owner, id, data.array(), true));
      } finally {
        Arrays.fill(data.array(), (byte) 0);
      }
      return;
    }
    byte[] encrypted =
        db.queryForObject(
            "select encrypted from ticket_faces where owner=? and reference_id=?",
            byte[].class,
            owner,
            current);
    byte[] plain = crypt(owner, current, encrypted, false);
    float[] stored = new float[FaceVision.DIM];
    try {
      ByteBuffer.wrap(plain).asFloatBuffer().get(stored);
      check(
          FaceChallenge.similarity(stored, live) >= .50,
          403,
          "This face does not match the reference on your account.");
    } finally {
      Arrays.fill(stored, 0);
      Arrays.fill(plain, (byte) 0);
    }
  }

  UUID reference(UUID owner) {
    return db
        .queryForList(
            "select reference_id from ticket_faces where owner=? and expires>now()",
            UUID.class,
            owner)
        .stream()
        .findFirst()
        .orElse(null);
  }

  void lock(UUID owner) {
    db.queryForObject(
        "select id from users where id=? and enabled and verified for update", UUID.class, owner);
  }

  @Scheduled(fixedDelay = 3600000)
  void purge() {
    db.update("delete from ticket_faces where expires<=now()");
  }
}
