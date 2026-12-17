package ma.tifo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.*;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "TIFO_GOOGLE_QA", matches = "1")
@Transactional
class GoogleLoginTest {
  static final String CLIENT = "test.apps.googleusercontent.com";
  static final String EMAIL = "tifo-qa@gmail.com";
  static final String BASE = "/api/tifo/";
  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate db;
  @Autowired ObjectMapper json;
  @Autowired RSAKey key;
  @Autowired PasswordEncoder encoder;

  @TestConfiguration
  static class Keys {
    @Bean
    RSAKey ephemeralKey() throws Exception {
      return new RSAKeyGenerator(2048).generate();
    }

    @Bean
    @Primary
    GoogleIdentity testGoogle(RSAKey key) throws Exception {
      return new GoogleIdentity(
          CLIENT, NimbusJwtDecoder.withPublicKey(key.toRSAPublicKey()).build());
    }
  }

  class Browser {
    Cookie csrf;
    Cookie login;
    String header;

    Browser() throws Exception {
      session();
    }

    JsonNode session() throws Exception {
      var req = get(BASE + "session");
      if (csrf != null) req.cookie(csrf);
      if (login != null) req.cookie(login);
      var response = mvc.perform(req).andExpect(status().isOk()).andReturn().getResponse();
      var result = json.readTree(response.getContentAsString());
      if (csrf == null) csrf = response.getCookie("TIFO-CSRF");
      header = result.get("csrf").asText();
      assertThat(result.path("googleClientId").asText()).isEqualTo(CLIENT);
      return result;
    }

    MockHttpServletResponse send(String path, Object body, int code) throws Exception {
      var req =
          post(BASE + path)
              .cookie(csrf)
              .header("X-XSRF-TOKEN", header)
              .contentType("application/json")
              .content(json.writeValueAsBytes(body));
      if (login != null) req.cookie(login);
      var response = mvc.perform(req).andExpect(status().is(code)).andReturn().getResponse();
      Cookie next = response.getCookie("TIFO");
      if (next != null) login = next.getValue().isEmpty() ? null : next;
      return response;
    }

    String nonce() throws Exception {
      return json.readTree(send("auth/google/challenge", Map.of(), 200).getContentAsString())
          .get("nonce")
          .asText();
    }

    void google(String jwt, boolean link, int code) throws Exception {
      send("auth/google", Map.of("credential", jwt, "link", link), code);
    }
  }

  JWTClaimsSet.Builder claims(String nonce) {
    return new JWTClaimsSet.Builder()
        .issuer("https://accounts.google.com")
        .subject("google-sub-1")
        .audience(CLIENT)
        .issueTime(new Date())
        .expirationTime(Date.from(Instant.now().plusSeconds(3600)))
        .claim("email", EMAIL)
        .claim("email_verified", true)
        .claim("name", "Tifo Fan")
        .claim("nonce", nonce);
  }

  String signed(JWTClaimsSet.Builder claims) throws Exception {
    var token = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims.build());
    token.sign(new RSASSASigner(key));
    return token.serialize();
  }

  @Test
  void registerThenReturnWithoutCreatingAnotherUser() throws Exception {
    var b = new Browser();
    String jwt = signed(claims(b.nonce()));
    b.google(jwt, false, 200);
    assertThat(b.login.isHttpOnly()).isTrue();
    JsonNode account = b.session();
    assertThat(account.at("/user/role").asText()).isEqualTo("CUSTOMER");
    assertThat(account.at("/user/verified").asBoolean()).isTrue();
    assertThat(account.path("googleLinked").asBoolean()).isTrue();
    b.send("auth/logout", Map.of(), 200);
    b.google(jwt, false, 401);
    b.send("auth/login", Map.of("email", EMAIL, "password", "guessed password"), 401);
    b.google(signed(claims(b.nonce())), false, 200);
    assertThat(b.session().at("/user/id")).isEqualTo(account.at("/user/id"));
    b.send("auth/logout", Map.of(), 200);
    db.update("update users set enabled=false where email=?", EMAIL);
    b.google(signed(claims(b.nonce())), false, 401);
    assertThat(b.session().path("user").isNull()).isTrue();
  }

  @Test
  void requireProofOfBothAccountsBeforeLinking() throws Exception {
    var b = new Browser();
    String pass = Security.secret();
    UUID id =
        db.queryForObject(
            "insert into users(name,email,password,verified,role) values('Fan',?,?,true,'SUPPORT')"
                + " returning id",
            UUID.class,
            EMAIL,
            encoder.encode(pass));
    String jwt = signed(claims(b.nonce()));
    b.google(jwt, true, 409);
    b.google(jwt, false, 409);
    b.send("auth/login", Map.of("email", EMAIL, "password", pass), 200);
    assertThat(b.session().path("googleLinked").asBoolean()).isFalse();
    b.google(jwt, true, 401);
    b.google(signed(claims(b.nonce()).claim("email", "another@gmail.com")), true, 403);
    b.google(signed(claims(b.nonce())), true, 200);
    assertThat(b.session().path("googleLinked").asBoolean()).isTrue();
    b.send("auth/logout", Map.of(), 200);
    b.google(signed(claims(b.nonce()).subject("different-google-subject")), false, 409);
    b.google(signed(claims(b.nonce())), false, 200);
    assertThat(b.session().at("/user/id").asText()).isEqualTo(id.toString());
    assertThat(b.session().at("/user/role").asText()).isEqualTo("SUPPORT");
  }

  @Test
  void rejectUntrustedOrStaleCredentials() throws Exception {
    var b = new Browser();
    String nonce = b.nonce();
    String jwt = signed(claims(nonce));
    new Browser().google(jwt, false, 401);
    int index = jwt.lastIndexOf('.') + 1;
    b.google(
        jwt.substring(0, index) + (jwt.charAt(index) == 'a' ? "b" : "a") + jwt.substring(index + 1),
        false,
        401);
    b.google(signed(claims(nonce).issuer("https://invalid.example")), false, 401);
    b.google(signed(claims(nonce).audience("other")), false, 401);
    b.google(signed(claims(nonce).claim("azp", "other")), false, 401);
    b.google(signed(claims(nonce).claim("email_verified", false)), false, 401);
    b.google(
        signed(claims(nonce).issueTime(Date.from(Instant.now().minusSeconds(2000)))), false, 401);
    b.google(
        signed(claims(nonce).expirationTime(Date.from(Instant.now().minusSeconds(90)))),
        false,
        401);
    b.google(signed(claims(nonce).claim("email", "user@example.test")), false, 409);
    b.google(signed(claims(Security.secret())), false, 401);
    mvc.perform(post(BASE + "auth/google/challenge").cookie(b.csrf))
        .andExpect(status().isForbidden());
    assertThat(b.session().path("user").isNull()).isTrue();
    b.google(
        signed(claims(b.nonce()).claim("email", "user@example.test").claim("hd", "example.test")),
        false,
        200);
  }
}
