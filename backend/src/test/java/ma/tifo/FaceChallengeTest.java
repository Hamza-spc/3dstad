package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class FaceChallengeTest {
  final FaceChallenge challenge = new FaceChallenge();
  long time = 500;

  FaceVision.Sample sample(double yaw, double roll) {
    return new FaceVision.Sample(null, yaw, roll, .95, new float[] {1, 0});
  }

  FaceChallenge.Progress send(FaceVision.Sample sample) {
    time += 250;
    return challenge.accept(sample, Long.toString(time), time);
  }

  @Test
  void returningHolderNeedsOnlyOneStraightPose() {
    var check = new FaceChallenge(true);
    assertEquals(FaceChallenge.Pose.CENTER, check.progress(null).action());
    assertEquals(1, check.progress(null).total());
    assertFalse(check.accept(sample(.25, 0), "turn", 250).complete());
    assertFalse(check.accept(sample(0, 18), "tilt", 500).complete());
    assertEquals("HOLD", check.accept(sample(0, 0), "center", 750).hint());
    assertEquals("FROZEN", check.accept(sample(0, 0), "center", 1000).hint());
    assertThrows(ResponseStatusException.class, check::verifiedFeatures);
    assertFalse(check.accept(sample(0, 0), "frontA", 1250).complete());
    var finished = check.accept(sample(.03, 1), "frontB", 1500);
    assertTrue(finished.complete());
    assertNull(finished.action());
    assertEquals(1, finished.step());
    assertArrayEquals(new float[] {1, 0}, check.verifiedFeatures());
    assertThrows(ResponseStatusException.class, () -> check.accept(sample(0, 0), "frontC", 1750));
  }

  @Test
  void allStepsRequireTwoFramesAndFinishOnlyOnce() {
    var state = challenge.progress(null);
    var poses = EnumSet.noneOf(FaceChallenge.Pose.class);
    while (!state.complete()) {
      assertThrows(ResponseStatusException.class, challenge::verifiedFeatures);
      poses.add(state.action());
      var sample =
          switch (state.action()) {
            case CENTER -> sample(0, 0);
            case LEFT -> sample(.24, 0);
            case RIGHT -> sample(-.24, 0);
            case TILT_LEFT -> sample(0, 18);
            case TILT_RIGHT -> sample(0, -18);
          };
      var first = send(sample);
      assertEquals("HOLD", first.hint());
      assertEquals(state.step(), first.step());
      state = send(sample);
      assertEquals(first.step() + 1, state.step());
    }
    assertEquals(7, state.step());
    assertTrue(
        poses.containsAll(
            EnumSet.of(
                FaceChallenge.Pose.CENTER, FaceChallenge.Pose.LEFT, FaceChallenge.Pose.RIGHT)));
    assertEquals(4, poses.size());
    float[] anchor = challenge.verifiedFeatures();
    assertArrayEquals(new float[] {1, 0}, anchor);
    assertThrows(ResponseStatusException.class, () -> send(sample(0, 0)));
    challenge.clear();
    assertArrayEquals(new float[2], anchor);
    assertThrows(ResponseStatusException.class, challenge::verifiedFeatures);
  }

  @Test
  void aStationaryPoseCannotAdvanceEvenWithUniqueJpegs() {
    for (int n = 0; n < 30; n++) send(sample(0, 0));
    assertEquals(1, challenge.progress(null).step());
    assertThrows(ResponseStatusException.class, challenge::verifiedFeatures);
  }

  @Test
  void duplicateAndTooFastFramesDoNotCount() {
    var front = sample(0, 0);
    assertEquals("HOLD", challenge.accept(front, "fixed", 1000).hint());
    assertEquals(0, challenge.accept(front, "other", 1020).step());
    for (int n = 1; n <= 4; n++)
      assertEquals("FROZEN", challenge.accept(front, "fixed", 1000 + 250 * n).hint());
    assertEquals(
        403,
        assertThrows(ResponseStatusException.class, () -> challenge.accept(front, "fixed", 3000))
            .getStatusCode()
            .value());
    assertThrows(ResponseStatusException.class, challenge::verifiedFeatures);
  }

  @Test
  void wrongFaceAndMultipleFacesNeverCompleteAnAction() {
    send(sample(0, 0));
    assertEquals("MULTIPLE", send(new FaceVision.Sample("MULTIPLE")).hint());
    assertEquals(0, send(sample(0, 0)).step());
    var other = new FaceVision.Sample(null, 0, 0, .95, new float[] {0, 1});
    send(other);
    send(other);
    assertEquals(
        403,
        assertThrows(ResponseStatusException.class, () -> send(other)).getStatusCode().value());
    assertThrows(ResponseStatusException.class, challenge::verifiedFeatures);
  }

  @Test
  void spoofRejectionAndBadVectorsFailClosed() {
    var low = new FaceVision.Sample(null, 0, 0, .1, new float[] {1, 0});
    for (int i = 0; i < 7; i++) assertEquals("LIGHT", send(low).hint());
    assertEquals(
        403, assertThrows(ResponseStatusException.class, () -> send(low)).getStatusCode().value());
    assertEquals(0, challenge.progress(null).step());
    assertFalse(FaceChallenge.similarity(new float[2], new float[] {1, 0}) >= .5);
  }
}
