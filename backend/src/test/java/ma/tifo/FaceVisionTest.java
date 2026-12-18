package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class FaceVisionTest {
  static final FaceVision vision = new FaceVision();

  // Render the licensed synthetic fixtures as square JPEG camera frames. No system
  // camera is needed for this test and the fixture files never enter the app jar.
  private FaceVision.Sample sample(String file, int tilt) throws IOException {
    var source = ImageIO.read(getClass().getResource("/faces/" + file + ".jpg"));
    int side = FaceVision.SIDE;
    var frame = new BufferedImage(side, side, BufferedImage.TYPE_3BYTE_BGR);
    var graphics = frame.createGraphics();
    try {
      graphics.setRenderingHint(
          RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
      graphics.rotate(Math.toRadians(tilt), side / 2.0, side / 2.0);
      graphics.drawImage(source, 0, 0, side, side, null);
    } finally {
      graphics.dispose();
    }
    var jpeg = new ByteArrayOutputStream();
    ImageIO.write(frame, "jpeg", jpeg);
    FaceVision.Sample sample = vision.analyze(jpeg.toByteArray());
    assertNull(sample.hint(), file + " at " + tilt);
    assertEquals(FaceVision.DIM, sample.features().length);
    return sample;
  }

  @Test
  void tiltedAndTurnedPosesRetainOneIdentity() throws IOException {
    float[] previous = null;
    for (String subject : new String[] {"id0002", "id0015"}) {
      var front = sample(subject + "-base", 0);
      assertTrue(Math.abs(front.yaw()) <= .125 && Math.abs(front.roll()) <= 9);
      if (previous != null) assertTrue(FaceChallenge.similarity(previous, front.features()) < .5);
      previous = front.features();
      for (int sign : new int[] {-1, 1}) {
        var turn = sample(subject + (sign == 1 ? "-v01" : "-v00"), 0);
        assertTrue(sign * turn.yaw() >= .16, "Turn " + turn.yaw());
        var tilt = sample(subject + "-base", sign * 20);
        assertTrue(sign * tilt.roll() >= 13, "Tilt " + tilt.roll());
        for (var pose : new FaceVision.Sample[] {turn, tilt}) {
          assertTrue(FaceChallenge.similarity(front.features(), pose.features()) >= .43);
          assertTrue(pose.live() >= 0 && pose.live() <= 1);
        }
      }
    }
  }

  @Test
  void rejectsWrongFormatOversizeOrWrongDimensions() throws IOException {
    assertEquals(
        400,
        assertThrows(ResponseStatusException.class, () -> vision.analyze(new byte[75]))
            .getStatusCode()
            .value());
    assertEquals(
        413,
        assertThrows(
                ResponseStatusException.class,
                () -> vision.analyze(new byte[FaceVision.MAX_BYTES + 1]))
            .getStatusCode()
            .value());
    try (var source = getClass().getResourceAsStream("/faces/id0015-base.jpg")) {
      byte[] fullSize = source.readAllBytes();
      assertEquals(
          400,
          assertThrows(ResponseStatusException.class, () -> vision.analyze(fullSize))
              .getStatusCode()
              .value());
    }
  }
}
