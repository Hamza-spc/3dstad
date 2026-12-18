package ma.tifo;

import static ma.tifo.Security.check;

import java.awt.image.BufferedImage;
import java.awt.image.DataBufferByte;
import java.io.*;
import java.nio.file.*;
import java.util.Arrays;
import java.util.function.Function;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.opencv.core.*;
import org.opencv.dnn.Dnn;
import org.opencv.dnn.Net;
import org.opencv.imgproc.Imgproc;
import org.opencv.objdetect.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Local CPU inference. No camera images are written to files, logs or database rows. */
@Component
class FaceVision {
  static final int SIDE = 384, MAX_BYTES = 100_000, DIM = 128;
  private static final Size INPUT = new Size(SIDE, SIDE);
  private static final String BAD = "Invalid camera image.";
  private FaceDetectorYN detector;
  private FaceRecognizerSF recognizer;
  private Net spoof;

  record Sample(String hint, double yaw, double roll, double live, float[] features) {
    Sample(String hint) {
      this(hint, 0, 0, 0, null);
    }

    void clear() {
      if (features != null) Arrays.fill(features, 0);
    }
  }

  // OpenCV's Java recognizer needs a filename, even inside an executable Spring jar.
  private static <T> T load(String name, Function<String, T> factory) throws IOException {
    Path path = Files.createTempFile("tifo-model-", ".onnx");
    try (var in = new ClassPathResource("face/" + name + ".onnx").getInputStream()) {
      Files.copy(in, path, StandardCopyOption.REPLACE_EXISTING);
      return factory.apply(path.toString());
    } finally {
      Files.deleteIfExists(path);
    }
  }

  synchronized void prepare() {
    if (spoof != null) return;
    try {
      nu.pattern.OpenCV.loadLocally();
      Core.setNumThreads(2);
      detector =
          load(
              "face_detection_yunet_2023mar",
              path -> FaceDetectorYN.create(path, "", INPUT, .72f, .3f, 50));
      recognizer =
          load("face_recognition_sface_2021dec_int8", path -> FaceRecognizerSF.create(path, ""));
      spoof = load("anti-spoof-mn3", Dnn::readNetFromONNX);
    } catch (IOException | RuntimeException | LinkageError e) {
      throw unavailable(e);
    }
  }

  private ResponseStatusException unavailable(Throwable cause) {
    return new ResponseStatusException(
        HttpStatus.SERVICE_UNAVAILABLE, "Face scanning is unavailable. Please try again.", cause);
  }

