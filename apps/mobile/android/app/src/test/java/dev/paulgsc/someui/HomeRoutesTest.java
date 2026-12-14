package dev.paulgsc.someui;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.junit.Test;

/**
 * NA2's second try with a request body (#3411): a PUT or POST over a local
 * network sends its body. HttpURLConnection, as the JDK and Android both
 * have it, refuses setDoOutput and setFixedLengthStreamingMode once
 * connected; this fake connects as they do and keeps what was written.
 */
public class HomeRoutesTest {

    private static class Fake extends HttpURLConnection {
        final ByteArrayOutputStream written = new ByteArrayOutputStream();

        Fake() throws Exception {
            super(new URL("https://home.example/api/v1/clock/records/a1"));
        }

        @Override
        public void connect() throws IOException {
            connected = true;
        }

        @Override
        public OutputStream getOutputStream() {
            return written;
        }

        @Override
        public int getResponseCode() {
            return 200;
        }

        @Override
        public Map<String, List<String>> getHeaderFields() {
            return Collections.emptyMap();
        }

        @Override
        public InputStream getInputStream() {
            return new ByteArrayInputStream("{}".getBytes(StandardCharsets.UTF_8));
        }

        @Override
        public void disconnect() {}

        @Override
        public boolean usingProxy() {
            return false;
        }
    }

    @Test
    public void aRequestWithABodySendsIt() throws Exception {
        Fake connection = new Fake();
        HomeRoutes.Request request = new HomeRoutes.Request();
        request.method = "PUT";
        request.body = "{\"id\":\"a1\"}".getBytes(StandardCharsets.UTF_8);
        HomeRoutes.Answer answer = HomeRoutes.exchange(connection, request, 10_000L);
        assertEquals(200, answer.status);
        assertEquals("{}", answer.data);
        assertArrayEquals(request.body, connection.written.toByteArray());
    }

    @Test
    public void aBodyOnAConnectionThatNeverOpensIsNotConnected() throws Exception {
        Fake connection = new Fake() {
            @Override
            public void connect() throws IOException {
                throw new IOException("no route to home");
            }
        };
        HomeRoutes.Request request = new HomeRoutes.Request();
        request.method = "PUT";
        request.body = "{}".getBytes(StandardCharsets.UTF_8);
        // Nothing reached home: the route may ask the next network (NA2).
        assertThrows(HomeRoutes.NotConnected.class, () -> HomeRoutes.exchange(connection, request, 10_000L));
        assertEquals(0, connection.written.size());
    }
}
