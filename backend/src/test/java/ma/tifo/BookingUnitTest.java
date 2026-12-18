package ma.tifo;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class BookingUnitTest {
  final JdbcTemplate db = mock(JdbcTemplate.class);
  final Live live = mock(Live.class);
  final Booking bookings = new Booking(db, live);
  final User customer = new User(UUID.randomUUID(), "fan@example.test", "Fan", "CUSTOMER", true);

  @Test
  void invalidGroupsNeverLockSeats() {
    var selection = new Booking.Selection(5, 5001, List.of(1001, 1001), 150);
    assertEquals(
        400,
        assertThrows(ResponseStatusException.class, () -> bookings.hold(customer, selection))
            .getStatusCode()
            .value());
    var pending = new User(customer.id(), customer.email(), "Fan", "CUSTOMER", false);
    assertEquals(
        403,
        assertThrows(ResponseStatusException.class, () -> bookings.hold(pending, selection))
            .getStatusCode()
            .value());
    verifyNoInteractions(db, live);
  }

  @Test
  void replayIsReadOnlyAndCannotChangeAmount() {
    Booking service = mock(Booking.class);
    Outbox mail = mock(Outbox.class);
    Payments payments = new Payments(db, service, live, mail);
    UUID booking = UUID.randomUUID(), request = UUID.randomUUID(), id = UUID.randomUUID();
    when(service.lock(booking, customer.id())).thenReturn(Map.of("status", "CONFIRMED"));
    when(db.queryForList("select * from demo_payments where request_id=?", request))
        .thenReturn(
            List.of(
                Map.of(
                    "booking",
                    booking,
                    "id",
                    id,
                    "amount",
                    75,
                    "method",
                    "VISA",
                    "status",
                    "SUCCEEDED")));
    assertEquals(
        new Payments.Result(id, "SUCCEEDED"),
        payments
            .confirm(customer, new Payments.Attempt(booking, request, "VISA", "APPROVE", 75))
            .getBody());
    assertEquals(
        409,
        assertThrows(
                ResponseStatusException.class,
                () ->
                    payments.confirm(
                        customer, new Payments.Attempt(booking, request, "VISA", "APPROVE", 74)))
            .getStatusCode()
            .value());
    verify(db, times(2)).queryForList("select * from demo_payments where request_id=?", request);
    verifyNoMoreInteractions(db);
    verifyNoInteractions(live, mail);
  }

  @Test
  void expiryAndVoluntaryReleaseHaveDifferentNotifications() {
    var id = UUID.randomUUID();
    Map<String, Object> hold =
        Map.of("id", id, "owner", customer.id(), "fixture", 5, "block", 5001);
    bookings.endHold(hold, true);
    verify(live).notice(customer.id(), "expired", 5, 5001, null);
    verify(live).stock(5);
    clearInvocations(live);
    bookings.endHold(hold, false);
    verify(live).stock(5);
    verifyNoMoreInteractions(live);
  }
}