  // Bound the compressed stream and inspect the dimensions before allocating pixels.
  // Use an in-memory JPEG reader so uploaded bytes never go to a native image decoder.
  private Mat decode(byte[] bytes) {
    check(bytes.length <= MAX_BYTES, 413, BAD);
    var reader = ImageIO.getImageReadersByFormatName("JPEG").next();
    try (var source = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
      reader.setInput(source, true, true);
      check(reader.getWidth(0) == SIDE && reader.getHeight(0) == SIDE, 400, BAD);
      BufferedImage image = reader.read(0);
      check(image.getType() == BufferedImage.TYPE_3BYTE_BGR, 400, BAD);
      byte[] pixels = ((DataBufferByte) image.getRaster().getDataBuffer()).getData();
      Mat frame = new Mat(SIDE, SIDE, CvType.CV_8UC3);
      frame.put(0, 0, pixels);
      Arrays.fill(pixels, (byte) 0);
      return frame;
    } catch (IOException | IllegalArgumentException ex) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, BAD);
    } finally {
      reader.dispose();
    }
  }

  // OpenCV networks reuse their output buffers. Only inference is serialized.
  synchronized Sample analyze(byte[] jpeg) {
    prepare();
    Mat frame = decode(jpeg), faces = new Mat(), aligned = new Mat(), vector = new Mat();
    try {
      detector.detect(frame, faces);
      if (faces.rows() == 0) return new Sample("NO_FACE");
      if (faces.rows() != 1) return new Sample("MULTIPLE");
      float[] q = new float[15];
      faces.get(0, 0, q);
      double width = q[2], height = q[3];
      double cx = q[0] + width / 2, cy = q[1] + height / 2;
      if (height < SIDE * .34 || width < SIDE * .22) return new Sample("CLOSER");
      if (height > SIDE * .88 || width > SIDE * .8) return new Sample("BACK");
      if (q[14] < .83
          || Math.abs(cx - SIDE * .5) > SIDE * .20
          || Math.abs(cy - SIDE * .5) > SIDE * .21
          || q[0] < 1
          || q[1] < 1
          || q[0] + width > SIDE - 1
          || q[1] + height > SIDE - 1) return new Sample("ALIGN");
      // Project the nose offset onto the eye axis to separate yaw from head tilt.
      double dx = q[6] - q[4], dy = q[7] - q[5], distance = dx * dx + dy * dy;
      if (distance < 30 * 30) return new Sample("FRONT");
      double nx = q[8] - (q[4] + q[6] + q[10] + q[12]) / 4;
      double ny = q[9] - (q[5] + q[7] + q[11] + q[13]) / 4;
      double yaw = (nx * dx + ny * dy) / distance, roll = Math.toDegrees(Math.atan2(dy, dx));
      if (Math.abs(yaw) > .85 || Math.abs(roll) > 40) return new Sample("FRONT");
      if (Math.abs(roll) >= 8 && Math.abs(yaw) < .21) {
        roll = refineRoll(frame, cx, cy, roll);
      }
      recognizer.alignCrop(frame, faces, aligned);
      double light = Core.mean(aligned).val[1];
      if (light < 32 || light > 242) return new Sample("LIGHT");
      recognizer.feature(aligned, vector);
      float[] features = new float[DIM];
      vector.get(0, 0, features);
      double live = realProbability(frame, cx, cy, width, height);
      return new Sample(null, yaw, roll, live, features);
    } catch (CvException | LinkageError ex) {
      throw unavailable(ex);
    } finally {
      frame.release();
      faces.release();
      aligned.release();
      vector.release();
    }
  }

  // A single landmark estimate can understate an obvious tilt (especially with
  // glasses). Re-measure near upright, adding only the residual tilt. Recognition
  // and passive liveness always use the original frame.
  private double refineRoll(Mat frame, double cx, double cy, double roll) {
    Mat transform = Imgproc.getRotationMatrix2D(new Point(cx, cy), roll, 1);
    Mat level = new Mat(), results = new Mat();
    try {
      Imgproc.warpAffine(
          frame, level, transform, INPUT, Imgproc.INTER_LINEAR, Core.BORDER_REPLICATE);
      detector.detect(level, results);
      if (results.rows() != 1) return roll;
      float[] q = new float[15];
      results.get(0, 0, q);
      if (q[14] < .83 || q[6] - q[4] < 30) return roll;
      double residual = Math.toDegrees(Math.atan2(q[7] - q[5], q[6] - q[4]));
      return roll + Math.clamp(residual, -10, 10);
    } finally {
      results.release();
      level.release();
      transform.release();
    }
  }

  // Original anti-spoof-mn3 ONNX expects normalized RGB. Class 0 is genuine.
  private double realProbability(Mat frame, double cx, double cy, double width, double height) {
    int x0 = (int) Math.max(0, cx - width * .575), y0 = (int) Math.max(0, cy - height * .575);
    int x1 = (int) Math.min(SIDE, cx + width * .575), y1 = (int) Math.min(SIDE, cy + height * .575);
    Mat face = frame.submat(y0, y1, x0, x1), rgb = new Mat(), blob = null, output = null;
    try {
      Imgproc.resize(face, rgb, new Size(128, 128));
      Imgproc.cvtColor(rgb, rgb, Imgproc.COLOR_BGR2RGB);
      rgb.convertTo(rgb, CvType.CV_32F);
      Core.subtract(rgb, new Scalar(151.2405, 119.595, 107.8395), rgb);
      Core.divide(rgb, new Scalar(63.0105, 56.457, 55.0035), rgb);
      blob = Dnn.blobFromImage(rgb);
      spoof.setInput(blob);
      output = spoof.forward();
      double score = output.get(0, 0)[0];
      return Double.isFinite(score) && score >= 0 && score <= 1 ? score : 0;
    } finally {
      if (output != null) output.release();
      if (blob != null) blob.release();
      rgb.release();
      face.release();
    }
  }
}
