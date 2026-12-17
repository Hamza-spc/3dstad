package ma.tifo;

import static ma.tifo.Security.check;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.http.HttpClient;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.*;
import org.springframework.web.client.RestClient;

@Component
class Payments {
  final boolean enabled;
  private final String origin;
  private final RestClient client;

  Payments(@Value("${tifo.stripe}") String key, @Value("${tifo.origin}") String origin) {
    this.origin = origin;
    enabled = !key.isBlank();
    if (enabled && !key.startsWith("sk_test_"))
      throw new IllegalStateException("Use a Stripe test key");
    var factory =
        new JdkClientHttpRequestFactory(
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build());
    factory.setReadTimeout(Duration.ofSeconds(8));
    client =
        RestClient.builder()
            .requestFactory(factory)
            .baseUrl("https://api.stripe.com/v1/")
            .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + key)
            .build();
  }

  JsonNode post(String path, String id, Map<String, String> fields) {
    var data = new LinkedMultiValueMap<String, String>();
    data.setAll(fields);
    return client
        .post()
        .uri(path)
        .header("Idempotency-Key", id)
        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
        .body(data)
        .retrieve()
        .body(JsonNode.class);
  }

  JsonNode checkout(UUID booking, int amount, Instant expiry) {
    return post(
        "checkout/sessions",
        "pay-" + booking,
        Map.of(
            "mode",
            "payment",
            "client_reference_id",
            booking.toString(),
            "payment_method_types[0]",
            "card",
            "line_items[0][price_data][currency]",
            "eur",
            "line_items[0][price_data][unit_amount]",
            Integer.toString(amount * 100),
            "line_items[0][price_data][product_data][name]",
            "WC 2030 MOROCCO demo seats",
            "line_items[0][quantity]",
            "1",
            "expires_at",
            Long.toString(expiry.getEpochSecond()),
            "success_url",
            origin + "/#paid=" + booking,
            "cancel_url",
            origin + "/#return=" + booking));
  }

  JsonNode lookup(String session) {
    return client.get().uri("checkout/sessions/{id}", session).retrieve().body(JsonNode.class);
  }

  JsonNode refund(UUID booking, int seat, String intent, int price) {
    check(enabled, 503, "Refund service unavailable.");
    return post(
        "refunds",
        "refund-" + booking + "-" + seat,
        Map.of("payment_intent", intent, "amount", Integer.toString(price * 100)));
  }

  JsonNode refundStatus(String refund) {
    return client.get().uri("refunds/{id}", refund).retrieve().body(JsonNode.class);
  }
}
