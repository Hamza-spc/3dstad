package ma.tifo;

import io.swagger.v3.oas.models.*;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.*;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.*;

@Configuration
class ApiDocumentation {
  @Bean
  OpenAPI ticketOffice() {
    return new OpenAPI()
        .info(
            new Info()
                .title("WC 2030 MOROCCO · Ticket office")
                .version("1")
                .description(
                    "Independent local demo. Payments and refunds are simulated. Read GET"
                        + " /api/tifo/session first. Keep the session cookies and return csrf as"
                        + " X-XSRF-TOKEN on writes. Refresh the token after login. Reuse requestId"
                        + " only for an identical payment retry. WebSocket /api/tifo/live sends"
                        + " invalidation signals."))
        .components(
            new Components()
                .addSecuritySchemes(
                    "session",
                    new SecurityScheme()
                        .type(SecurityScheme.Type.APIKEY)
                        .in(SecurityScheme.In.COOKIE)
                        .name("TIFO"))
                .addSecuritySchemes(
                    "csrf",
                    new SecurityScheme()
                        .type(SecurityScheme.Type.APIKEY)
                        .in(SecurityScheme.In.HEADER)
                        .name("X-XSRF-TOKEN")));
  }

  @Bean
  OpenApiCustomizer permissions() {
    return api ->
        api.getPaths()
            .forEach(
                (path, item) ->
                    item.readOperationsMap()
                        .forEach(
                            (method, operation) -> {
                              String route = path.replaceFirst("^/api/tifo/", "");
                              boolean guest =
                                  route.matches(
                                      "session|auth/.*|stock|catalog|atlas/(ask|predictions)");
                              boolean write = method != PathItem.HttpMethod.GET;
                              if (!guest || write) {
                                var requirement = new SecurityRequirement();
                                if (!guest) requirement.addList("session");
                                if (write) requirement.addList("csrf");
                                operation.addSecurityItem(requirement);
                              }
                              operation.setDescription(
                                  route.startsWith("admin/")
                                      ? "Administrator only."
                                      : route.startsWith("staff/")
                                          ? "Support or administrator."
                                          : guest ? "Available to guests." : "Sign-in required.");
                              operation
                                  .getResponses()
                                  .addApiResponse(
                                      "429",
                                      new io.swagger.v3.oas.models.responses.ApiResponse()
                                          .description(
                                              "Request limit reached. Observe Retry-After when"
                                                  + " present."));
                            }));
  }
}
