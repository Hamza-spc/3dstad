package ma.tifo;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.stereotype.Component;

@Component
class Encoder {
  final ObjectMapper json;
  final Path base = Path.of(System.getenv().getOrDefault("ATLAS_HOME", ".")).toAbsolutePath();
  Process worker;
  BufferedReader input;
  PrintWriter output;

  Encoder(ObjectMapper json) {
    this.json = json;
  }

  boolean installed() {
    return Files.isExecutable(base.resolve(".data/atlas/env/bin/python"))
        && Files.isRegularFile(base.resolve(".data/atlas/model_quantized.onnx"))
        && Files.isRegularFile(base.resolve("atlas/encode.py"));
  }

  @PreDestroy
  synchronized void stop() {
    if (worker != null) worker.destroyForcibly();
    worker = null;
  }

  synchronized float[][] embed(List<String> texts) {
    if (!installed()) return null;
    try {
      if (worker == null || !worker.isAlive()) {
        worker =
            new ProcessBuilder(
                    base.resolve(".data/atlas/env/bin/python").toString(),
                    base.resolve("atlas/encode.py").toString())
                .redirectError(ProcessBuilder.Redirect.INHERIT)
                .start();
        input = worker.inputReader();
        output = new PrintWriter(worker.outputWriter(), true);
      }
      output.println(json.writeValueAsString(texts));
      var in = input;
      String reply =
          CompletableFuture.supplyAsync(
                  () -> {
                    try {
                      return in.readLine();
                    } catch (IOException e) {
                      throw new UncheckedIOException(e);
                    }
                  })
              .get(35, TimeUnit.SECONDS);
      float[][] vectors = json.readValue(reply, float[][].class);
      if (vectors.length != texts.size() || Arrays.stream(vectors).anyMatch(v -> v.length != 384))
        throw new IOException("Unexpected vector size");
      return vectors;
    } catch (Exception e) {
      stop();
      if (e instanceof InterruptedException) Thread.currentThread().interrupt();
      return null;
    }
  }
}
