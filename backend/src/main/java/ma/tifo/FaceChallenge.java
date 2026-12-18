package ma.tifo;

import static ma.tifo.Security.check;

import java.security.SecureRandom;
import java.util.*;

/** One challenge, one session, one seat. Future instructions stay server side. */
final class FaceChallenge {
  enum Pose {
    CENTER,
    LEFT,
    RIGHT,
    TILT_LEFT,
    TILT_RIGHT
  }

  record Progress(Pose action, int step, int total, String hint, boolean complete, int next) {}

  private static final SecureRandom random = new SecureRandom();
  private final List<Pose> steps = new ArrayList<>();
  private final Set<String> images = new HashSet<>();
  private int step, held, repeated, mismatch, suspicious, attempts;
  private long lastFrame;
  private float[] anchor;
  private double initialYaw, initialRoll;

  FaceChallenge() {
    this(false);
  }

  FaceChallenge(boolean straightOnly) {
    // A returning holder gives one frontal pose. Keep the distinct live-frame,
    // anti-spoof and same-person checks for that pose.
    steps.add(Pose.CENTER);
    if (straightOnly) return;
    var actions =
        Arrays.asList(
            Pose.LEFT, Pose.RIGHT, random.nextBoolean() ? Pose.TILT_LEFT : Pose.TILT_RIGHT);
    Collections.shuffle(actions, random);
    for (var pose : actions) {
      steps.add(pose);
      steps.add(Pose.CENTER);
    }
  }

  Progress progress(String hint) {
    boolean done = step == steps.size();
    return new Progress(done ? null : steps.get(step), step, steps.size(), hint, done, attempts);
  }

  static double similarity(float[] a, float[] b) {
    double product = 0, aa = 0, bb = 0;
    for (int i = 0; i < a.length; i++) {
      product += a[i] * b[i];
      aa += a[i] * a[i];
      bb += b[i] * b[i];
    }
    return product / Math.sqrt(aa * bb);
  }

  private boolean matches(FaceVision.Sample scan) {
    double yaw = scan.yaw() - initialYaw, roll = scan.roll() - initialRoll;
    return switch (steps.get(step)) {
      // A user-facing preview is mirrored. JPEG samples keep sensor coordinates.
      case CENTER -> Math.abs(scan.yaw()) <= .125 && Math.abs(scan.roll()) <= 9;
      case LEFT -> scan.yaw() >= .16 && yaw >= .14 && Math.abs(roll) < 19;
      case RIGHT -> scan.yaw() <= -.16 && yaw <= -.14 && Math.abs(roll) < 19;
      case TILT_LEFT -> scan.roll() >= 13 && roll >= 12 && Math.abs(yaw) < .20;
      case TILT_RIGHT -> scan.roll() <= -13 && roll <= -12 && Math.abs(yaw) < .20;
    };
  }

  Progress accept(FaceVision.Sample scan, String hash, long now) {
    check(step < steps.size() && attempts++ < 200, 409, "Scan expired. Please start again.");
    if (lastFrame != 0 && now - lastFrame < 140) return progress(null);
    lastFrame = now;
    if (scan.hint() != null) {
      held = 0;
      return progress(scan.hint());
    }
    if (!images.add(hash)) {
      held = 0;
      check(++repeated < 5, 403, "The camera image is frozen. Try a live camera.");
      return progress("FROZEN");
    }
    repeated = 0;
    if (!(scan.live() >= .55)) {
      held = 0;
      check(++suspicious < 8, 403, "Liveness check failed. Use a live camera in even light.");
      return progress("LIGHT");
    }
    suspicious = 0;
    if (anchor != null && !(similarity(anchor, scan.features()) >= .43)) {
      held = 0;
      check(++mismatch < 3, 403, "Face mismatch. The same person must complete the scan.");
      return progress("ALIGN");
    }
    mismatch = 0;
    if (!matches(scan)) {
      held = 0;
      return progress(null);
    }
    if (anchor == null) {
      anchor = scan.features().clone();
      initialYaw = scan.yaw();
      initialRoll = scan.roll();
    }
    if (++held < 2) return progress("HOLD");
    held = 0;
    step++;
    return progress(null);
  }

  float[] verifiedFeatures() {
    check(step == steps.size() && anchor != null, 409, "Finish the face scan first.");
    return anchor;
  }

  void clear() {
    if (anchor != null) Arrays.fill(anchor, 0);
    anchor = null;
    images.clear();
  }
}
