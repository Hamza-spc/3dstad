package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.io.IOException;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class FaceVaultTest {
  @TempDir Path dir;
  private final JdbcTemplate db = mock(JdbcTemplate.class);

  @Test
  void persistsAnAuthenticatedEncryptedReferenceAndRejectsTampering() throws IOException {
    var owner = UUID.randomUUID();
    Path key = dir.resolve("face.key");
    FaceVault vault = new FaceVault(db, key.toString());
    when(db.queryForObject(anyString(), eq(Boolean.class))).thenReturn(false);
    vault.prepare();
    assertEquals(32, Files.size(key));
    assertEquals("rw-------", PosixFilePermissions.toString(Files.getPosixFilePermissions(key)));
    float[] template = new float[FaceVision.DIM];
    template[0] = 1;
    vault.compareOrEnroll(owner, null, template);
    var id = ArgumentCaptor.forClass(UUID.class);
    var bytes = ArgumentCaptor.forClass(byte[].class);
    verify(db)
        .update(startsWith("insert into ticket_faces"), eq(owner), id.capture(), bytes.capture());
    assertEquals(12 + 16 + 4 * template.length, bytes.getValue().length);
    UUID ref = id.getValue();
    when(db.queryForList(anyString(), eq(UUID.class), eq(owner))).thenReturn(List.of(ref));
    when(db.queryForObject(anyString(), eq(byte[].class), eq(owner), eq(ref)))
        .thenReturn(bytes.getValue());
    var reopened = new FaceVault(db, key.toString());
    reopened.compareOrEnroll(owner, ref, template);
    float[] different = new float[FaceVision.DIM];
    different[1] = 1;
    assertEquals(
        403,
        assertThrows(
                ResponseStatusException.class,
                () -> reopened.compareOrEnroll(owner, ref, different))
            .getStatusCode()
            .value());
    assertEquals(
        409,
        assertThrows(
                ResponseStatusException.class,
                () -> reopened.compareOrEnroll(owner, null, template))
            .getStatusCode()
            .value());
    bytes.getValue()[33] ^= 1;
    assertEquals(
        503,
        assertThrows(
                ResponseStatusException.class, () -> reopened.compareOrEnroll(owner, ref, template))
            .getStatusCode()
            .value());
  }

  @Test
  void missingKeyNeverSilentlyReplacesAnEnrollment() {
    when(db.queryForObject(anyString(), eq(Boolean.class))).thenReturn(true);
    Path key = dir.resolve("missing.key");
    var vault = new FaceVault(db, key.toString());
    assertEquals(
        503, assertThrows(ResponseStatusException.class, vault::prepare).getStatusCode().value());
    assertFalse(Files.exists(key));
  }
}
