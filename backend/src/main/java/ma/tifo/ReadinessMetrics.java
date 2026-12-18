package ma.tifo;

import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.LoggerFactory;
import org.springframework.boot.actuate.health.HealthEndpoint;
import org.springframework.boot.actuate.health.Status;
import org.springframework.boot.availability.AvailabilityChangeEvent;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

@Component
class ReadinessMetrics {
  @EventListener
  void readiness(AvailabilityChangeEvent<ReadinessState> change) {
    LoggerFactory.getLogger("tifo.access").info("readiness={}", change.getState());
  }

  ReadinessMetrics(MeterRegistry registry, HealthEndpoint health) {
    // Same database and application checks as /actuator/health/readiness.
    registry.gauge(
        "tifo.ready",
        health,
        endpoint -> {
          var readiness = endpoint.healthForPath("readiness");
          return readiness != null && Status.UP.equals(readiness.getStatus()) ? 1 : 0;
        });
  }
}
